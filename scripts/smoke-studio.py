"""Run the actual HTTP workflow on a separate, visibly labelled fixture project."""

import base64
import io
import json
from pathlib import Path
import time
import uuid
from PIL import Image, ImageDraw
import requests

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:8190"


def post(op, data):
    r = requests.post(URL + "/api/" + op, json=data, timeout=120)
    if not r.ok:
        raise RuntimeError(r.text)
    return r.json()["result"]


def run():
    report = {}
    folder = ROOT / "workspace/validation" / ("studio-" + uuid.uuid4().hex[:12])
    folder.mkdir(parents=True)

    def mark(name, value):
        report[name] = value
        (folder / "results.json").write_text(
            json.dumps(report, indent=2, ensure_ascii=False), encoding="utf8"
        )
        print(name, value, flush=True)

    char = post(
        "character",
        {
            "game": "工作站測試素材",
            "name": "幾何機器人 · 驗證專用",
            "trigger": "studiofixturebot",
            "core": "small blue square robot with two yellow eyes",
            "source": "程序繪製的原創測試圖，僅用於工作站驗證",
        },
    )
    mark("character", char)

    def call(op, **kw):
        return post(op, dict(character=char, **kw))

    def records():
        return requests.get(
            URL + "/api/records", params={"character": char}, timeout=10
        ).json()

    def wait(job):
        for _ in range(1800):
            row = next(r for r in records() if r["id"] == job)
            if row["status"] == "done":
                return row["data"]["result"]
            if row["status"] not in ("queued", "running"):
                raise RuntimeError(str(row["data"].get("error", row["status"])))
            time.sleep(1)
        raise TimeoutError(job)

    ids = []
    for index, color in enumerate(("#a9d5d1", "#e5ceb4")):
        im = Image.new("RGB", (512, 512), color)
        d = ImageDraw.Draw(im)
        x = 140 + index * 55
        y = 150 + index * 20
        d.rounded_rectangle((x, y, x + 190, y + 160), radius=18, fill="#326c9f")
        for xx in (x + 43, x + 120):
            d.ellipse((xx, y + 45, xx + 27, y + 72), fill="#ffd76e")
        d.rectangle((x + 40, y + 160, x + 150, y + 220), fill="#345d80")
        buf = io.BytesIO()
        im.save(buf, format="PNG")
        ids.append(
            call(
                "import",
                name=f"original-fixture-{index}.png",
                source="Official",
                origin="本機原創 QA 測試素材",
                bytes=base64.b64encode(buf.getvalue()).decode(),
            )
        )
    mark("imported", ids)
    refs = wait(
        call(
            "enqueue",
            task="generate",
            mode="reference",
            reference=ids[0],
            prompt="safe, small robot, sitting in a park",
            steps=3,
            seed=42,
        )
    )
    mark("galleryGenerated", refs)
    fresh = next(r for r in records() if r["id"] == refs[0])
    assert fresh["status"] == "Pending Review" and not fresh["data"]["included"]
    # QA fixture reproduces the user's explicit review operation on the two original drawings.
    call(
        "review",
        ids=ids,
        status="Approved",
        included=True,
        caption="blue square robot, two yellow eyes, flat background",
    )
    snap = call(
        "snapshot", name="QA original drawings", Official=1, Synthetic=1, Corrected=1
    )
    mark("snapshot", snap)
    modeljob = call(
        "enqueue",
        task="train",
        mode="fresh",
        snapshot=snap,
        steps=2,
        rank=4,
        swap=12,
        seed=42,
        interval=1,
        version="smoke-v0.1",
    )
    mark("trainJob", modeljob)
    model = wait(modeljob)
    mark("model", model)
    record = next(r for r in records() if r["id"] == model)
    loras = [
        {"name": record["data"]["registered"], "strength": 0.9},
        {"name": "ANIFR_V1.1.safetensors", "strength": 0.85},
    ]
    images = wait(
        call(
            "enqueue",
            task="generate",
            mode="text",
            prompt="studiofixturebot, blue robot, standing at a window, @anifr",
            seed=42,
            steps=6,
            loras=loras,
        )
    )
    mark("characterPlusAniFrame", images)
    print(folder, flush=True)


if __name__ == "__main__":
    run()
