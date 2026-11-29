"""Verify persisted data, hashes, comparisons and exports after restarting the services."""

import argparse
import hashlib
import io
import json
from pathlib import Path
import time
import zipfile
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:8190"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    base = json.loads(args.report.read_text(encoding="utf8"))
    char = base["character"]
    res = requests.get(URL + "/api/records", params={"character": char}, timeout=10)
    res.raise_for_status()
    rows = {r["id"]: r for r in res.json()}
    assert rows[char]["kind"] == "character"

    def call(op, **p):
        r = requests.post(URL + "/api/" + op, json={**p, "character": char}, timeout=40)
        r.raise_for_status()
        return r.json()["result"]

    verified = {
        "character": char,
        "images": [],
        "snapshots": [],
        "models": [],
        "training": [],
        "benchmark": [],
    }
    for r in rows.values():
        d = r["data"]
        if r["kind"] in ("image", "model", "snapshot"):
            result = requests.get(URL + "/files/" + r["id"], timeout=30)
            result.raise_for_status()
            assert hashlib.sha256(result.content).hexdigest() == d["sha256"], r["id"]
        if r["kind"] == "image":
            with Image.open(io.BytesIO(result.content)) as im:
                im.verify()
            verified["images"].append(r["id"])
            if d.get("parameters", {}).get("benchmark"):
                verified["benchmark"].append(r["id"])
        if r["kind"] == "snapshot":
            call("export", id=r["id"])
            archive = requests.get(
                URL + "/files/" + r["id"] + "?field=archive", timeout=30
            )
            archive.raise_for_status()
            with zipfile.ZipFile(io.BytesIO(archive.content)) as z:
                assert z.testzip() is None
                manifest = json.loads(z.read("manifest.json"))
                for entry in manifest["images"]:
                    assert (
                        hashlib.sha256(z.read(entry["file"])).hexdigest()
                        == entry["sha256"]
                    )
                    assert (
                        z.read(
                            str(Path(entry["file"]).with_suffix(".txt")).replace(
                                "\\", "/"
                            )
                        ).decode("utf8")
                        == entry["caption"]
                    )
            verified["snapshots"].append(
                {"id": r["id"], "count": d["count"], "sha256": d["sha256"]}
            )
        if r["kind"] == "model":
            registered = ROOT / "shared_models/loras" / d["registered"]
            with registered.open("rb") as fp:
                assert hashlib.file_digest(fp, "sha256").hexdigest() == d["sha256"]
            verified["models"].append(
                {"name": d["name"], "id": r["id"], "sha256": d["sha256"]}
            )
        if r["kind"] == "job" and d["task"] == "train":
            verified["training"].append(
                {
                    "id": r["id"],
                    "mode": d["mode"],
                    "status": r["status"],
                    **{
                        k: d.get(k)
                        for k in (
                            "peakVramMiB",
                            "peakRamMiB",
                            "elapsed",
                            "step",
                            "totalSteps",
                            "losses",
                            "seed",
                        )
                    },
                }
            )
    flow = json.loads(
        (ROOT / "workflows/reference.workflow.json").read_text(encoding="utf8")
    )
    f = call("workflow", name="QA Reference", version="1", json=flow)
    assert requests.get(URL + "/files/" + f, timeout=10).json() == flow
    verified["workflowRoundtrip"] = f
    ck = call(
        "checkpointModel", id=base["model"], file="character-step00000001.safetensors"
    )
    verified["registeredCheckpoint"] = ck
    assert len(verified["benchmark"]) >= 4
    verified["verifiedAt"] = time.time()
    target = args.report.parent / "verification.json"
    target.write_text(
        json.dumps(verified, indent=2, ensure_ascii=False), encoding="utf8"
    )
    print(target)
    print({k: len(v) for k, v in verified.items() if isinstance(v, list)})


if __name__ == "__main__":
    main()
