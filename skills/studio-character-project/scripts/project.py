"""Import character sheets and linked pixel regions into the local studio."""

import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from PIL import Image, ImageOps

API = "http://127.0.0.1:8190/api/"


def request(route, data=None):
    body = json.dumps(data).encode() if data is not None else None
    with urlopen(Request(API + route, body, {"Content-Type": "application/json"}), timeout=120) as response:
        result = json.load(response)
    return result if data is None else result["result"]


def run(spec, directory):
    char = spec["character"]
    keys = ("game", "name", "trigger")
    if not all(isinstance(char.get(k), str) and char[k].strip() for k in keys):
        raise ValueError("需要作品名稱、角色名稱及 Trigger")
    projects = request("records?character=")
    matches = [r for r in projects if r["kind"] == "character" and all(r["data"].get(k) == char[k] for k in keys)]
    if len(matches) > 1:
        raise ValueError("找到多個相同識別的專案，請先在工作室確認目標")
    cid = matches[0]["id"] if matches else request("character", char)
    records = request("records?" + urlencode({"character": cid}))
    results = []

    def add(name, content, source, origin, parent=None):
        digest = hashlib.sha256(content).hexdigest()
        for row in records:
            data = row["data"]
            if (row["kind"] == "image" and data.get("sha256") == digest
                    and data.get("source") == source and data.get("origin") == origin
                    and (parent is None or parent in data.get("lineage", []))):
                return row["id"]
        key = request("import", {"character": cid, "name": name, "source": source,
            "origin": origin, "bytes": base64.b64encode(content).decode("ascii"), "parent": parent})
        records.append({"kind": "image", "id": key, "data": {"sha256": digest, "source": source,
                        "origin": origin, "lineage": [parent or key]}})
        return key

    for asset in spec.get("images", []):
        path = directory / asset["path"]
        source, origin = asset["source"], asset["origin"]
        raw = path.read_bytes()
        parent = add(path.name, raw, source, origin)
        results.append({"name": path.name, "id": parent})
        if not asset.get("views"):
            continue
        with Image.open(io.BytesIO(raw)) as original:
            sheet = ImageOps.exif_transpose(original)
            for view in asset["views"]:
                x1, y1, x2, y2 = view["box"]
                if not (0 <= x1 < x2 <= sheet.width and 0 <= y1 < y2 <= sheet.height):
                    raise ValueError(f"視角超出 {sheet.size}：{view['name']}")
                buf = io.BytesIO()
                sheet.crop((x1, y1, x2, y2)).save(buf, format="PNG")
                name = f"{path.stem}-{view['name']}.png"
                key = add(name, buf.getvalue(), source, origin, parent)
                results.append({"name": name, "id": key})
    return {"character": cid, "images": results}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("spec", type=Path)
    args = parser.parse_args()
    print(json.dumps(run(json.loads(args.spec.read_text(encoding="utf-8-sig")), args.spec.parent),
                     ensure_ascii=False, indent=2))
