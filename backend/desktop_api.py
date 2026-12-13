"""Desktop catalog, curation and production actions. All identifiers are resolved on the server."""

from catalog_sync import CatalogConflict
from model_config import model_config
import json
import base64
import hashlib
import io
import re
import tempfile
import os
from pathlib import Path
import secrets
import stat
import subprocess
import time
import uuid

from PIL import Image
from artwork_groups import classify
from artwork_metadata import canvas_graph, inspect, read_graph


def managed(root, name):
    target = (root / name).resolve()
    if not target.is_relative_to(root.resolve()) or not target.is_file():
        raise ValueError("找不到指定檔案")
    return target


def import_artwork(p, root):
    blob = base64.b64decode(p["bytes"], validate=True)
    with Image.open(io.BytesIO(blob)) as im:
        ext = {"PNG": ".png", "JPEG": ".jpg", "WEBP": ".webp"}.get(im.format)
        if not ext:
            raise ValueError("請選擇 PNG、JPEG 或 WebP 圖片")
        im.verify()
    if p["op"] == "previewArtwork":
        with Image.open(io.BytesIO(blob)) as im:
            data = inspect(im)
        data["workflows"] = list(data.pop("exports"))
        data.pop("raw", None)
        return data

    folder = p.get("folder", [])
    if not isinstance(folder, list):
        raise ValueError("無效的來源資料夾")
    parent = root.resolve(strict=True)
    for part in folder:
        if not isinstance(part, str) or not part or part in (".", "..") or re.search(r'[\\/:]', part):
            raise ValueError("無效的來源資料夾")
        parent = parent / part
        if parent.resolve(strict=True) != parent or not parent.is_dir():
            raise ValueError("來源資料夾已變更")
    stem = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", Path(p.get("name") or "clipboard").stem).strip(" .")[:64] or "clipboard"
    if Path(stem).is_reserved():
        stem = "_" + stem
    target = parent / (stem + "-" + hashlib.sha256(blob).hexdigest()[:16] + ext)
    if target.resolve() != target:
        raise ValueError("參考檔案位置已變更")
    with tempfile.NamedTemporaryFile(dir=parent, suffix=".part", delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(blob)
            f.close()
            try:
                os.link(tmp, target)
            except FileExistsError:
                if target.read_bytes() != blob:
                    raise ValueError("參考檔名衝突，請更改名稱後重試")
        finally:
            f.close()
            tmp.unlink(missing_ok=True)
    return target.relative_to(root.resolve()).as_posix()


def structure(doc):
    graph = canvas_graph(doc) if isinstance(doc.get("nodes"), list) else doc
    info = classify(graph)
    if not info:
        raise ValueError("無法辨識 ComfyUI 工作流")
    kinds = [str(n["class_type"]).lower() for n in graph.values()]
    patterns = {
        "inpaint": ("inpaint", "setlatentnoisemask"),
        "controlnet": ("controlnet",),
        "hires": ("latentupscale", "latentpixelscale"),
        "detailer": ("facedetail", "facefix", "facerestore"),
        "upscale": ("upscalewithmodel", "upscalemodelloader"),
    }
    techniques = [
        "img2img"
        if any(k.startswith("vaeencode") for k in kinds)
        and any(k == "loadimage" or "loadimagebase64" in k for k in kinds)
        else "txt2img"
    ]
    techniques.extend(
        key
        for key, parts in patterns.items()
        if any(p in k for k in kinds for p in parts)
    )
    if (
        sum("ksampler" in k or "samplercustom" in k for k in kinds) > 1
        and "hires" not in techniques
    ):
        techniques.append("hires")
    return dict(
        fingerprint=info[0], label=info[1], setting=info[2], techniques=techniques
    )


def prune_reference_index(s, seen=()):
    # Skip paths just checked by ref_index. Recheck only missing entries under the
    # writer lock so another scan cannot lose a newly discovered file.
    candidates = {row[0] for row in s.db.execute("select id from desktop_art")}.difference(seen)
    if not candidates:
        return
    root = (s.ROOT / "external_artworks").resolve()
    with s.db:
        s.db.execute("begin immediate")
        for key in candidates:
            path = root / key
            try:
                resolved = path.resolve(strict=True)
                if resolved.is_relative_to(root) and stat.S_ISREG(resolved.stat().st_mode):
                    continue
            except (FileNotFoundError, NotADirectoryError):
                pass
            s.db.execute("delete from desktop_art where id=?", (key,))


def reference_thumb_key(name, st):
    """參考作品縮圖快取的檔名；算法必須和 artwork_thumbs.go 的 artworkThumbKey 一致。"""
    return hashlib.sha256(f"{name}\n{st.st_mtime_ns}\n{st.st_size}".encode()).hexdigest()[:40]


def reference_thumb_color(path):
    """縮圖的平均色，作品牆在縮圖載入前拿來當底色。"""
    try:
        with Image.open(path) as im:
            im.draft("RGB", (32, 32))
            r, g, b = im.convert("RGB").resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
    except (OSError, ValueError):
        return None
    return f"#{r:02x}{g:02x}{b:02x}"


def prune_reference_thumbs(s, keep):
    """刪掉不再對應任何現有參考作品的縮圖：原圖被刪、換檔或搬走時，舊的縮圖都在這裡清掉。"""
    folder = s.ROOT / "runtime" / "cache" / "artwork-thumbs"
    if not folder.is_dir():
        return
    stale_before = time.time() - 3600
    for path in folder.iterdir():
        try:
            # 縮圖是 <key>.jpg，大面積顯示用的 JPEG 是 <key>-display.jpg
            if path.suffix == ".jpg" and path.stem.removesuffix("-display") not in keep:
                path.unlink()
            # 寫到一半中斷留下的暫存檔
            elif path.suffix == ".tmp" and path.stat().st_mtime < stale_before:
                path.unlink()
        except OSError:
            pass


def ref_index(s):
    root = s.ROOT / "external_artworks"
    resolved_root = root.resolve()
    thumbs = s.ROOT / "runtime" / "cache" / "artwork-thumbs"
    keep = set()
    items = []
    for parent, dirs, files in os.walk(root):
        dirs[:] = [
            name
            for name in dirs
            if not ((Path(parent) / name).lstat().st_file_attributes & 1024)
            and not (Path(parent) / name).is_symlink()
        ]
        for file in files:
            path = Path(parent) / file
            if path.suffix.lower() not in (
                ".jpg",
                ".jpeg",
                ".png",
                ".webp",
            ) or not path.resolve().is_relative_to(resolved_root):
                continue
            key = path.relative_to(root).as_posix()
            try:
                st = path.stat()
            except FileNotFoundError:
                continue
            stamp = "11-" + str(st.st_mtime_ns) + "-" + str(st.st_size)
            row = s.db.execute(
                "select payload from desktop_art where id=? and stamp=?", (key, stamp)
            ).fetchone()
            if row:
                item = json.loads(row[0])
            else:
                try:
                    with Image.open(path) as im:
                        item = inspect(im)
                    exports = item.pop("exports", {})
                    item.pop("raw", None)
                    graph = exports.get("prompt") or exports.get("workflow")
                    if graph:
                        doc = json.loads(graph)
                        item.update(structure(doc))
                        api = (
                            canvas_graph(doc)
                            if isinstance(doc.get("nodes"), list)
                            else doc
                        )
                        item["nodeCount"] = len(api)
                        item["miniGraph"] = {
                            k: {
                                "class_type": n["class_type"],
                                "inputs": {
                                    f: v
                                    for f, v in n["inputs"].items()
                                    if isinstance(v, list)
                                    and len(v) == 2
                                    and str(v[0]) in api
                                },
                            }
                            for k, n in api.items()
                        }
                    item["formats"] = list(exports)
                except (OSError, ValueError, TypeError, KeyError, RecursionError):
                    item = {"formats": []}
                with s.db:
                    s.db.execute(
                        "insert or replace into desktop_art values(?,?,?)",
                        (key, stamp, json.dumps(item)),
                    )
            thumb_key = reference_thumb_key(key, st)
            keep.add(thumb_key)
            # 縮圖做好之後才算得出平均色；算過就跟著這個版本的解析結果存起來
            if "color" not in item and (thumbs / f"{thumb_key}.jpg").is_file():
                color = reference_thumb_color(thumbs / f"{thumb_key}.jpg")
                if color:
                    item["color"] = color
                    with s.db:
                        s.db.execute(
                            "update desktop_art set payload=? where id=? and stamp=?",
                            (json.dumps(item), key, stamp),
                        )
            items.append(dict(item, id=key, modified=st.st_mtime, version=stamp))
    from reference_resources import attach_resources
    from lora_aliases import alias_map

    prune_reference_index(s, (item["id"] for item in items))
    prune_reference_thumbs(s, keep)
    checkpoints = [json.loads(raw) for (raw,) in s.db.execute("select data from desktop_meta where kind='civitaiCheckpoint'")]
    attach_resources(s.ROOT, items, aliases=alias_map(s.db), checkpoints=checkpoints)
    return sorted(items, key=lambda x: x["modified"], reverse=True)


def snapshot_recovery(s, p):
    # Creation publishes its owner marker under the same lock used for cleanup.
    cleanup = p["op"] == "cleanSnapshot"
    char = p.get("character")
    if cleanup or char:
        s.get(char, "character")
        characters = [char]
    else:
        characters = [r[0] for r in s.db.execute("select id from records where kind='character'")]
    result = []
    for owner in characters:
        if not re.fullmatch(r"[0-9a-f]{32}", owner):
            raise ValueError("角色識別碼無效")
        parent = s.WORK / "characters" / owner / "datasets"
        if parent.resolve() != parent.absolute():
            raise ValueError("資料集目錄位置已變更")
        if cleanup:
            key = p.get("id", "")
            if not isinstance(key, str) or not re.fullmatch(r"[0-9a-f]{32}", key):
                raise ValueError("快照識別碼無效")
            candidates = [parent / key]
        else:
            candidates = parent.iterdir() if parent.is_dir() else []
        for folder in candidates:
            if not re.fullmatch(r"[0-9a-f]{32}", folder.name):
                continue
            registered = s.db.execute("select 1 from records where id=?", (folder.name,)).fetchone()
            if registered:
                if cleanup:
                    raise ValueError("已登錄的版本無法透過中斷清理移除")
                continue
            if folder.resolve() != folder.absolute() or not folder.is_dir():
                if cleanup and folder.exists():
                    raise ValueError("快照目錄位置已變更")
                continue
            if s.snapshot_build_active(folder):
                if cleanup:
                    raise ValueError("快照仍在建立中")
                continue
            if cleanup:
                import shutil
                shutil.rmtree(folder)
                continue
            info = {}
            report = folder / ".build.json"
            if report.is_file() and report.resolve() == report.absolute():
                try:
                    data = json.loads(report.read_text("utf8"))
                    if isinstance(data, dict):
                        info = {k: data[k] for k in ("name","stage","file","error","total") if k in data}
                except (ValueError, OSError):
                    pass
            count = sum(1 for f in folder.glob("*/*/*.txt") if f.is_file())
            result.append(dict(info, character=owner, id=folder.name, copied=count,
                               path=folder.relative_to(s.WORK).as_posix()))
    return True if cleanup else result


def lora_files(s):
    root = s.ROOT / "shared_models/loras"
    out = []
    imported_bases = dict(s.db.execute(
        "select id,json_extract(data,'$.base') from desktop_meta where kind='lora' and json_type(data,'$.sourceVersion')='text'"
    ))
    known = {
        v["path"][6:]: v
        for v in model_config(s.ROOT, "official-loras.json")
    }
    # 排程時 Anima 收得下的 LoRA（和 studio.anima_weights 同一份清單），讓前端的判斷和後端一致
    # 設定檔不齊（例如只裝了部分模型的環境）時不提供這個欄位，前端退回官方清單與登錄紀錄
    try:
        anima_ready = {name for name, item in s.anima_weights()[1].items()
                       if item.get("architecture") == "Anima" and item["path"].startswith("loras/")}
    except (OSError, KeyError, ValueError):
        anima_ready = None
    from model_families import file_family
    resolved_root = root.resolve()
    hashes = []
    for f in root.rglob("*.safetensors"):
        if not f.resolve().is_relative_to(resolved_root):
            continue
        name = f.relative_to(root).as_posix()
        if "ref_adapter" in name.lower():
            continue
        st = f.stat()
        profile = s.KREA_LORAS.get(name) or known.get(name) or {}
        sha = profile.get("sha256")
        if not sha:
            cached = s.db.execute(
                "select digest from desktop_hash where path=? and size=? and mtime=?",
                (name, st.st_size, st.st_mtime_ns),
            ).fetchone()
            if cached:
                sha = cached[0]
            else:
                sha = s.digest(f)
                after = f.stat()
                if (st.st_size, st.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
                    raise ValueError("讀取期間 LoRA 檔案已變更，請重新整理")
                hashes.append((name, st.st_size, st.st_mtime_ns, sha))
        out.append(
            dict(
                official=bool(profile),
                **({} if anima_ready is None else {"animaReady": name in anima_ready}),
                id=name,
                size=st.st_size,
                created=st.st_mtime,
                base="krea2-turbo" if name in s.KREA_LORAS else imported_bases.get(name) or "anima",
                sha256=sha,
                strength=profile.get("strength", 1),
                strengthRange=profile.get("strengthRange", [-3, 3]),
                clip=profile.get("clipStrength", 1),
                aliases=profile.get("aliases") or [],
                # 檔頭判斷的架構家族（sd15、sdxl、anima…）；已下載的 checkpoint 用它判斷 LoRA 能不能用，判斷不出來是 unknown
                family=file_family(s.db, s.ROOT, f, "lora", "loras/" + name)[0],
            )
        )
    # Keep large file reads outside a write transaction on a normal inventory scan.
    if hashes:
        s.db.executemany("insert or replace into desktop_hash values(?,?,?,?)", hashes)
    return out


def reveal_image_file(path):
    import ctypes

    shell = ctypes.windll.shell32
    ole = ctypes.windll.ole32
    ctypes.OleDLL("ole32").CoInitialize(None)
    try:
        pidl = ctypes.c_void_p()
        ctypes.OleDLL("shell32").SHParseDisplayName(str(path), None, ctypes.byref(pidl), 0, None)
        try:
            result = shell.SHOpenFolderAndSelectItems(pidl, 0, None, 0)
            if result < 0:
                raise OSError(f"無法在檔案總管選取圖片（0x{result & 0xffffffff:08X}）")
        finally:
            ole.CoTaskMemFree(pidl)
    finally:
        ole.CoUninitialize()


def oversize(path, limit):
    """圖的長邊是否超過模型的尺寸上限；沒有上限時一律不算。"""
    if not isinstance(limit, (int, float)) or limit < 128:
        return False
    from PIL import Image
    with Image.open(path) as image:
        return max(image.size) > limit


def fit_source(path, limit, folder):
    """把超過尺寸上限的來源圖等比縮小成暫存檔（兩邊都是 16 的倍數，保留透明通道）；不需要縮小時回傳 None。"""
    if not oversize(path, limit):
        return None
    from tempfile import NamedTemporaryFile
    from pathlib import Path as FilePath
    from PIL import Image, ImageOps
    with Image.open(path) as image:
        image = ImageOps.exif_transpose(image)
        scale = limit / max(image.size)
        size = tuple(max(16, int(side * scale) // 16 * 16) for side in image.size)
        resized = image.convert("RGBA" if "A" in image.getbands() or "transparency" in image.info else "RGB").resize(size, Image.LANCZOS)
    with NamedTemporaryFile(dir=folder, suffix=".png", delete=False) as handle:
        target = FilePath(handle.name)
    resized.save(target, "PNG")
    return target


def mark_outputs(s, p):
    """Apply all marks under the caller's write lock, checking each original owner and version."""
    state = p.get("state")
    if state not in ("new", "keep", "trash"):
        raise ValueError("整理狀態無效")
    batch = p["op"] == "cullBatch"
    items = p.get("items") if batch else [p]
    if not isinstance(items, list) or not items:
        raise ValueError("請選擇生成產出")
    results = []
    seen = set()
    for item in items:
        if not isinstance(item, dict) or not isinstance(item.get("id"), str) or not item["id"]:
            raise ValueError("圖片識別碼無效")
        key = item["id"]
        if key in seen or (batch and not all(isinstance(item.get(field), str) for field in ("character", "version"))):
            raise ValueError("圖片重複或缺少歸屬、整理版本")
        seen.add(key)
        try:
            row = s.get(key, "image")
        except ValueError:
            if not batch:
                raise
            results.append(dict(id=key, status="missing"))
            continue
        data = row["data"]
        if not data.get("job"):
            if not batch:
                raise ValueError("請選擇生成產出")
            results.append(dict(id=key, status="invalid"))
            continue
        if (("character" in item and item["character"] != row["character"])
                or ("version" in item and item["version"] != data.get("cullVersion", ""))):
            if not batch:
                raise CatalogConflict("圖片歸屬或整理狀態已變更")
            results.append(dict(id=key, status="conflict"))
            continue
        version = uuid.uuid4().hex
        s.update(key, dict(data, cull=state, cullVersion=version), row["status"])
        results.append(dict(id=key, status="saved", version=version))
    if batch:
        return results
    return results[0]["version" if p.get("returnVersion") else "id"]


def dispatch(p, s):
    db = s.db
    op = p.get("op")

    def meta(kind, key):
        row = db.execute(
            "select data from desktop_meta where kind=? and id=?", (kind, key)
        ).fetchone()
        return json.loads(row[0]) if row else {}

    def put(kind, key, data):
        db.execute(
            "insert or replace into desktop_meta values(?,?,?)",
            (kind, key, json.dumps(data)),
        )

    if op in ("referenceGallery", "referenceGalleryImport"):
        from reference_gallery import dispatch as gallery_action
        return gallery_action(p, s)
    if op == "catalogVersions":
        from catalog_sync import versions
        return versions(s, p.get("files", False))
    if op == "state":
        kinds = ("reference", "family", "lora", "sessions", "assistants", "templates")
        requested = p.get("kinds")
        known_sessions = p.get("knownSessions")
        result = {}
        for kind in kinds:
            if isinstance(requested, list) and kind not in requested:
                continue
            data = result[kind] = {}
            incremental = kind == "sessions" and isinstance(known_sessions, dict)
            if incremental:
                result["sessionHashes"] = {}
            for key, raw in db.execute("select id,data from desktop_meta where kind=?", (kind,)):
                if incremental:
                    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
                    result["sessionHashes"][key] = digest
                    if known_sessions.get(key) == digest:
                        continue
                data[key] = json.loads(raw)
        return result
    if op == "searchReferences":
        words = str(p.get("q", "")).casefold().split()
        labels = " ".join(str(v) for v in words)
        if not labels:
            return []
        prune_reference_index(s)
        result = []
        for key, raw in db.execute("select id,payload from desktop_art"):
            d = json.loads(raw)
            family = (
                meta("family", d["fingerprint"]).get("name", "")
                if d.get("fingerprint")
                else ""
            )
            corpus = " ".join(
                [
                    key,
                    family,
                    d.get("label", ""),
                    *(d.get("positive") or []),
                    *(d.get("negative") or []),
                    *(d.get("models") or []),
                    str(d.get("loras", [])),
                    str(d.get("settings", {})),
                ]
            ).casefold()
            if all(t in corpus for t in words):
                result.append(key)
        return result
    if op == "deleteLora":
        # 檔案移到資源回收筒並清除登錄；自己管理交易
        from lora_delete import delete

        return delete(p, s)
    if op == "civitaiCredential":
        from civitai_credentials import settings

        return settings(p)
    if op in ("findCivitaiLora", "findCivitaiModel"):
        managed(s.ROOT / "external_artworks", p["art"])
        from civitai_lora import find

        return find(p, s)
    if op in ("installReferenceModel", "installReferenceLora"):
        # 下載期間的進度寫在 records（kind='download'），見 download_tasks；使用者取消時回傳 cancelled，和失敗分開
        managed(s.ROOT / "external_artworks", p["art"])
        from download_tasks import DownloadCancelled
        from reference_download import install, install_catalog_model
        from civitai_lora import install as install_civitai

        try:
            if p.get("civitaiVersion"):
                return install_civitai(p, s)
            if op == "installReferenceModel":
                return install_catalog_model(p, s)
            return install(p, s)
        except DownloadCancelled:
            return {"cancelled": True}
    if op in ("cancelDownload", "clearDownloads", "downloadsSweep"):
        import download_tasks

        if op == "cancelDownload":
            return download_tasks.cancel(s, str(p.get("id") or ""))
        if op == "clearDownloads":
            return download_tasks.clear(s)
        return download_tasks.sweep(s)
    if op == "references":
        return ref_index(s)
    if op in ("modelMemory", "setModelMemory", "freeModels"):
        import model_memory

        if op == "setModelMemory":
            model_memory.save_setting(db, p.get("idleUnloadMinutes"))
        elif op == "freeModels":
            model_memory.free_models()
        return model_memory.status(s.ROOT, db)
    if op in ("previewArtwork", "saveArtwork"):
        return import_artwork(p, s.ROOT / "external_artworks")
    if op == "loras":
        with db:
            return lora_files(s)
    if op == "checkpoints":
        # 可以拿來生成的 checkpoint（shared_models/checkpoints）：家族、變體、顯示名稱與大小
        from model_families import checkpoint_files
        with db:
            return checkpoint_files(db, s.ROOT)
    if op == "assistantLogin":
        from desktop_assistant import cli_command

        kind = p["assistant"]["id"]
        if kind not in ("claude", "codex", "gemini"):
            raise ValueError("未知助手")
        args = cli_command(kind, p["assistant"].get("target"), s.ROOT)
        args += {"claude": ["auth", "login"], "codex": ["login"], "gemini": []}[kind]
        subprocess.Popen(
            args,
            cwd=Path.home(),
            creationflags=subprocess.CREATE_NEW_CONSOLE,
            close_fds=True,
        )
        return True
    if op == "assistant" or op == "testAssistant":
        from desktop_assistant import invoke

        return invoke(p, s)
    if op == "characterProfile":
        from desktop_assistant import character_profile

        return character_profile(p, s)
    if op == "characterCompare":
        from desktop_assistant import character_compare

        return character_compare(p, s)
    if op == "loraSourceInfo":
        # 從 Civitai／Hugging Face 網址讀取 LoRA 的公開資訊（不寫入資料）
        from lora_source import lookup

        return lookup(p)
    if op == "characterTestCompare":
        # 助手要跑很久，不能包在交易裡；開始與結束各自寫入
        from character_test import compare

        return compare(p, s)
    if op == "jobGraph":
        row = s.get(p["id"], "job")
        f = s.inside("jobs/" + row["id"] + "/recipe.json")
        return json.loads(f.read_text("utf8"))["api"] if f.is_file() else {}
    if op == "revealImage":
        if p.get("ref"):
            path = managed(s.ROOT / "external_artworks", p["ref"])
        else:
            record = s.get(p["id"])
            field = "preview" if p.get("preview") and record["kind"] == "job" else "path"
            if field == "path" and record["kind"] not in ("image", "reference"):
                raise ValueError("請選擇圖片")
            path = s.inside(record["data"].get(field, ""))
        if not path.is_file() or path.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif"):
            raise ValueError("找不到圖片原檔")
        reveal_image_file(path)
        return True
    if op == "loraFile":
        f = managed(s.ROOT / "shared_models/loras", p["id"])
        if f.suffix.lower() != ".safetensors":
            raise ValueError("請選擇 LoRA 權重")
        if p.get("reveal"):
            subprocess.Popen(["explorer.exe", "/select,", str(f)])
            return True
        return s.digest(f)
    if op == "hardware":
        import psutil

        vm = psutil.virtual_memory()
        stats = dict(
            ram=vm.percent, ramTotal=vm.total // 1048576, vramTotal=0, gpu=0, vram=0
        )
        try:
            raw = subprocess.check_output(
                [
                    "nvidia-smi",
                    "--query-gpu=utilization.gpu,memory.used,memory.total",
                    "--format=csv,noheader,nounits",
                ],
                text=True,
                creationflags=subprocess.CREATE_NO_WINDOW,
                timeout=4,
            )
            gpu, used, total = map(int, raw.splitlines()[0].split(","))
            stats.update(gpu=gpu, vram=100 * used / total, vramTotal=total)
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
        return stats
    if op in ("inspectFlow", "flowList"):

        def flow(doc):
            from desktop_workflow import strip_guidance
            changed = strip_guidance(doc)
            graph = canvas_graph(doc) if isinstance(doc.get("nodes"), list) else doc
            info = structure(doc)
            if changed:
                info["exportJson"] = json.dumps(doc, ensure_ascii=False, indent=2)
            parsed = dict(
                positive=[],
                negative=[],
                otherText=[],
                models=[],
                loras=[],
                triggers=[],
                settings={},
            )
            read_graph(parsed, graph)
            from desktop_workflow import source_latent_inputs
            slots = s.workflow_image_slots(doc)
            return dict(info, graph=graph, params=parsed, imageSlots=slots,
                        canEncodeSource=not slots and bool(source_latent_inputs(graph)))

        if op == "inspectFlow":
            return flow(json.loads(p["json"]))
        result = []
        for (key,) in db.execute("select id from records where kind='workflow'"):
            row = s.get(key)
            d = row["data"]
            try:
                item = flow(json.loads(s.inside(d["path"]).read_text("utf8")))
            except (ValueError, OSError):
                continue
            result.append(
                dict(item, **{"id": key, "created": row["created"], "data": d})
            )
        return result
    with db:
        db.execute("begin immediate")
        if op == "meta":
            kind, key = p["kind"], str(p["id"])
            allowed = {
                "reference": {"favorite"},
                "family": {"name"},
                "lora": {
                    "name",
                    "own",
                    "author",
                    "source",
                    "license",
                    "type",
                    "base",
                    "triggers",
                    "strength",
                    "clip",
                    "tags",
                    "note",
                    "favorite",
                    "current",
                    "organized",
                    "preview",
                    "hash",
                    "cover",
                },
                "templates": {"items"},
                "assistants": {"items"},
                "sessions": {"session"},
            }
            if kind not in allowed or not key or set(p["patch"]) - allowed[kind]:
                raise ValueError("不支援的目錄欄位")
            current = meta(kind, key)
            if "base" in p:
                from catalog_sync import merge_changes
                base = p["base"]
                if not current and base:
                    raise CatalogConflict("這筆資料已由其他分頁刪除")
                p["patch"] = merge_changes(base or {}, p["patch"], current)
            for field, old in p.get("expectedFields", {}).items():
                if current.get(field) != old and current.get(field) != p["patch"].get(field):
                    raise CatalogConflict("欄位已由其他分頁修改：" + field)
            # LoRA 封面：使用者指定的圖片紀錄 ID，空字串表示改回自動挑選
            cover = p["patch"].get("cover") if kind == "lora" else None
            if cover:
                row = db.execute("select kind from records where id=?", (str(cover),)).fetchone()
                if not row or row[0] not in ("image", "reference"):
                    raise ValueError("找不到封面圖片")
            if kind == "lora" and p["patch"].get("organized"):
                f = managed(s.ROOT / "shared_models/loras", key)
                known = next((v for v in lora_files(s) if v["id"] == key), None)
                if not known:
                    raise ValueError("找不到模型")
                registered = db.execute(
                    "select 1 from records where kind in ('model','lora') and json_extract(data,'$.registered')=?",
                    (key,),
                ).fetchone()
                if not known["official"] and not registered and p["patch"].get("base") == "Krea 2":
                    # 自己放進 LoRA 資料夾的 Krea 2 權重：和參考資源安裝的一樣登錄到 downloaded_k2，
                    # 之後列表就會辨識為 Krea 2，生成時也能套用
                    from safetensors import safe_open

                    with safe_open(f, framework="numpy") as tensors:
                        info = tensors.metadata() or {}
                    if info.get("ss_network_module") == "networks.lora_anima" or info.get("ss_base_model_version") == "anima":
                        raise ValueError("這個檔案是 Anima LoRA，請把基底模型改選 Anima")
                    profile = dict(
                        path="loras/" + key,
                        sha256=known["sha256"] or s.digest(f),
                        architecture="Krea 2",
                        strength=float(p["patch"]["strength"] if p["patch"].get("strength") not in ("", None) else 1),
                        clipStrength=float(p["patch"]["clip"] if p["patch"].get("clip") not in ("", None) else 1),
                        source=str(p["patch"].get("source") or ""),
                    )

                    db.execute("insert or replace into downloaded_k2(name,profile) values(?,?)", (key, json.dumps(profile)))
                    s.KREA_LORAS[key] = profile
                elif not known["official"] and not registered and not (current.get("sourceVersion") and
                        p["patch"].get("base", current.get("base")) not in ("Anima", "Krea 2")):
                    if "/" in key:
                        raise ValueError("Anima LoRA 要放在 LoRA 資料夾的最上層才能登錄；Krea 2 的權重請把基底模型選 Krea 2")
                    char = p.get("character")
                    s.action(
                        "register",
                        dict(
                            character=char,
                            file=key,
                            version="v1",
                            source=p["patch"].get("source") or "本機",
                            license=p["patch"].get("license") or "未指定",
                        ),
                    )
                k2_row = db.execute("select profile from downloaded_k2 where name=?", (key,)).fetchone()
                if k2_row:
                    from lora_aliases import fill

                    fill(db, key, json.loads(k2_row[0]))
                p["patch"]["hash"] = known["sha256"] or s.digest(f)
            put(kind, key, meta(kind, key) | p["patch"])
            return key
        if op == "claimRoundReview":
            key = str(p["session"]) + "/" + str(p["round"])
            session = meta("sessions", str(p["session"])).get("session", {})
            reviewed = any(r.get("id") == p["round"] and r.get("reviewed") for r in session.get("rounds", []))
            if reviewed or meta("reviewClaim", key).get("until", 0) > time.time():
                return False
            put("reviewClaim", key, {"until": time.time() + 600})
            return True
        if op == "removeSession":
            if "base" in p and meta("sessions", p["id"]) not in ({}, p["base"]):
                raise CatalogConflict("對話已由其他分頁修改，請核對後再刪除")
            db.execute("delete from desktop_meta where kind='roundReceipt' and json_extract(data,'$.session')=?", (p["id"],))
            db.execute(
                "delete from desktop_meta where kind='sessions' and id=?", (p["id"],)
            )
            return True
        if op in ("upload", "slot"):
            import base64
            from tempfile import NamedTemporaryFile
            from pathlib import Path as FilePath

            char = p.get("character") or ""
            if char:
                s.get(char, "character")
            slot = p.get("slot", "attachment")
            if op == "upload":
                with NamedTemporaryFile(dir=s.WORK, delete=False) as f:
                    path = FilePath(f.name)
                    try:
                        f.write(base64.b64decode(p["bytes"], validate=True))
                    except Exception:
                        f.close()
                        path.unlink(missing_ok=True)
                        raise
            elif p.get("ref"):
                path = managed(s.ROOT / "external_artworks", p["ref"])
            else:
                rec = s.get(p["id"])
                if rec["kind"] not in ("reference", "image"):
                    raise ValueError("來源無效")
                path = s.inside(rec["data"]["path"])
                if slot in ("source", "character") and rec["kind"] == "image" and not (slot == "source" and oversize(path, p.get("maxSize"))):
                    return rec["id"]
            uploaded = path if op == "upload" else None
            fitted = None
            try:
                if slot == "source":
                    # 圖生圖會以來源圖的原尺寸編碼：超過模型尺寸上限時先縮小一份，原圖不動
                    fitted = fit_source(path, p.get("maxSize"), s.WORK)
                    if fitted:
                        path = fitted
                if slot in ("outfit", "pose"):
                    return s.save_reference(path, slot, p.get("name", path.name))
                if slot in ("source", "character"):
                    # 沒指定角色時，沿用這張圖原本所屬的角色（縮小的複本和原圖放在同一位角色名下）
                    if not char and op == "slot" and not p.get("ref"):
                        char = rec.get("character") or ""
                    if not char:
                        raise ValueError("使用來源圖時請先選角色")
                    return s.image_record(
                        char, path, p.get("name", path.name), "Others", "生成參考"
                    )
                return s.image_record(
                    "",
                    path,
                    p.get("name", path.name),
                    "attachment",
                    "對話附件",
                    kind="reference",
                )
            finally:
                if fitted:
                    fitted.unlink(missing_ok=True)
                if uploaded:
                    uploaded.unlink(missing_ok=True)
        if op == "registerCheckpoint":
            parent = s.get(p["parent"], "model")
            for (key,) in db.execute(
                "select id from records where kind='model' and json_extract(data,'$.checkpointOf')=?",
                (parent["id"],),
            ):
                child = s.get(key)
                if Path(child["data"]["path"]).name == p["file"]:
                    return key
            return s.action(
                "checkpointModel",
                dict(character=parent["character"], id=parent["id"], file=p["file"]),
            )
        if op in ("cull", "cullBatch"):
            return mark_outputs(s, p)
        if op == "promote":
            row = s.get(p["id"], "image")
            d = row["data"]
            if not d.get("job"):
                raise ValueError("請選擇生成產出")
            if (
                d.get("promoted")
                and db.execute(
                    "select 1 from records where id=?", (d["promoted"],)
                ).fetchone()
            ):
                return d["promoted"]
            target = s.image_record(
                row["character"],
                s.inside(d["path"]),
                d["name"],
                "Synthetic",
                d["origin"],
                {
                    "lineage": d["lineage"],
                    "promotedFrom": row["id"],
                    "license": d.get("license", ""),
                },
            )
            s.update(row["id"], dict(d, promoted=target), row["status"])
            # 新加入的素材 caption 一定是空的：直接排入 WD14，完成時由 worker 把建議填進 caption
            s.action("enqueue", {"task": "tag", "character": row["character"], "ids": [target], "fillEmpty": True})
            return target
        if op == "upscale":
            # 只放大不重畫：建立一般生成任務，成品歸到來源圖所屬角色的我的產出
            row = s.get(p["id"], "image")
            if not row["character"]:
                raise ValueError("這張圖不屬於任何角色，無法放大")
            return s.action("enqueue", {
                "character": row["character"], "task": "generate", "baseModel": s.UPSCALE,
                "reference": row["id"], "referenceCharacter": row["character"], "scale": p.get("scale"),
                "prompt": "", "workflowLabel": f"放大 ×{p.get('scale')}",
            })
        if op == "handoffContext":
            # 交給外部圖像工具（Gemini）時要一起附上的角色資料與原作圖
            from character_test import reference_ids
            row = s.get(p["id"])
            if row["kind"] != "image" or not row["character"]:
                return {"character": None, "references": []}
            character = s.get(row["character"], "character")["data"]
            refs = []
            for key in reference_ids(s, row["character"]):
                if key == row["id"]:
                    continue
                d = s.get(key, "image")["data"]
                refs.append({"id": key, "name": d.get("name", ""), "width": d.get("width", 0), "height": d.get("height", 0)})
            return {"character": {"id": row["character"], "name": character.get("name", ""), "game": character.get("game", ""),
                                  "trigger": character.get("trigger", "")}, "references": refs}
        if op == "importRefined":
            # 外部工具修好的圖：存成同角色的「修正」訓練素材，記住從哪張圖修來，並自動填 caption
            import base64
            from tempfile import NamedTemporaryFile
            from pathlib import Path as FilePath
            row = s.get(p["id"], "image")
            if not row["character"]:
                raise ValueError("這張圖不屬於任何角色，請改到訓練素材匯入")
            tool = str(p.get("tool") or "Gemini")[:40]
            with NamedTemporaryFile(dir=s.WORK, delete=False) as f:
                path = FilePath(f.name)
                f.write(base64.b64decode(p["bytes"], validate=True))
            try:
                target = s.image_record(
                    row["character"], path, str(p.get("name") or "refined.png")[:120], "Corrected",
                    f"{tool} 精修，來源 {row['data'].get('name') or row['id']}",
                    {"refinedFrom": row["id"], "refineTool": tool, "refineTemplate": str(p.get("template") or "")[:40]},
                )
            finally:
                path.unlink(missing_ok=True)
            s.action("enqueue", {"task": "tag", "character": row["character"], "ids": [target], "fillEmpty": True})
            return target
        if op == "moveOutputs":
            from image_move import move_outputs
            return move_outputs(s, p.get("ids"), p.get("target"))
        if op == "moveImages":
            from image_move import move_images
            return move_images(s, p.get("character", ""), p.get("ids"), p.get("target"), p.get("source"))
        if op == "removeCharacter":
            from image_deletion import queue_character_deletion
            row = s.get(p["id"], "character")
            if any(s.snapshot_build_active(folder) for folder in (s.WORK / "characters" / row["id"] / "datasets").glob("*") if folder.is_dir()):
                raise ValueError("角色的快照仍在建立中")
            return {"deleted": True, "sessions": queue_character_deletion(db, row["id"])}
        if op in ("snapshotDiagnostics", "cleanSnapshot"):
            return snapshot_recovery(s, p)
        if op in ("workflowSave", "workflowStripLoras"):
            from workflow_loras import strip_loras
            if op == "workflowSave":
                raw, origin = p["json"], p.get("origin", "import")
            else:
                # 已存的版本不就地修改（方案與任務以檔案雜湊對照），移除 LoRA 後存成同名的新版本
                source = s.get(p["id"], "workflow")
                raw, origin = s.inside(source["data"]["path"]).read_text("utf8"), source["data"].get("origin", "import")
                p = dict(p, name=source["data"]["name"])
            from desktop_workflow import strip_guidance
            doc = json.loads(raw)
            if strip_guidance(doc):
                raw = json.dumps(doc, ensure_ascii=False, indent=2)
            if p.get("dropLoras"):
                doc, removed = strip_loras(doc, p["dropLoras"])
                if not removed and op == "workflowStripLoras":
                    raise ValueError("這個版本的節點圖裡沒有選取的 LoRA")
                raw = json.dumps(doc, ensure_ascii=False, indent=2)
            elif op == "workflowStripLoras":
                raise ValueError("請選擇要移除的 LoRA")
            # A workflow can belong to the global library before any characters exist.
            info = structure(doc)
            key = uuid.uuid4().hex
            target = s.inside("workflows/" + key + ".json")
            name = s.check_text(p.get("name"), "工作流名稱")
            version = s.check_text(p.get("version"), "版本")
            if db.execute(
                "select 1 from records where kind='workflow' and json_extract(data,'$.name')=? and json_extract(data,'$.version')=?",
                (name, version),
            ).fetchone():
                raise ValueError("同名版本已存在")
            target.parent.mkdir(exist_ok=True)
            target.write_text(raw, "utf8")
            return s.save(
                "workflow",
                "",
                dict(
                    info,
                    name=name,
                    version=version,
                    format="canvas" if isinstance(doc.get("nodes"), list) else "api",
                    origin=origin,
                    path=target.relative_to(s.WORK).as_posix(),
                    sha256=s.digest(target),
                    note=str(p.get("note") or ""),
                ),
                key=key,
            )
        if op == "workflowEdit":
            if p.get("action") in ("delete", "deleteGroup") and not db.execute(
                "select 1 from records where id=?", (p["id"],)
            ).fetchone():
                return True
            row = s.get(p["id"], "workflow")
            old = row["data"]["name"]
            group = [
                s.get(r[0])
                for r in db.execute(
                    "select id from records where kind='workflow' and json_extract(data,'$.name')=?",
                    (old,),
                )
            ]
            if p.get("action") == "rename" and any(
                r[0] != old
                for r in db.execute(
                    "select distinct json_extract(data,'$.name') from records where kind='workflow' and json_extract(data,'$.name')=?",
                    (p.get("name"),),
                )
            ):
                raise ValueError("已有同名工作流")
            for r in group:
                d = r["data"]
                mode = p["action"]
                if mode == "rename":
                    d["name"] = s.check_text(p["name"], "名稱")
                elif mode == "default":
                    d["default"] = r["id"] == row["id"]
                elif mode == "note" and r["id"] == row["id"]:
                    d["note"] = str(p["note"])
                elif mode == "deleteGroup" or mode == "delete" and r["id"] == row["id"]:
                    from image_deletion import queue_workflow_deletion
                    queue_workflow_deletion(db, r)
                    continue
                s.update(r["id"], d, r["status"])
            return True
        if op == "characterTest":
            from character_test import dispatch as character_test

            return character_test(p, s)
        if op == "preview":
            name = p["id"]
            file = managed(s.ROOT / "shared_models/loras", name)
            seed = int(p.get("seed", secrets.randbits(44)))
            jobs = []
            base = "krea2-turbo" if name in s.KREA_LORAS else "anima"
            for weight in [0, 0.4, 0.7, 1, 1.3]:
                params = dict(
                    character=p["character"],
                    task="generate",
                    mode="text",
                    baseModel=base,
                    seed=seed,
                    width=768,
                    height=1024,
                    steps=8 if base != "anima" else 30,
                    cfg=1 if base != "anima" else 4.5,
                    prompt=s.check_text(p["prompt"], "Prompt"),
                    loras=[dict(name=name, strength=weight, clipStrength=weight)]
                    if weight
                    else [],
                )
                jobs.append(s.action("enqueue", params, use_character_defaults=False))
            preview = dict(
                seed=seed,
                jobs=jobs,
                prompt=p["prompt"],
                strengths=[0, 0.4, 0.7, 1, 1.3],
            )
            put(
                "lora",
                p.get("group") or name,
                dict(meta("lora", p.get("group") or name), preview=preview),
            )
            return preview
        if op == "workRecord":
            # 多人場景沒有主角：同一部作品的角色一起出場時，產出歸到這部作品自己的一格；
            # 跨作品（mixed）時歸到共用的「多人構圖」一格
            if p.get("mixed"):
                row = db.execute(
                    "select id from records where kind='character' and json_extract(data,'$.desktopMixed')=1"
                ).fetchone()
                if row:
                    return row[0]
                return s.action("character", dict(name="多人構圖", game="多人構圖", trigger="group_" + secrets.token_hex(4),
                                                  desktopWork=True, desktopMixed=True))
            game = s.check_text(p.get("game"), "作品名稱").strip()
            row = db.execute(
                "select id from records where kind='character' and json_extract(data,'$.desktopWork')=1"
                " and json_extract(data,'$.desktopMixed') is null and json_extract(data,'$.game')=?",
                (game,),
            ).fetchone()
            if row:
                return row[0]
            return s.action("character", dict(name=game, game=game, trigger="work_" + secrets.token_hex(4), desktopWork=True))
        def general_record():
            # 沒有指定角色的生成歸到「自由創作」這一格，第一次需要時建立
            row = db.execute(
                "select id from records where kind='character' and json_extract(data,'$.desktopGeneral')=1"
            ).fetchone()
            return row[0] if row else s.action("character", dict(
                name="自由創作", game="工作室", trigger="studio_free_" + secrets.token_hex(3), desktopGeneral=True))

        if op == "generalRecord":
            return general_record()
        if op == "queueRound":
            if not isinstance(p["items"], list) or not 1 <= len(p["items"]) <= 128:
                raise ValueError("單輪需 1 至 128 個任務")
            token = p.get("submissionId")
            if token:
                digest = hashlib.sha256(json.dumps([p.get("session"), p.get("character"), p["items"]],
                                                    sort_keys=True).encode()).hexdigest()
                receipt = meta("roundReceipt", token)
                if receipt:
                    if receipt["digest"] != digest:
                        raise ValueError("排程識別碼已用於其他方案")
                    return receipt["jobs"]
            for item in p["items"]:
                if not item.get("planWorkflowHash"):
                    continue
                flow = s.need(item.get("workflowId"), "workflow", "這個方案使用的工作流版本已被移除，請重新取得生成方案。")
                if flow["data"]["sha256"] != item["planWorkflowHash"]:
                    raise ValueError("工作流版本已變更，請重新取得生成方案")
            char = p.get("character") or general_record()
            jobs = []
            for number, item in enumerate(p["items"], 1):
                try:
                    jobs.append(s.action("enqueue", dict(item, task="generate", character=char),
                                         use_character_defaults=not item.get("frozenPlan")))
                except ValueError as error:
                    # 一輪多張時指出是哪一張；整輪仍然一起取消
                    raise ValueError(f"第 {number} 張：{error}" if len(p["items"]) > 1 else str(error)) from None
            if token:
                put("roundReceipt", token, {"digest": digest, "session": p["session"], "jobs": jobs})
            return jobs
    raise ValueError("未知桌面操作")
