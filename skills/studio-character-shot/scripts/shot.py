"""Compose, save, submit or inspect a local Character Studio shot."""

import argparse
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

API = "http://127.0.0.1:8190/api/"
BLOCKS = ("Quality", "Identity", "Appearance", "Outfit", "Expression", "Action",
          "Environment", "Camera", "Shot", "Lighting", "Style", "Negative")
DEFAULTS = dict(seed=42, steps=30, cfg=4.5, width=640, height=832, batch=1,
                sampler="er_sde", scheduler="simple", guidance=4.5, reference_strength=1,
                loras=[], reference="", referenceCharacter="", pose="", poseDenoise=0.78,
                outfit="", outfitGuide="image", outfitText="", poseText="")


def request(route, data=None):
    body = json.dumps(data).encode() if data is not None else None
    with urlopen(Request(API + route, body, {"Content-Type": "application/json"}), timeout=60) as response:
        result = json.load(response)
    return result if data is None else result["result"]


def compose(spec):
    settings = spec.get("settings", {})
    unknown = (settings.keys() - DEFAULTS.keys()) | (spec["blocks"].keys() - set(BLOCKS))
    if unknown:
        raise ValueError(f"不支援的欄位：{sorted(unknown)}")
    blocks = {name: spec["blocks"].get(name, "").strip() for name in BLOCKS}
    payload = DEFAULTS | settings
    base = ", ".join(blocks[k] for k in BLOCKS if k != "Negative" and blocks[k])
    positive = ", ".join(filter(None, (base, payload["outfitText"], payload["poseText"])))
    if not positive.strip():
        raise ValueError("請提供此鏡的正向提示詞")
    if payload["outfitGuide"] == "description" and not all(
        payload[k] for k in ("reference", "outfit", "outfitText")
    ):
        raise ValueError("角色優先換裝需要角色圖、服裝圖及服裝描述")
    return blocks, dict(payload, task="generate", character=spec.get("character", ""),
                        mode="reference" if payload["reference"] else "text",
                        manualPrompt=base, prompt=positive, negative=blocks["Negative"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("spec", type=Path)
    parser.add_argument("--save-template", action="store_true")
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--render", action="store_true")
    action.add_argument("--status", metavar="JOB_ID")
    args = parser.parse_args()
    spec = json.loads(args.spec.read_text(encoding="utf-8-sig"))
    blocks, payload = compose(spec)
    if not (args.render or args.save_template or args.status):
        return payload
    cid = payload["character"]
    if not cid:
        raise ValueError("工作室操作需要角色 ID")
    records = request("records?" + urlencode({"character": cid}))
    if not any(r["kind"] == "character" and r["id"] == cid for r in records):
        raise ValueError("找不到指定角色")
    if args.status:
        job = next((r for r in records if r["kind"] == "job" and r["id"] == args.status), None)
        if not job:
            raise ValueError("找不到這個角色的任務")
        return {"status": job["status"], "job": job["id"], **{k: job["data"].get(k)
                for k in ("step", "totalSteps", "result", "error")}}
    result = {}
    if args.save_template:
        saved_blocks = dict(blocks)
        for group, field in (("Outfit", "outfitText"), ("Action", "poseText")):
            saved_blocks[group] = ", ".join(filter(None, (blocks[group], payload[field])))
        template = {"name": spec["name"], "blocks": saved_blocks}
        match = next((r for r in records if r["kind"] == "template" and
                      all(r["data"].get(k) == v for k, v in template.items())), None)
        result["template"] = match["id"] if match else request("template", dict(template, character=cid))
    if args.render:
        result["job"] = request("enqueue", payload)
    return result


if __name__ == "__main__":
    print(json.dumps(main(), ensure_ascii=False, indent=2))
