"""One durable queue item at a time. The Go listener owns the GPU queue."""

from model_config import model_config
from concurrent.futures import ThreadPoolExecutor
import asyncio
import aiohttp
import json
import math
import os
from pathlib import Path
import random
import shutil
import subprocess
import sys
import threading
import time
import traceback
import psutil
import requests
from samplers import split_sampler
from studio import initialize, ROOT, WORK, get, update, save, inside, digest, image_record, generation_references, anima_weights, anima_lora, KREA_LORAS, upscale_request, UPSCALE, CHECKPOINT, checkpoint_model

sys.path.insert(0, str(ROOT / "scripts"))
from workflow import build, BASE, REF, PROFILE, GENERATION_MODELS
from gpu_lock import local_lock

# 只放大：分塊大小與重疊（輸入像素）
UPSCALE_TILE = 512
UPSCALE_OVERLAP = 32

URL = "http://127.0.0.1:8189"
SCRIPTS = ROOT / "scripts"
TRAIN = ROOT / "runtime/trainer"
TRAINPY = ROOT / "runtime/trainer-env/Scripts/python.exe"


def check_num(p, key, default, low, high, integer=False):
    val = (int if integer else float)(p.get(key, default))
    if not low <= val <= high or not math.isfinite(val):
        raise ValueError(f"{key} 超出範圍 {low}–{high}")
    return val


class Job:
    def __init__(self, key):
        row = get(key, "job")
        self.id, self.char, self.p = key, row["character"], row["data"]
        self.folder = inside(
            f"characters/{self.char}/training_runs/{key}"
            if self.p["task"] == "train"
            else f"jobs/{key}"
        )
        self.folder.mkdir(parents=True, exist_ok=True)
        self.cancel = inside(f"jobs/{key}.cancel")
        self.cancel.parent.mkdir(parents=True, exist_ok=True)
        self.started = time.monotonic()
        self.p.update(
            started=time.time(),
            log=(self.folder / "console.log").relative_to(WORK).as_posix(),
        )
        self.last_sample = 0

    def report(self, status="running", **values):
        self.p.update(values)
        if time.monotonic() - self.last_sample >= 2:
            self.last_sample = time.monotonic()
            self.p["elapsed"] = round(self.last_sample - self.started, 1)
            self.p["ramUsedMiB"] = int(psutil.virtual_memory().used / 1048576)
            try:
                s = subprocess.check_output(
                    [
                        "nvidia-smi",
                        "--query-gpu=utilization.gpu,memory.used",
                        "--format=csv,noheader,nounits",
                    ],
                    text=True,
                    timeout=4,
                    creationflags=subprocess.CREATE_NO_WINDOW,
                )
                gpu, vram = map(int, s.splitlines()[0].split(","))
                self.p.update(
                    gpu=gpu,
                    vramMiB=vram,
                    peakVramMiB=max(vram, self.p.get("peakVramMiB", 0)),
                    peakRamMiB=max(self.p["ramUsedMiB"], self.p.get("peakRamMiB", 0)),
                )
            except (OSError, ValueError, subprocess.SubprocessError):
                pass
        with db:
            update(self.id, self.p, status)

    def service(self, action):
        subprocess.run(
            [sys.executable, str(SCRIPTS / "comfy-service.py"), action],
            check=True,
            timeout=190,
        )

    def watch_progress(self, ready, finished):
        async def listen():
            node_started=time.monotonic()
            async with aiohttp.ClientSession() as session:
                async with session.ws_connect(URL + "/ws?clientId=" + self.id) as ws:
                    ready.set()
                    async for msg in ws:
                        if msg.type == aiohttp.WSMsgType.BINARY:
                            blob=msg.data
                            if len(blob)>8 and int.from_bytes(blob[:4],"big")==1 and blob[8:10]==b"\xff\xd8":
                                temp = self.folder / "preview.tmp"
                                target = self.folder / "preview.jpg"
                                temp.write_bytes(blob[8:])
                                try:
                                    temp.replace(target)
                                except PermissionError:
                                    # Windows can keep the previous frame open while the UI reads it.
                                    continue
                                self.p.update(preview=target.relative_to(WORK).as_posix(), previewTime=time.time())
                            continue
                        if msg.type != aiohttp.WSMsgType.TEXT:
                            continue
                        event = msg.json()
                        if event.get("type") == "executing":
                            prev=self.p.get("node")
                            if prev:
                                self.p["completedNodes"]=list(dict.fromkeys(self.p.get("completedNodes",[])+[prev]))
                                self.p.setdefault("nodeSeconds",{})[str(prev)]=round(time.monotonic()-node_started,2)
                            node_started=time.monotonic()
                            self.p["node"] = event["data"].get("node")
                        if event.get("type") in ("execution_cached","executed"):
                            data = event["data"]
                            self.p["completedNodes"] = list(dict.fromkeys(self.p.get("completedNodes", []) + data.get("nodes", [data.get("node")])))
                        if event.get("type") == "progress":
                            d = event["data"]
                            self.p.update(step=d["value"], totalSteps=d["max"], progressNode=d.get("node") or self.p.get("node"))
                        if event.get("type") in (
                            "execution_error",
                            "execution_success",
                            "execution_interrupted",
                        ):
                            finished.set()
                            break

        try:
            asyncio.run(listen())
        except (OSError, aiohttp.ClientError):
            pass
        finally:
            ready.set()

    def generate(self):
        if self.p.get("baseModel") == UPSCALE:
            self.service("start")
            return self.upscale()
        # Start the service under its existing GPU/lifecycle locks while checking the local files.
        # SQLite and all recipe building stay on the worker thread.
        with ThreadPoolExecutor(max_workers=1) as pool:
            startup = pool.submit(self.service, "start")
            return self.generate_image(startup)

    def generate_image(self, startup):
        p = self.p
        mode = p.get("mode", "text")
        base_model = p.get("baseModel", "anima")
        profile = GENERATION_MODELS[base_model]
        checkpoint = None
        if base_model == CHECKPOINT:
            # 已下載的 checkpoint：預設採樣值、尺寸上限與 CLIP 跳過層數依檔案的家族與變體
            checkpoint = checkpoint_model(p)
            profile = dict(profile, **checkpoint["settings"])
        sampler, scheduler = split_sampler(p.get("sampler") or profile["sampler"], p.get("scheduler"))
        if checkpoint and not scheduler:
            scheduler = profile.get("scheduler")
        recipe = {
            "base_model": base_model,
            "prompt": p["prompt"],
            "mode": mode,
            "seed": int(p["seed"])
            if str(p.get("seed", "")).strip() not in ("", "-1")
            else random.SystemRandom().randrange(2**52),
            "steps": check_num(p, "steps", profile["steps"], 1, 150, True),
            "cfg": check_num(p, "cfg", profile["cfg"], 0, 30),
            "width": check_num(p, "width", profile.get("width", 512), 128, profile["maxSize"], True),
            "height": check_num(p, "height", profile.get("height", 512), 128, profile["maxSize"], True),
            "batch": check_num(p, "batch", 1, 1, 8, True),
            "guidance": check_num(p, "guidance", 4.5, 0, 20),
            "reference_strength": check_num(p, "reference_strength", 1, 0, 3),
            "denoise": check_num(p, "denoise", 0.65, 0, 1),
            # A1111／Civitai 的「Euler beta」這類名稱拆成 ComfyUI 的採樣器與排程器；排程器空白時用 simple
            "sampler": sampler,
            "scheduler": scheduler or "simple",
            "output": f"studio/{self.char}/{self.id}",
        }
        if base_model == "krea2-turbo" and p.get("refinement"):
            stage = p["refinement"]
            recipe["refinement"] = {
                "seed": check_num(stage, "seed", recipe["seed"], 0, 2**53-1, True),
                "width": check_num(stage, "width", recipe["width"], 128, 3072, True),
                "height": check_num(stage, "height", recipe["height"], 128, 3072, True),
                "steps": check_num(stage, "steps", 8, 1, 150, True),
                "denoise": check_num(stage, "denoise", 0.4, 0, 1),
            }
        if checkpoint:
            recipe["checkpoint"] = str(Path(checkpoint["id"]))  # ComfyUI 的清單用系統的路徑分隔符號
            recipe["clip_skip"] = check_num(p, "clipSkip", profile["clipSkip"], 1, 12, True)
            recipe["checkpoint_family"] = checkpoint["family"]
            if checkpoint["companions"]:
                recipe["krea2_companions"] = {kind: Path(item["path"]).name for kind, item in checkpoint["companions"].items()}
        manifests, registered = anima_weights()
        sources = [m for m in manifests if not m["path"].startswith("loras/")]
        if profile["files"]:
            sources = list(profile["files"])
        if checkpoint:
            # 參考資源下載的檔案有 Civitai 的 SHA-256，照內建模型的方式核對（結果依大小與修改時間快取）；
            # 自己放進資料夾的檔案沒有可核對的雜湊，只確認檔案在
            sources = [dict(path="checkpoints/" + checkpoint["id"], sha256=checkpoint["sha256"])]
            sources.extend(checkpoint["companions"].values())
        refs = generation_references(p, self.char)
        recipe["negative"] = p.get("negative", "")
        if mode == "reference" or "outfit" in refs:
            sources.append(registered[REF])
        recipe["loras"] = []
        for lora in p.get("loras", []):
            if not lora.get("enabled", True):
                continue
            if base_model == CHECKPOINT:
                # 已由 generation_references 依家族核對過、換成 shared_models/loras 底下的路徑
                low, high = model_config(ROOT, "generation-capabilities.json")["models"][CHECKPOINT]["lora"]["strength"]
                clip_low, clip_high = model_config(ROOT, "generation-capabilities.json")["models"][CHECKPOINT]["lora"]["clipStrength"]
                sources.append(dict(path="loras/" + lora["name"], sha256=""))
                recipe["loras"].append((
                    str(Path(lora["name"])),
                    check_num(lora, "strength", 1, low, high),
                    check_num(lora, "clipStrength", 1, clip_low, clip_high),
                ))
                continue
            if base_model == "krea2-turbo":
                item = KREA_LORAS[lora["name"]]
                sources.append(item)
                recipe["loras"].append((
                    str(Path(lora["name"])),
                    check_num(lora, "strength", item["strength"], *item.get("strengthRange", (-3, 3))),
                    check_num(lora, "clipStrength", item["clipStrength"], -3, 3),
                ))
                continue
            item = anima_lora(lora.get("name", ""), registered)
            sources.append(item)
            recipe["loras"].append(
                (lora["name"], check_num(lora, "strength", 1, -3, 3))
            )
        self.verify([source for source in sources if source.get("sha256")] if checkpoint else sources)
        startup.result()
        if self.cancel.exists():
            raise InterruptedError("已取消生成")
        lineage = []
        for slot, row in refs.items():
            ref = row["data"]
            if slot == "reference":
                lineage = ref["lineage"]
            src = inside(ref["path"])
            with src.open("rb") as fp:
                resp = requests.post(
                    URL + "/upload/image",
                    files={"image": (f"{self.id}-{slot}{src.suffix}", fp)},
                    timeout=60,
                )
                resp.raise_for_status()
            recipe["image" if slot == "reference" else slot + "_image"] = resp.json()["name"]
        if "pose" in refs:
            recipe["pose_denoise"] = check_num(p, "poseDenoise", 0.78, 0, 1)
        api, canvas = build(**recipe)
        if p.get("workflowFile"):
            from desktop_workflow import bind
            file=inside(p["workflowFile"])
            if digest(file)!=p["workflowHash"]:raise ValueError("工作流檔案雜湊不符")
            schema=requests.get(URL+"/object_info",timeout=25);schema.raise_for_status()
            additions = [item["name"] for item in p.get("loras", [])
                         if item.get("enabled", True) and item.get("extendWorkflow") is True]
            api, canvas = bind(json.loads(file.read_text("utf8")), recipe, schema.json(),
                               character_lora=p.get("characterLoras", p.get("characterLora")),
                               additional_loras=additions)
        from desktop_workflow import fresh_sampling_inputs
        fresh_sampling_inputs(api, self.id)
        provenance = {
            "recipe": recipe,
            "models": sources,
            "reference": p.get("reference"),
            "visualReferences": {
                slot: {"id": row["id"], "character": row["character"],
                       "origin": row["data"]["origin"], "sha256": row["data"]["sha256"]}
                for slot, row in refs.items()
            },
            "api": api,
            "workflow": canvas,
            "comfyCommit": "b27006af3d753e4a94cd703d9a2432b68a7e6865",
            "adapterCommit": "f02d54dd34593b4d4ce27b38de2a996049aeac58",
        }
        (self.folder / "recipe.json").write_text(
            json.dumps(provenance, indent=2, ensure_ascii=False), encoding="utf8"
        )
        return self.run(api, canvas, lineage, recipe["seed"])

    def verify(self, sources):
        """核對要用到的模型檔 SHA-256；同一檔案大小與修改時間沒變時沿用上次結果。"""
        db.execute(
            "create table if not exists verified_models(path text primary key, size integer, mtime integer, sha256 text)"
        )
        pending = {}
        for model in sources:
            file = ROOT / "shared_models" / model["path"]
            stat = file.stat()
            row = db.execute(
                "select sha256 from verified_models where path=? and size=? and mtime=?",
                (str(file), stat.st_size, stat.st_mtime_ns),
            ).fetchone()
            expected = model["sha256"].lower()
            if row:
                if row[0].lower() != expected:
                    raise ValueError("模型 SHA-256 不符：" + file.name)
                continue
            if file in pending and pending[file][1] != expected:
                raise ValueError("模型 SHA-256 不符：" + file.name)
            pending[file] = (stat, expected)
        if not pending:
            return

        def check(file):
            before, expected = pending[file]
            sha = digest(file)
            current = file.stat()
            if (sha.lower() != expected or before.st_size != current.st_size
                    or before.st_mtime_ns != current.st_mtime_ns):
                raise ValueError("模型 SHA-256 不符：" + file.name)
            return (str(file), current.st_size, current.st_mtime_ns, sha)

        # Bound cold I/O, keep all database writes on this thread, and never cache partial validation.
        with ThreadPoolExecutor(max_workers=2) as pool:
            verified = list(pool.map(check, pending))
        with db:
            db.executemany("insert or replace into verified_models values(?,?,?,?)", verified)

    def run(self, api, canvas, lineage, seed=None):
        """送出圖給 ComfyUI、等候完成，把輸出登錄成這個角色的生成圖片。"""
        ready = threading.Event()
        finished = threading.Event()
        threading.Thread(target=self.watch_progress, args=(ready, finished), daemon=True).start()
        ready.wait(3)
        r = requests.post(
            URL + "/prompt",
            json={
                "prompt": api,
                "client_id": self.id,
                "extra_data": {"preview_method": "latent2rgb", "extra_pnginfo": {"workflow": canvas} if canvas else {}},
            },
            timeout=30,
        )
        if not r.ok:
            raise ValueError(r.text)
        pid = r.json()["prompt_id"]
        self.report(prompt_id=pid, **({} if seed is None else {"seed": seed}))
        final_checks = 0
        while True:
            if self.cancel.exists():
                requests.post(
                    URL + "/queue", json={"delete": [pid]}, timeout=10
                ).raise_for_status()
                requests.post(
                    URL + "/interrupt", json={"prompt_id": pid}, timeout=10
                ).raise_for_status()
                raise InterruptedError("已取消生成")
            rec = requests.get(URL + "/history/" + pid, timeout=15).json().get(pid)
            if rec:
                break
            # ComfyUI publishes execution_success just before persisting history. Check the
            # actual result, with a short bounded grace period and the usual fallback if WS drops.
            if finished.is_set():
                if final_checks < 5:
                    final_checks += 1
                    time.sleep(0.04)
                    continue
                finished.clear()
            self.report()
            finished.wait(1)
        (self.folder / "console.log").write_text(
            json.dumps(rec["status"], indent=2, ensure_ascii=False), encoding="utf8"
        )
        if rec["status"]["status_str"] != "success":
            raise RuntimeError(str(rec["status"]["messages"])[-3000:])
        output = []
        with db:
            for node in rec["outputs"].values():
                for img in node.get("images", []):
                    if img.get("type") != "output":
                        continue
                    r = requests.get(URL + "/view", params=img, timeout=60)
                    r.raise_for_status()
                    tmp = self.folder / "output.png"
                    tmp.write_bytes(r.content)
                    output.append(self.register(tmp, img["filename"], lineage, "ComfyUI"))
        if not output:
            raise RuntimeError("ComfyUI 未輸出圖片")
        return output

    def register(self, tmp, filename, lineage, origin):
        """把產出檔登錄成這個角色的生成圖片，連回任務與 recipe.json，再刪掉暫存檔。"""
        details = {
            "job": self.id,
            "parameters": self.p.copy(),
            "recipePath": (self.folder / "recipe.json").relative_to(WORK).as_posix(),
        }
        if lineage:
            details["lineage"] = lineage
        key = image_record(self.char, tmp, filename, "Synthetic", origin, details)
        tmp.unlink()
        return key

    def upscale(self):
        """只放大不重畫：在這個程序直接用放大模型分塊放大，不經過擴散採樣。

        ComfyUI 的動態顯存載入讓放大節點每塊要跑一分鐘以上，直接用 spandrel 只要一秒左右，
        所以不送 ComfyUI；顯存不夠時先請 ComfyUI 卸載模型。
        """
        import numpy as np
        import torch
        from PIL import Image
        from spandrel import ModelLoader

        p = self.p
        source = upscale_request(p, self.char)
        item = model_config(ROOT, "upscale-models.json")[p["upscaleModel"]]
        weights = ROOT / "shared_models" / item["path"]
        if not weights.is_file():
            raise ValueError(f"缺少放大模型 shared_models/{item['path']}，請從 {item['url']} 下載後放到該位置")
        self.verify([item])
        (self.folder / "recipe.json").write_text(json.dumps({
            "upscale": {"model": p["upscaleModel"], "scale": p["scale"], "width": p["width"], "height": p["height"],
                        "tile": UPSCALE_TILE, "overlap": UPSCALE_OVERLAP},
            "models": [item],
            "reference": p.get("reference"),
            "visualReferences": {"reference": {"id": source["id"], "character": source["character"],
                                               "origin": source["data"]["origin"], "sha256": source["data"]["sha256"]}},
        }, indent=2, ensure_ascii=False), encoding="utf8")
        if not torch.cuda.is_available():
            raise RuntimeError("找不到可用的 CUDA 顯示卡，無法放大")
        if torch.cuda.mem_get_info()[0] < 3 * 2**30:
            try:
                requests.post(URL + "/free", json={"unload_models": True, "free_memory": True}, timeout=30)
            except requests.RequestException:
                pass
        model = ModelLoader().load_from_file(str(weights))
        half = bool(getattr(model, "supports_half", False))
        net = model.model.cuda().eval().to(torch.float16 if half else torch.float32)
        factor = int(model.scale)
        with Image.open(inside(source["data"]["path"])) as im:
            pixels = np.asarray(im.convert("RGB"), dtype=np.float32) / 255
        height, width = pixels.shape[:2]
        out = np.zeros((height * factor, width * factor, 3), np.float32)
        weight = np.zeros((height * factor, width * factor, 1), np.float32)
        step = UPSCALE_TILE - UPSCALE_OVERLAP
        boxes = [(x, y) for y in range(0, max(height - UPSCALE_OVERLAP, 1), step)
                 for x in range(0, max(width - UPSCALE_OVERLAP, 1), step)]
        self.report(step=0, totalSteps=len(boxes))
        for index, (x, y) in enumerate(boxes, 1):
            if self.cancel.exists():
                raise InterruptedError("已取消放大")
            x1, y1 = min(x + UPSCALE_TILE, width), min(y + UPSCALE_TILE, height)
            tile = torch.from_numpy(pixels[y:y1, x:x1].transpose(2, 0, 1)[None].copy()).cuda()
            with torch.inference_mode():
                result = net(tile.half() if half else tile).float().clamp(0, 1)
            result = result[0].permute(1, 2, 0).cpu().numpy()
            # 重疊處用線性漸變權重相加，避免分塊接縫
            th, tw = result.shape[:2]
            ramp = UPSCALE_OVERLAP * factor
            wy = np.minimum(np.minimum(np.arange(th) + 1, np.arange(th)[::-1] + 1) / ramp, 1) if th > 2 * ramp else np.ones(th)
            wx = np.minimum(np.minimum(np.arange(tw) + 1, np.arange(tw)[::-1] + 1) / ramp, 1) if tw > 2 * ramp else np.ones(tw)
            mask = (wy[:, None] * wx[None, :])[..., None].astype(np.float32)
            out[y * factor:y * factor + th, x * factor:x * factor + tw] += result * mask
            weight[y * factor:y * factor + th, x * factor:x * factor + tw] += mask
            self.report(step=index, totalSteps=len(boxes))
        del net, model
        torch.cuda.empty_cache()
        image = Image.fromarray((out / np.maximum(weight, 1e-6) * 255).round().clip(0, 255).astype(np.uint8))
        if p["scale"] != factor:
            image = image.resize((p["width"], p["height"]), Image.Resampling.LANCZOS)
        tmp = self.folder / "output.png"
        image.save(tmp)
        name = Path(source["data"].get("name") or source["id"]).stem + f"-x{p['scale']}.png"
        return [self.register(tmp, name, source["data"].get("lineage") or [], item["label"])]

    def tag(self):
        ids = self.p.get("ids", [])
        if not ids:
            raise ValueError("請先選擇需要標註的圖片")
        inputs = self.folder / "tag-input"
        inputs.mkdir()
        for key in ids:
            item = get(key, "image", self.char)["data"]
            src = inside(item["path"])
            shutil.copyfile(src, inputs / (key + src.suffix))
        cmd = [
            str(TRAINPY),
            str(TRAIN / "finetune/tag_images_by_wd14_tagger.py"),
            str(inputs),
            "--onnx",
            "--model_dir",
            str(ROOT / "shared_models/taggers"),
            "--repo_id",
            "SmilingWolf/wd-v1-4-convnextv2-tagger-v2",
            "--batch_size",
            "1",
            "--character_threshold",
            "1.1",
            "--caption_extension",
            ".txt",
        ]
        with (self.folder / "console.log").open("wb") as output:
            child = subprocess.Popen(
                cmd,
                cwd=TRAIN,
                stdout=output,
                stderr=subprocess.STDOUT,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
            while child.poll() is None:
                if self.cancel.exists():
                    child.terminate()
                    child.wait()
                    raise InterruptedError("已停止標註")
                self.report()
                time.sleep(1)
        if child.returncode:
            raise RuntimeError(
                (self.folder / "console.log").read_text(
                    encoding="utf8", errors="replace"
                )[-1500:]
            )
        with db:
            db.execute("begin immediate")
            for key in ids:
                row = get(key, "image", self.char)
                suggestion = (inputs / (key + ".txt")).read_text(encoding="utf8").strip()
                row["data"]["suggestedCaption"] = suggestion
                # 批次補齊：caption 還是空的就直接填入建議；已有內容的不覆蓋
                if self.p.get("fillEmpty") and not str(row["data"].get("caption") or "").strip():
                    row["data"]["caption"] = suggestion
                update(key, row["data"], row["status"])
        return ids

    def train(self):
        sys.path.insert(0, str(TRAIN / "tools"))
        try:
            import run_control_cli
        except ModuleNotFoundError as exc:
            if exc.name != "run_control_cli":
                raise
            raise RuntimeError("缺少 LoRA 訓練工具 runtime/trainer/tools/run_control_cli.py，請安裝訓練環境。") from exc

        p = self.p
        snap = get(p["snapshot"], "snapshot")["data"]
        manifest = inside(snap["path"])
        if digest(manifest) != snap["sha256"]:
            raise ValueError("快照 manifest 雜湊不符")
        dataset = json.loads(manifest.read_text(encoding="utf8"))
        for item in dataset["images"]:
            f = manifest.parent / item["file"]
            if (
                digest(f) != item["sha256"]
                or f.with_suffix(".txt").read_text(encoding="utf8") != item["caption"]
            ):
                raise ValueError("快照影像或標註已變更")
        mode = p.get("mode", "fresh")
        parent = None
        if mode in ("continued", "resume"):
            parent = get(p.get("parent"), "model", self.char)["data"]
        elif mode != "fresh":
            raise ValueError("未知訓練模式")
        if mode == "resume" and parent["snapshot"] != p["snapshot"]:
            raise ValueError("恢復訓練必須使用原快照")
        resolution = check_num(p, "resolution", 512, 256, 1536, True)
        subsets = []
        # Trainer caches and derived files belong to this run, never inside the snapshot.
        for src in dataset["weights"]:
            directory = manifest.parent / "train" / src
            if not directory.exists():
                continue
            dest = self.folder / "data" / src
            shutil.copytree(directory, dest)
            subsets.extend(
                [
                    "[[datasets.subsets]]",
                    "image_dir = " + json.dumps(dest.as_posix()),
                    f"num_repeats = {dataset['weights'][src]}",
                    'caption_extension = ".txt"',
                ]
            )
        batch = check_num(p, "batch", 1, 1, 8, True)
        config = self.folder / "dataset.toml"
        config.write_text(
            "\n".join(
                [
                    "[[datasets]]",
                    f"resolution = {resolution}",
                    f"batch_size = {batch}",
                    "enable_bucket = true",
                    "bucket_reso_steps = 32",
                    "min_bucket_reso = 256",
                    "max_bucket_reso = 1536",
                    *subsets,
                ]
            ),
            encoding="utf8",
        )
        models = ROOT / "shared_models"
        rank = check_num(p, "rank", 4, 1, 256, True)
        alpha = check_num(p, "alpha", rank, 0.1, 256)
        lr = check_num(p, "lr", 0.0001, 0.0000001, 0.1)
        steps = check_num(p, "steps", 2, 1, 1000000, True)
        interval = check_num(p, "interval", 1, 1, 1000000, True)
        accum = check_num(p, "accum", 1, 1, 128, True)
        swap = check_num(p, "swap", 8, 0, 24, True)
        precision = p.get("precision", "bf16")
        optimizer = p.get("optimizer", "AdamW")
        scheduler = p.get("scheduler", "constant")
        if (
            precision not in ("bf16", "fp16")
            or optimizer not in ("AdamW", "AdamW8bit")
            or scheduler not in ("constant", "cosine", "linear")
        ):
            raise ValueError("訓練參數無效")
        args = [
            str(TRAINPY),
            "-u",
            str(TRAIN / PROFILE["trainer"]["script"]),
            "--pretrained_model_name_or_path",
            str(models / "diffusion_models" / BASE),
            "--qwen3",
            str(models / "text_encoders" / PROFILE["encoder"]),
            "--vae",
            str(models / "vae" / PROFILE["vae"]),
            "--dataset_config",
            str(config),
            "--output_dir",
            str(self.folder),
            "--output_name",
            "character",
            "--save_model_as",
            "safetensors",
            "--network_module",
            PROFILE["trainer"]["module"],
            "--network_train_unet_only",
            "--network_dim",
            str(rank),
            "--network_alpha",
            str(alpha),
            "--learning_rate",
            str(lr),
            "--optimizer_type",
            optimizer,
            "--lr_scheduler",
            scheduler,
            "--max_train_steps",
            str(steps),
            "--save_every_n_steps",
            str(interval),
            "--save_state",
            "--save_state_on_train_end",
            "--seed",
            str(int(p.get("seed", 42))),
            "--max_data_loader_n_workers",
            "0",
            "--gradient_accumulation_steps",
            str(accum),
            "--mixed_precision",
            precision,
            "--save_precision",
            precision,
            "--qwen_image_vae_2d",
            "--sdpa",
            "--timestep_sampling",
            "sigmoid",
            "--discrete_flow_shift",
            "1.0",
            "--log_with",
            "tensorboard",
            "--logging_dir",
            str(self.folder / "metrics"),
        ]
        for key, flag in [
            ("checkpointing", "--gradient_checkpointing"),
            ("latentCache", "--cache_latents"),
            ("textCache", "--cache_text_encoder_outputs"),
        ]:
            if p.get(key, True):
                args.append(flag)
        if swap:
            args.extend(["--blocks_to_swap", str(swap)])
        if p.get("epochs"):
            args.extend(
                ["--max_train_epochs", str(check_num(p, "epochs", 1, 1, 100000, True))]
            )
        if mode == "continued":
            args.extend(["--network_weights", str(inside(parent["path"]))])
        if mode == "resume":
            state = inside(parent["state"])
            if p.get("stateName"):
                candidate = p["stateName"]
                if candidate not in [
                    f.name for f in state.parent.glob("*-state") if f.is_dir()
                ]:
                    raise ValueError("未知訓練狀態")
                state = state.parent / candidate
            args.extend(["--resume", str(state), "--skip_until_initial_step"])
        if p.get("samplePrompt", "").strip():
            prompt_path = self.folder / "sample-prompts.txt"
            prompt_path.write_text(
                p["samplePrompt"].strip() + " --w 512 --h 512 --s 12 --d 42",
                encoding="utf8",
            )
            args.extend(
                [
                    "--sample_prompts",
                    str(prompt_path),
                    "--sample_every_n_steps",
                    str(interval),
                ]
            )
        args.append("--run_control")
        (self.folder / "command.json").write_text(
            json.dumps(args, indent=2), encoding="utf8"
        )
        try:
            with local_lock("training-gpu", wait=45):
                self.service("stop")
                import socket

                with socket.socket() as s:
                    if s.connect_ex(("127.0.0.1", 8189)) == 0:
                        raise RuntimeError("生成服務仍在佔用工作站連接埠")
                self.run_trainer(args, steps, run_control_cli)
        finally:
            self.service("start")
        out = self.folder / "character.safetensors"
        state_dir = self.folder / "character-state"
        control = run_control_cli.read_json(str(self.folder / "character_run/status.json")) or {}
        if control.get("state") == "stopped":
            out = Path(control["last_checkpoint"]["path"])
            state_dir = Path(control["last_state"]["path"])
            self.p["stoppedSafely"] = True
        if not out.exists():
            raise RuntimeError("Trainer 未產生 safetensors")
        version = "character-" + self.id + ".safetensors"
        reg = models / "loras" / version
        if reg.exists():
            raise FileExistsError(reg)
        try:
            os.link(out, reg)
        except OSError:
            shutil.copyfile(out, reg)
        data = {
            "name": p.get("version") or self.id[:8],
            "path": out.relative_to(WORK).as_posix(),
            "sha256": digest(out),
            "registered": version,
            "snapshot": p["snapshot"],
            "trigger": dataset["trigger"],
            "parent": p.get("parent") if parent else None,
            "job": self.id,
            "base": BASE,
            "config": p.copy(),
            "state": state_dir.relative_to(WORK).as_posix(),
            "checkpoints": [f.name for f in self.folder.glob("*.safetensors")],
            "states": [f.name for f in self.folder.glob("*-state")],
            "strength": p.get("strength", 1),
        }
        with db:
            key = save("model", self.char, data)
            for sample in (self.folder / "sample").glob("*.png"):
                image_record(
                    self.char,
                    sample,
                    sample.name,
                    "Synthetic",
                    "Trainer sample",
                    {"sampleModel": key},
                )
            return key

    def run_trainer(self, args, steps, run_control_cli):
        log = self.folder / "console.log"
        with log.open("wb") as fp:
            child = subprocess.Popen(
                args,
                cwd=TRAIN,
                stdout=fp,
                stderr=subprocess.STDOUT,
                creationflags=subprocess.CREATE_NO_WINDOW,
                env=dict(
                    os.environ,
                    PYTHONUTF8="1",
                    PYTHONIOENCODING="utf-8",
                    HF_HUB_OFFLINE="1",
                ),
            )
        control_dir = self.folder / "character_run"
        self.p.update(
            trainerPid=child.pid,
            trainerCreated=psutil.Process(child.pid).create_time(),
            totalSteps=steps,
        )
        losses = {}
        stop_sent = False
        while True:
            status = run_control_cli.read_json(str(control_dir / "status.json"))
            if status:
                progress = status["progress"]
                step = progress["global_step"]
                if status["loss"]["current"] is not None:
                    losses[step] = status["loss"]["current"]
                self.p.update(
                    step=step,
                    totalSteps=progress["max_train_steps"],
                    epoch=progress["epoch"],
                    currentLR=status["lr"],
                    losses=sorted(losses.items()),
                    eta=status["speed"].get("eta_sec"),
                    lastCheckpoint=status["last_checkpoint"],
                    lastSample=status["last_sample"],
                )
                if (
                    self.cancel.exists()
                    and not stop_sent
                    and status["state"] in ("starting", "running")
                ):
                    run_control_cli.send_command(
                        str(control_dir),
                        {"command": "stop", "save": True, "save_state": True},
                    )
                    stop_sent = True
            if child.poll() is not None:
                break
            self.report()
            time.sleep(1)
        if child.returncode:
            text = log.read_text(encoding="utf8", errors="replace")
            message = (
                "GPU 顯存不足；降低解析度或增加 Block Swap。"
                if "out of memory" in text.lower()
                else ""
            )
            raise RuntimeError(message + text[-2500:])


def execute(key):
    job = Job(key)
    job.report()
    try:
        if job.cancel.exists():
            raise InterruptedError("已取消")
        with local_lock("studio-worker", wait=120):
            result = {"generate": job.generate, "train": job.train, "tag": job.tag}[
                job.p["task"]
            ]()
        job.report(
            "stopped" if job.p.get("stoppedSafely") else "done",
            result=result,
            finished=time.time(),
        )
    except Exception as exc:
        with (job.folder / "console.log").open("a", encoding="utf8") as log:
            traceback.print_exc(file=log)
        job.report(
            "cancelled" if isinstance(exc, InterruptedError) else "failed",
            error=str(exc),
            finished=time.time(),
        )


if __name__ == "__main__":
    db = initialize()
    execute(sys.argv[1])
