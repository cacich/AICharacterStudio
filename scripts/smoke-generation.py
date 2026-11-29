"""Exercise the live local ComfyUI queue and store actual outputs and recipes."""

import argparse
import hashlib
import json
import time
import uuid

import requests
from PIL import Image, ImageStat, ImageDraw
from workflow import ROOT, STYLE, BOOST, build

URL = "http://127.0.0.1:8189"


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--steps", type=int, default=8)
    parser.add_argument(
        "--modes",
        nargs="+",
        default=["text", "aniframe", "reference", "multi-lora", "img2img", "inpaint"],
    )
    args = parser.parse_args()
    folder = ROOT / "workspace" / "validation" / ("generation-" + uuid.uuid4().hex[:12])
    folder.mkdir(parents=True)
    stats = requests.get(URL + "/system_stats", timeout=10).json()
    if not any(str(d["type"]) == "cuda" for d in stats["devices"]):
        raise RuntimeError("CUDA device missing")
    summary = {"system": stats, "jobs": []}
    q = requests.get(URL + "/queue", timeout=10).json()
    if q["queue_running"] or q["queue_pending"]:
        raise RuntimeError("The generation queue is busy")
    reference = None
    print(folder, flush=True)
    for name in args.modes:
        opts = dict(
            seed=49301,
            steps=args.steps,
            prompt="masterpiece, best quality, safe, solo, small friendly blue clockwork robot, yellow scarf, standing in a garden, full body",
            output=f"validation/{folder.name}/{name}",
        )
        if name == "aniframe":
            opts.update(
                loras=[("ANIFR_V1.1.safetensors", 0.9)],
                prompt=opts["prompt"] + ", @anifr",
            )
        elif name == "multi-lora":
            opts.update(loras=[(STYLE, 0.7), (BOOST, 0.5)])
        elif name in ("reference", "img2img", "inpaint"):
            if reference is None:
                raise ValueError("Run text mode before image modes")
            img = reference
            if name == "inpaint":
                img = folder / "masked-input.png"
                with Image.open(reference) as src:
                    rgba = src.convert("RGBA")
                    alpha = Image.new("L", rgba.size, 255)
                    ImageDraw.Draw(alpha).ellipse((128, 128, 384, 384), fill=0)
                    rgba.putalpha(alpha)
                    rgba.save(img)
            with img.open("rb") as fp:
                upload = requests.post(
                    URL + "/upload/image",
                    files={"image": (folder.name + "-" + img.name, fp, "image/png")},
                    timeout=30,
                )
                upload.raise_for_status()
            opts.update(
                mode=name,
                image=upload.json()["name"],
                prompt="masterpiece, best quality, safe, solo, sitting by a cafe window at sunset",
            )
        api, canvas = build(**opts)
        (folder / f"{name}.api.json").write_text(
            json.dumps(api, indent=2), encoding="utf8"
        )
        start = time.monotonic()
        resp = requests.post(
            URL + "/prompt",
            json={
                "prompt": api,
                "client_id": str(uuid.uuid4()),
                "extra_data": {"extra_pnginfo": {"workflow": canvas}},
            },
            timeout=30,
        )
        if not resp.ok:
            raise RuntimeError(resp.text)
        job = resp.json()["prompt_id"]
        while time.monotonic() - start < 1200:
            history = requests.get(URL + "/history/" + job, timeout=10).json().get(job)
            if history:
                break
            time.sleep(1)
        else:
            raise TimeoutError(job)
        (folder / f"{name}.history.json").write_text(
            json.dumps(history, indent=2), encoding="utf8"
        )
        if history["status"]["status_str"] != "success":
            raise RuntimeError(f"{name} failed. See {folder}/{name}.history.json")
        outputs = [
            im
            for node in history["outputs"].values()
            for im in node.get("images", [])
            if im.get("type") == "output"
        ]
        if not outputs:
            raise ValueError("ComfyUI returned no image")
        image = requests.get(URL + "/view", params=outputs[0], timeout=30)
        image.raise_for_status()
        path = folder / (name + ".png")
        path.write_bytes(image.content)
        with Image.open(path) as src:
            if (
                src.size != (512, 512)
                or max(ImageStat.Stat(src.convert("RGB")).stddev) < 1
            ):
                raise ValueError(f"Unexpected or blank image: {path}")
        if name == "text":
            reference = path
        record = {
            "mode": name,
            "prompt_id": job,
            "seconds": round(time.monotonic() - start, 2),
            "sha256": hashlib.sha256(image.content).hexdigest(),
            "file": path.name,
            "seed": opts["seed"],
            "steps": args.steps,
        }
        summary["jobs"].append(record)
        (folder / "results.json").write_text(
            json.dumps(summary, indent=2), encoding="utf8"
        )
        print(record, flush=True)


if __name__ == "__main__":
    run()
