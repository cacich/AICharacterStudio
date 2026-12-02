"""Downloads started from a reference artwork report progress through records, survive leaving the screen and end in a clear state.

Runs the real backend modules in a disposable workspace; nothing is fetched from the internet.
- Backend: progress rows appear and advance while a simulated source streams, success registers the weight as before,
  hash mismatch and HTTP errors end `failed` without a leftover `.partial`, cancel stops the stream, a second request for
  the same file is refused, a stale row is swept, an authorization prompt leaves no failed row, rows never carry a key,
  and a published Civitai file whose hash differs from the artwork is reported as `alternates` (also for an older install
  without the link, once the source lookup has seen it).
- Desktop UI (built `desktop/ui/dist`, Edge headless): installs run in a separate `studio.py desktop` process against a
  slow local HTTP source, exactly like the service does, while the page only reads synced records. The reference row
  shows progress, keeps showing it after leaving and after a reload, turns 已安裝 on its own when the download finishes;
  任務監控 lists the tasks, 取消 works, 清除已結束 removes finished rows; an installed published file shows 已安裝發布檔.

`--screenshots` saves zh-TW screenshots to workspace/validation/ui-review/downloads/.
"""
import argparse
from contextlib import contextmanager
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import numpy as np
from playwright.sync_api import expect, sync_playwright
from safetensors.numpy import save as save_tensors

ROOT = Path(__file__).resolve().parents[1]
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"
ORIGIN = "http://localhost:19497/"
SHOTS = ROOT / "workspace/validation/ui-review/downloads"
MiB = 1024 * 1024
KEY = "fixture-secret-key"
ARTS = {"downloads": "fixture-downloads.png", "published": "fixture-published.png", "release": "fixture-release.png"}
CIVITAI_HASH = "be17d8c87c"
RELEASE_HASH = "c0ffee1234"


def weights(size, fill):
    return save_tensors({"w": np.full(size, fill, dtype=np.uint8)})


def sha(data):
    return hashlib.sha256(data).hexdigest()


# Every download source in this test; the UI run serves the same bytes from a local HTTP server.
PAYLOADS = {
    "fixture-model": weights(5 * MiB, 1),
    "fixture-broken": weights(5 * MiB, 2),
    "fixture-cancel": weights(24 * MiB, 3),
    "fixture-slow": weights(24 * MiB, 4),
    "fixture-k2": weights(3 * MiB, 5),
    "fixture-civitai": weights(4 * MiB, 6),
    "fixture-release": weights(4 * MiB, 7),
}
# The catalog promises a different hash for the broken file, so verification fails after the stream.
CATALOG_SHA = {name: sha(data) for name, data in PAYLOADS.items()}
CATALOG_SHA["fixture-broken"] = sha(b"something else")


def comfy_artwork(path):
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo
    graph = {"9": {"class_type": "LoraLoader", "inputs": {"lora_name": "fixture-k2.safetensors", "strength_model": 1, "strength_clip": 1,
                                                          "model": ["1", 0], "clip": ["1", 1]}}}
    for index, name in enumerate(["fixture-slow", "fixture-cancel", "fixture-broken", "fixture-model"], start=1):
        graph[str(index)] = {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": name + ".safetensors"}}
    graph["20"] = {"class_type": "KSampler", "inputs": {"seed": 1, "steps": 20, "cfg": 5, "sampler_name": "euler", "scheduler": "simple",
                                                        "denoise": 1, "model": ["9", 0]}}
    info = PngInfo()
    info.add_text("prompt", json.dumps(graph))
    Image.new("RGB", (192, 256), (60, 90, 140)).save(path, pnginfo=info)


def a1111_artwork(path, model, digest, color):
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo
    info = PngInfo()
    info.add_text("parameters", f"fixture subject\nSteps: 20, Sampler: Euler, Model hash: {digest}, Model: {model}, Seed: 1")
    Image.new("RGB", (192, 256), color).save(path, pnginfo=info)


def prepare(root):
    backend = root / "backend"
    backend.mkdir()
    for path in (ROOT / "backend").glob("*.py"):
        shutil.copyfile(path, backend / path.name)
    (root / "configs").mkdir()
    for path in [*(ROOT / "configs").glob("*.json"), ROOT / "configs/paths.yaml"]:
        shutil.copyfile(path, root / "configs" / path.name)
    for folder in ("shared_models/loras/K2", "shared_models/checkpoints", "external_artworks"):
        (root / folder).mkdir(parents=True, exist_ok=True)
    comfy_artwork(root / "external_artworks" / ARTS["downloads"])
    a1111_artwork(root / "external_artworks" / ARTS["published"], "fixture-civitai", CIVITAI_HASH, (120, 80, 60))
    a1111_artwork(root / "external_artworks" / ARTS["release"], "fixture-release", RELEASE_HASH, (60, 120, 80))


def write_sources(root, base_url):
    """Catalog entries for the fixture models and the K2 LoRA, pointing at `base_url`."""
    models = json.loads((root / "configs/models.json").read_text("utf8"))
    models = [m for m in models if not m["path"].startswith("checkpoints/fixture-")]
    for name in ("fixture-model", "fixture-broken", "fixture-cancel", "fixture-slow"):
        models.append(dict(path=f"checkpoints/{name}.safetensors", sha256=CATALOG_SHA[name], url=f"{base_url}/{name}.safetensors",
                           architecture="Fixture"))
    (root / "configs/models.json").write_text(json.dumps(models, indent=2), "utf8")
    loras = json.loads((root / "configs/krea-loras.json").read_text("utf8"))
    loras = [m for m in loras if not m["path"].endswith("fixture-k2.safetensors")]
    loras.append(dict(path="loras/K2/fixture-k2.safetensors", strength=1, clipStrength=1, sha256=CATALOG_SHA["fixture-k2"],
                      url=f"{base_url}/fixture-k2.safetensors", architecture="Krea 2"))
    (root / "configs/krea-loras.json").write_text(json.dumps(loras, indent=2), "utf8")


class FakeResponse:
    def __init__(self, payload=b"", status=200, headers=None, on_chunk=None):
        self.payload, self.status_code, self.on_chunk = payload, status, on_chunk
        self.headers = {"Content-Length": str(len(payload)), "Content-Type": "application/octet-stream"} if headers is None else headers

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def raise_for_status(self):
        import requests
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code), response=self)

    def iter_content(self, size):
        for start in range(0, len(self.payload), size):
            if self.on_chunk:
                self.on_chunk(start)
            yield self.payload[start:start + size]


class Clock:
    def __init__(self):
        self.t = time.time()

    def __call__(self):
        return self.t


def civitai_version(name, version_id, model_id, payload):
    return {"id": version_id, "modelId": model_id, "name": "Release", "baseModel": "SDXL 1.0",
            "files": [{"name": name + ".safetensors", "type": "Model", "primary": True, "sizeKB": len(payload) / 1024,
                       "hashes": {"SHA256": sha(payload).upper()},
                       "downloadUrl": f"https://civitai.com/api/download/models/{version_id}"}]}


def civitai_api(versions):
    """Stand-in for civitai_lora._get: the version and model records of the fixture checkpoints."""
    def get(path, **kwargs):
        if path.startswith("/model-versions/"):
            return versions[int(path.rsplit("/", 1)[1])]
        if path.startswith("/models/"):
            return {"id": int(path.rsplit("/", 1)[1]), "name": "Fixture", "type": "Checkpoint"}
        raise AssertionError("unexpected Civitai call " + path)
    return get


def alternate_candidate(name, version_id, model_id, payload):
    return {"modelId": model_id, "modelName": "Fixture", "versionId": version_id, "versionName": "Release", "baseModel": "SDXL 1.0",
            "file": name + ".safetensors", "sizeKB": len(payload) / 1024, "matchedBy": "name", "installable": False,
            "page": f"https://civitai.com/models/{model_id}?modelVersionId={version_id}", "hashMismatch": True,
            "alternateSha256": sha(payload)}


def offline_get(routes):
    """requests.get for in-process calls: only the listed fixture URLs answer, nothing reaches the network."""
    def get(url, *args, **kwargs):
        if url in routes:
            return routes[url](kwargs)
        import requests
        raise requests.ConnectionError("offline test: " + url)
    return get


def check_backend(root, studio, dispatch):
    import download_tasks
    import civitai_lora

    peek = sqlite3.connect(str(studio.DB))
    try:
        backend_steps(root, studio, dispatch, peek)
    finally:
        peek.close()


def backend_steps(root, studio, dispatch, peek):
    import download_tasks
    import civitai_lora

    rows = lambda: [(r[0], r[1], json.loads(r[2])) for r in peek.execute(
        "select id,status,data from records where kind='download' order by created")]
    latest = lambda: rows()[-1]
    partials = lambda: sorted(p.name for p in (root / "shared_models").rglob("*.partial"))
    dispatch(dict(op="references"), studio)
    studio.db.commit()
    install = lambda name, **extra: dispatch(dict(op="installReferenceModel", art=ARTS["downloads"], name=name + ".safetensors", **extra), studio)
    clock = Clock()

    def streaming(name, snapshots=None, hook=None):
        def chunk(start):
            clock.t += 0.6
            if snapshots is not None and start:
                snapshots.append(latest())
            if hook:
                hook(start)
        return lambda kwargs: FakeResponse(PAYLOADS[name], on_chunk=chunk)

    with patch.object(download_tasks, "now", clock), patch("lora_aliases.civitai_names", return_value=[]):
        # ---- progress rows appear and advance; success registers the weight exactly as before ----
        seen = []
        with patch("requests.get", side_effect=offline_get({"http://fixture.invalid/fixture-model.safetensors": streaming("fixture-model", seen)})):
            result = install("fixture-model")
        target = root / "shared_models/checkpoints/fixture-model.safetensors"
        assert Path(result["path"]) == target and target.read_bytes() == PAYLOADS["fixture-model"], result
        running = [data for _, status, data in seen if status == "running"]
        received = [data["received"] for data in running]
        assert len(set(received)) >= 2 and received == sorted(received) and received[-1] < len(PAYLOADS["fixture-model"]), received
        assert all(data["total"] == len(PAYLOADS["fixture-model"]) for data in running)
        assert all(data["speed"] for data in running[1:]), running
        key, status, data = latest()
        assert status == "done" and data["received"] == data["total"] == len(PAYLOADS["fixture-model"]), (status, data)
        assert (data["resource"], data["art"], data["name"], data["file"], data["target"]) == (
            "model", ARTS["downloads"], "fixture-model.safetensors", "fixture-model.safetensors", "checkpoints/fixture-model.safetensors"), data
        assert data["source"] == "http://fixture.invalid/fixture-model.safetensors".replace("/resolve/", "/blob/"), data["source"]
        assert not partials()
        availability = next(a for a in dispatch(dict(op="references"), studio) if a["id"] == ARTS["downloads"])["availability"]
        assert availability["model"]["fixture-model.safetensors"]["paths"], availability["model"]
        # The K2 LoRA path registers in downloaded_k2 as before.
        with patch("requests.get", side_effect=offline_get({"http://fixture.invalid/fixture-k2.safetensors": streaming("fixture-k2")})):
            lora = dispatch(dict(op="installReferenceLora", art=ARTS["downloads"], name="fixture-k2.safetensors"), studio)
        profile = json.loads(studio.db.execute("select profile from downloaded_k2 where name='K2/fixture-k2.safetensors'").fetchone()[0])
        assert profile["sha256"] == CATALOG_SHA["fixture-k2"] and profile["path"] == "loras/K2/fixture-k2.safetensors", profile
        assert Path(lora["path"]).read_bytes() == PAYLOADS["fixture-k2"]
        _, status, data = latest()
        assert status == "done" and data["resource"] == "lora" and data["target"] == "loras/K2/fixture-k2.safetensors", data
        print("PASS progress rows advance while streaming; success ends done and registers the weight as before")

        # ---- a hash mismatch and an HTTP error end failed with the user-facing message, without a .partial ----
        with patch("requests.get", side_effect=offline_get({"http://fixture.invalid/fixture-broken.safetensors": streaming("fixture-broken")})):
            try:
                install("fixture-broken")
            except ValueError as exc:
                message = str(exc)
            else:
                raise AssertionError("a file with the wrong hash was accepted")
        _, status, data = latest()
        assert message == "檔案驗證失敗，請重試" and (status, data["error"]) == ("failed", message), (status, data)
        assert not partials() and not (root / "shared_models/checkpoints/fixture-broken.safetensors").exists()
        with patch("requests.get", side_effect=offline_get({"http://fixture.invalid/fixture-broken.safetensors": lambda kw: FakeResponse(status=503, headers={})})):
            try:
                install("fixture-broken")
            except ValueError as exc:
                message = str(exc)
            else:
                raise AssertionError("an HTTP error was not reported")
        _, status, data = latest()
        assert message.startswith("無法從來源下載（503）") and (status, data["error"]) == ("failed", message), (status, data)
        assert not partials()
        print("PASS hash mismatch and HTTP errors end failed with the same message and leave no .partial")

        # ---- cancel stops the stream, removes the .partial and ends cancelled ----
        state = {}

        def cancel_midway(start):
            if start == 2 * MiB:
                key, status, data = latest()
                state["partial"] = root / "shared_models" / data["partial"]
                assert state["partial"].is_file(), data
                assert dispatch(dict(op="cancelDownload", id=key), studio) == "cancelling"
            if start >= 6 * MiB:
                raise AssertionError("the stream continued after cancelling")

        with patch("requests.get", side_effect=offline_get({"http://fixture.invalid/fixture-cancel.safetensors": streaming("fixture-cancel", hook=cancel_midway)})):
            assert install("fixture-cancel") == {"cancelled": True}
        _, status, data = latest()
        assert status == "cancelled" and "error" not in data, (status, data)
        assert not state["partial"].exists() and not partials()
        assert not (root / "shared_models/checkpoints/fixture-cancel.safetensors").exists()
        print("PASS cancel stops the stream, deletes the .partial and ends cancelled")

        # ---- a second request for the same file is refused while one is running ----
        busy = download_tasks.start(studio, resource="model", art=ARTS["downloads"], name="fixture-cancel.safetensors",
                                    file="fixture-cancel.safetensors", target="checkpoints/fixture-cancel.safetensors", source="", total=None)
        with patch("requests.get") as fetch:
            try:
                install("fixture-cancel")
            except ValueError as exc:
                assert str(exc) == download_tasks.BUSY, exc
            else:
                raise AssertionError("a parallel download of the same file started")
            fetch.assert_not_called()
        # ---- rows left behind by a process that died are swept to failed with their .partial removed ----
        other = download_tasks.start(studio, resource="model", art="x", name="y", file="y.safetensors", target="checkpoints/y.safetensors",
                                     source="", total=None)
        busy.close()
        other.close()
        orphan = root / "shared_models/checkpoints/tmpfixture1.partial"
        orphan.write_bytes(b"partial")
        outside = root / "workspace/tmpkeep.partial"
        outside.write_bytes(b"not ours")
        stale = clock() - 120
        # the second row points outside shared_models: its file must survive the sweep
        for task, partial in ((busy, "checkpoints/tmpfixture1.partial"), (other, "../workspace/tmpkeep.partial")):
            with studio.db:
                studio.db.execute("update records set data=? where id=?", (json.dumps(dict(task.data, updated=stale, partial=partial)), task.key))
        assert dispatch(dict(op="downloadsSweep"), studio) == 2
        swept = {key: (status, data) for key, status, data in rows()}
        assert swept[busy.key][0] == "failed" and swept[busy.key][1]["error"] == download_tasks.INTERRUPTED, swept[busy.key]
        assert not orphan.exists() and outside.exists(), "sweep must only delete download temp files inside shared_models"
        with studio.db:
            studio.db.execute("delete from records where id=?", (other.key,))
        print("PASS a second request is refused while running; a stale row is swept to failed and its .partial deleted")

        # ---- an authorization prompt is not a failed download ----
        version = civitai_version("fixture-civitai", 301, 30, PAYLOADS["fixture-civitai"])
        before = len(rows())
        with (patch.object(civitai_lora, "_get", side_effect=civitai_api({301: version})),
              patch("requests.get", side_effect=offline_get({"https://civitai.com/api/download/models/301": lambda kw: FakeResponse(status=401, headers={})}))):
            payload = dict(op="installReferenceModel", art=ARTS["published"], name="fixture-civitai", civitaiVersion=301,
                           alternateSha256=sha(PAYLOADS["fixture-civitai"]), apiKey=KEY)
            assert dispatch(payload, studio) == {"authRequired": True}
        assert len(rows()) == before, rows()[before:]
        print("PASS the Civitai authorization prompt leaves no download row")

        # ---- a published file with a different hash is reported as an alternate, never as an exact match ----
        def civitai_stream(kw):
            assert kw["headers"]["Authorization"] == "Bearer " + KEY
            return FakeResponse(PAYLOADS["fixture-civitai"], on_chunk=lambda start: setattr(clock, "t", clock.t + 0.6))

        with (patch.object(civitai_lora, "_get", side_effect=civitai_api({301: version})),
              patch("requests.get", side_effect=offline_get({"https://civitai.com/api/download/models/301": civitai_stream}))):
            result = dispatch(payload, studio)
        key = "Civitai/" + sha(PAYLOADS["fixture-civitai"]) + "/fixture-civitai.safetensors"
        record = json.loads(studio.db.execute("select data from desktop_meta where kind='civitaiCheckpoint' and id=?", (key,)).fetchone()[0])
        assert record["alternateFor"] == ["fixture-civitai"] and record["aliases"] == [], record
        _, status, data = latest()
        assert status == "done" and data["source"] == "https://civitai.com/models/30?modelVersionId=301", data

        def published():
            return next(a for a in dispatch(dict(op="references"), studio) if a["id"] == ARTS["published"])["availability"]["model"]["fixture-civitai"]

        state = published()
        assert state["paths"] == [] and state["alternates"] == [result["path"]], state
        # An install from before the link existed: the source lookup recognises it and records the link.
        with studio.db:
            studio.db.execute("update desktop_meta set data=json_remove(data,'$.alternateFor') where kind='civitaiCheckpoint' and id=?", (key,))
        assert published()["alternates"] == []
        candidate = alternate_candidate("fixture-civitai", 301, 30, PAYLOADS["fixture-civitai"])
        with patch.object(civitai_lora, "_find", return_value=[dict(candidate)]):
            found = dispatch(dict(op="findCivitaiModel", art=ARTS["published"], name="fixture-civitai", apiKey=KEY), studio)
        assert found[0]["installedPath"] == result["path"], found
        assert not studio.db.in_transaction
        state = published()
        assert state["paths"] == [] and state["alternates"] == [result["path"]], state
        # Installing again while the file exists only verifies it: the link is recorded and no download row appears.
        with studio.db:
            studio.db.execute("update desktop_meta set data=json_remove(data,'$.alternateFor') where kind='civitaiCheckpoint' and id=?", (key,))
        before = len(rows())
        with (patch.object(civitai_lora, "_get", side_effect=civitai_api({301: version})), patch("requests.get") as fetch):
            dispatch(payload, studio)
            fetch.assert_not_called()
        assert len(rows()) == before and published()["alternates"] == [result["path"]]
        print("PASS a published file with a different hash is reported as an alternate; older installs are linked by the lookup")

        # ---- no row carries a key, a token or a download URL ----
        everything = json.dumps(rows(), ensure_ascii=False)
        for secret in (KEY, "Bearer", "token", "api/download", "fixture.invalid/fixture-k2"):
            assert secret not in everything, secret
        finished = len(rows())
        assert dispatch(dict(op="clearDownloads"), studio) == finished
        assert not rows()
        print("PASS download rows never store a key, a token or a download URL; clearDownloads removes finished rows")


class Source(BaseHTTPRequestHandler):
    """A slow local download source. `held` files stop halfway until `release` is set."""
    files = {}
    held = set()
    release = threading.Event()

    def do_GET(self):
        name = self.path.strip("/").removesuffix(".safetensors")
        payload = Source.files.get(name)
        if payload is None:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Content-Type", "application/octet-stream")
        self.end_headers()
        rate = 3 * MiB if name != "fixture-broken" else 40 * MiB
        piece = 256 * 1024
        sent = 0
        while sent < len(payload):
            if name in Source.held and sent >= len(payload) // 2:
                Source.release.wait(120)
            chunk = payload[sent:sent + piece]
            try:
                self.wfile.write(chunk)
            except OSError:
                return
            sent += len(chunk)
            time.sleep(len(chunk) / rate)

    def log_message(self, *args):
        pass


def check_ui(root, studio, dispatch, desktop, shots):
    import civitai_lora
    server = ThreadingHTTPServer(("127.0.0.1", 0), Source)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    Source.files = PAYLOADS
    Source.held = {"fixture-slow"}
    base = f"http://127.0.0.1:{server.server_address[1]}"
    write_sources(root, base)
    env = dict(os.environ, PYTHONIOENCODING="utf-8", HTTP_PROXY="http://127.0.0.1:9", HTTPS_PROXY="http://127.0.0.1:9",
               NO_PROXY="127.0.0.1,localhost", CIVITAI_API_TOKEN="")
    pending, results, errors = [], [], []
    release_version = civitai_version("fixture-release", 401, 40, PAYLOADS["fixture-release"])
    candidate = alternate_candidate("fixture-release", 401, 40, PAYLOADS["fixture-release"])

    def run_detached(route, data):
        # Like the Go service: the install runs in its own process and keeps going when the page leaves.
        log = open(root / f"install-{len(results) + len(pending)}.log", "wb")
        process = subprocess.Popen([sys.executable, str(root / "backend/studio.py"), "desktop"], cwd=root, env=env,
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log)
        process.stdin.write(json.dumps(data).encode())
        process.stdin.close()
        pending.append((route, process, data, log))

    def pump():
        for item in list(pending):
            route, process, data, log = item
            if process.poll() is None:
                continue
            pending.remove(item)
            log.close()
            reply = json.loads(process.stdout.read().decode("utf8") or "{}")
            results.append((data["name"], reply))
            try:
                if "error" in reply:
                    route.fulfill(status=400, body=reply["error"] + "\n")
                else:
                    route.fulfill(json=reply)
            except Exception:
                pass  # the page that asked was reloaded; the result is only in the records now

    def handle(route):
        url = urlsplit(route.request.url)
        path = url.path
        try:
            if path.startswith("/api/artworks/"):
                file = root / "external_artworks" / parse_qs(url.query).get("name", [""])[0]
                if not file.is_file() or file.parent != root / "external_artworks":
                    return route.fulfill(status=404)
                if path.endswith("/metadata"):
                    from PIL import Image
                    from artwork_metadata import inspect
                    with Image.open(file) as im:
                        return route.fulfill(json=inspect(im))
                return route.fulfill(path=file, content_type="image/png")
            if path == "/api/records":
                params = parse_qs(url.query)
                records = [studio.get(r[0]) for r in studio.db.execute("select id from records order by created desc")]
                if params.get("sync") == ["1"]:
                    cursor = studio.db.execute("select coalesce(max(seq),0) from record_changes").fetchone()[0]
                    since, deleted = params.get("since", [None])[0], []
                    if since:
                        changed = {r[0] for r in studio.db.execute("select id from record_changes where seq>?", (int(since),))}
                        records = [r for r in records if r["id"] in changed]
                        deleted = sorted(changed.difference(r["id"] for r in records))
                    return route.fulfill(json=dict(cursor=str(cursor), reset=since is None, records=records, deleted=deleted))
                if params.get("scope") == ["activeJobs"]:
                    records = [r for r in records if r["kind"] == "job" and r["status"] in ("queued", "running")]
                if params.get("kind"):
                    records = [r for r in records if r["kind"] in params["kind"]]
                return route.fulfill(json=records)
            if path == "/api/desktop":
                data = route.request.post_data_json
                if data["op"] in ("installReferenceModel", "installReferenceLora") and not data.get("civitaiVersion"):
                    return run_detached(route, data)
                result = dispatch(data, studio)
                studio.db.commit()
                return route.fulfill(json={"result": result})
            if path.startswith("/files/"):
                return route.fulfill(status=204)
            if not path.startswith("/desktop/"):
                return route.fulfill(status=404)
            file = desktop / (path.removeprefix("/desktop/") or "index.html")
            if file.is_file():
                return route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
            return route.fulfill(status=404)
        except Exception as exc:
            studio.db.rollback()
            errors.append((path, str(exc)))
            return route.fulfill(status=400, body=str(exc) + "\n")

    sockets = []

    def beat():
        """The service's two-second heartbeat: catalog revisions over /events."""
        versions = dict(studio.db.execute("select domain,version from catalog_revision").fetchall())
        for ws in list(sockets):
            try:
                ws.send(json.dumps({"active": 0, "time": int(time.time()), "versions": versions}))
            except Exception:
                sockets.remove(ws)

    def until(page, condition, timeout=40, what="condition"):
        end = time.time() + timeout
        while time.time() < end:
            pump()
            beat()
            page.wait_for_timeout(400)
            if condition():
                return
        rows = studio.db.execute("select status,data from records where kind='download'").fetchall()
        logs = {log.name: Path(log.name).read_text("utf8", "replace")[-800:] for *_, log in pending}
        page.screenshot(path=str(root.parent / "reference-downloads-timeout.png"))
        raise AssertionError(f"timed out waiting for {what}; rows={rows}; pending={[(d['name'], p.poll()) for _, p, d, _ in pending]}; logs={logs}")

    def task_rows():
        return {json.loads(r[1])["name"]: r[0] for r in studio.db.execute("select status,data from records where kind='download'")}

    try:
        with (patch.object(civitai_lora, "_find", side_effect=lambda *a: [dict(candidate)]),
              patch.object(civitai_lora, "_get", side_effect=civitai_api({401: release_version})),
              patch("requests.get", side_effect=offline_get({"https://civitai.com/api/download/models/401":
                                                             lambda kw: FakeResponse(PAYLOADS["fixture-release"])})),
              sync_playwright() as pw):
            browser = pw.chromium.launch(executable_path=EDGE, headless=True)
            ctx = browser.new_context(viewport={"width": 1287, "height": 880}, reduced_motion="reduce")
            ctx.set_default_timeout(9000)
            ctx.route("**/*", handle)
            ctx.route_web_socket("**/events", lambda ws: sockets.append(ws))
            script_errors = []
            page = ctx.new_page()
            page.on("pageerror", lambda err: script_errors.append(str(err)))

            def shot(name):
                if shots:
                    SHOTS.mkdir(parents=True, exist_ok=True)
                    page.wait_for_timeout(400)
                    page.screenshot(path=str(SHOTS / f"{name}.png"))

            def open_art(art):
                page.get_by_role("button", name=ARTS[art], exact=True).click()
                expect(page.locator(".rd")).to_be_visible()

            row = lambda name: page.locator(".rd__models .ref-resource").filter(has_text=name + ".safetensors")
            toggle = lambda name: row(name).locator(".ref-resource__toggle")

            def start_download(name):
                toggle(name).click()
                row(name).locator(".ref-resource__details").get_by_role("button", name="下載", exact=True).click()

            page.goto(ORIGIN + "desktop/#/references")
            open_art("downloads")
            expect(toggle("fixture-model")).to_contain_text("已安裝")
            expect(toggle("fixture-slow")).to_contain_text("未安裝")

            # ---- the row shows real progress while the separate process streams ----
            start_download("fixture-slow")
            progress = row("fixture-slow").locator(".dlprog")
            shown = lambda: int(progress.locator(".dlprog__nums b").inner_text().rstrip("%") or 0) if progress.count() else -1
            until(page, lambda: shown() >= 15, what="the download to advance")
            numbers = progress.locator(".dlprog__nums").inner_text()
            assert "/ 24.0 MiB" in numbers and "MiB/s" in numbers and "剩" in numbers, numbers
            assert progress.get_by_role("button", name="取消").is_visible()
            assert not row("fixture-slow").get_by_text("下載中…").count()
            shot("1-reference-downloading")
            print("PASS the reference row shows percent, received / total, speed and time left while downloading:", " ".join(numbers.split()))
            # The source pauses halfway; the row settles just under 50% so the next steps compare the same number.
            until(page, lambda: shown() >= 49, what="the paused half")
            percent = progress.locator(".dlprog__nums b").inner_text()

            # ---- leaving through the top-bar shortcut and coming back shows the same progress ----
            chip = page.locator(".sub__jobs")
            expect(chip).to_contain_text("下載 1")
            chip.click()
            page.wait_for_url("**/#/jobs")
            expect(page.locator(".dlbar .dlitem").filter(has_text="fixture-slow")).to_contain_text(percent)
            page.locator(".sub__back").click()
            page.wait_for_url("**/#/references")
            open_art("downloads")
            expect(row("fixture-slow").locator(".dlprog__nums b")).to_have_text(percent)
            # ---- and so does a full reload, even though nobody waits for the request any more ----
            page.reload()
            open_art("downloads")
            until(page, lambda: row("fixture-slow").locator(".dlprog").count() > 0, what="progress after reload")
            expect(row("fixture-slow").locator(".dlprog__nums b")).to_have_text(percent)
            print("PASS the same progress is shown after leaving and coming back, and after a full reload")

            # ---- finishing turns the row 已安裝 without a manual refresh ----
            Source.release.set()
            until(page, lambda: "已安裝" in toggle("fixture-slow").inner_text(), timeout=60, what="已安裝 after the download")
            expect(row("fixture-slow").locator(".dlprog")).to_have_count(0)
            assert (root / "shared_models/checkpoints/fixture-slow.safetensors").read_bytes() == PAYLOADS["fixture-slow"]
            assert task_rows()["fixture-slow.safetensors"] == "done"
            print("PASS the row turns 已安裝 on its own when the download finishes")

            # ---- a failed download shows its reason on the row and keeps the download button ----
            start_download("fixture-broken")
            until(page, lambda: row("fixture-broken").locator(".ref-resource__problem").count() > 0, what="the failure")
            expect(row("fixture-broken").locator(".ref-resource__problem")).to_contain_text("下載失敗：檔案驗證失敗，請重試")
            until(page, lambda: not pending, what="the failed request to return")
            page.wait_for_timeout(300)
            expect(row("fixture-broken").locator(".ref-resource__error")).to_have_count(0)
            expect(row("fixture-broken").get_by_role("button", name="下載", exact=True)).to_be_enabled()
            expect(toggle("fixture-broken")).to_contain_text("未安裝")
            shot("2-reference-failed")
            print("PASS a failed download shows the reason once and the download button stays available")

            # ---- 任務監控 lists the tasks; 取消 stops a running one ----
            start_download("fixture-cancel")
            until(page, lambda: row("fixture-cancel").locator(".dlprog").count() > 0, what="the cancel fixture to start")
            page.locator(".sub__jobs").click()
            page.wait_for_url("**/#/jobs")
            items = page.locator(".dlbar .dlitem")
            expect(items).to_have_count(3)
            expect(items.filter(has_text="fixture-slow")).to_contain_text("已完成")
            expect(items.filter(has_text="fixture-broken")).to_contain_text("檔案驗證失敗，請重試")
            running = items.filter(has_text="fixture-cancel").locator(".dlprog__nums b")
            until(page, lambda: running.count() and int(running.inner_text().rstrip("%") or 0) >= 10, what="running numbers")
            shot("3-jobs-downloads")
            items.filter(has_text="fixture-cancel").get_by_role("button", name="取消").click()
            until(page, lambda: "已取消" in items.filter(has_text="fixture-cancel").inner_text(), what="已取消")
            until(page, lambda: not pending, what="the cancelled request to return")
            assert ("fixture-cancel.safetensors", {"result": {"cancelled": True}}) in results, results
            assert not list((root / "shared_models").rglob("*.partial"))
            assert not (root / "shared_models/checkpoints/fixture-cancel.safetensors").exists()
            print("PASS 任務監控 lists running, finished and failed downloads; 取消 stops the stream and removes the .partial")

            # ---- 清除已結束 removes the finished rows and hides the empty section ----
            page.get_by_role("button", name="清除已結束").click()
            until(page, lambda: page.locator(".dlbar").count() == 0, what="the section to disappear")
            assert not task_rows()
            print("PASS 清除已結束 removes finished rows and the section hides when empty")

            # ---- a published file with a different hash shows its own status, also after a reload ----
            page.goto(ORIGIN + "desktop/#/references")
            open_art("release")
            release = lambda: page.locator(".rd__models .ref-resource").filter(has_text="fixture-release")
            expect(release().locator(".ref-resource__toggle")).to_contain_text("未安裝")
            release().locator(".ref-resource__toggle").click()
            release().get_by_role("button", name="下載此發布檔").click()
            until(page, lambda: "已安裝發布檔" in release().locator(".ref-resource__toggle").inner_text(), what="已安裝發布檔")
            expect(release().locator(".ref-resource__status.is-alternate")).to_have_attribute("title", "已下載的是 Civitai 上的發布版本，它的雜湊和參考圖記錄的模型雜湊不同。生成結果可能和原圖有差異。")
            shot("4-reference-alternate")
            page.reload()
            open_art("release")
            expect(release().locator(".ref-resource__toggle")).to_contain_text("已安裝發布檔")
            release().locator(".ref-resource__toggle").click()
            expect(release().locator(".ref-resource__details")).to_contain_text("發布檔：")
            expect(release().get_by_text("此發布檔已安裝")).to_be_visible()
            expect(release().get_by_role("button", name="下載此發布檔")).to_have_count(0)
            print("PASS an installed published file shows 已安裝發布檔 after the download and after a reload")

            # ---- the jobs link opens the reference it came from ----
            page.goto(ORIGIN + "desktop/#/references")
            open_art("downloads")
            start_download("fixture-broken")
            until(page, lambda: row("fixture-broken").locator(".ref-resource__problem").count() > 0, what="another failure")
            page.goto(ORIGIN + "desktop/#/jobs")
            page.locator(".dlbar .dlitem").filter(has_text="fixture-broken").get_by_role("button", name="開啟參考圖").click()
            page.wait_for_url("**/#/references")
            expect(page.locator(".rd")).to_have_attribute("aria-label", ARTS["downloads"])
            print("PASS 開啟參考圖 opens the artwork the download came from")

            until(page, lambda: not pending, what="all installs to return")
            assert not script_errors, script_errors
            assert not errors, errors
            browser.close()
    finally:
        Source.release.set()
        for route, process, data, log in pending:
            process.kill()
            process.wait()
            log.close()
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--packaged", action="store_true")
    parser.add_argument("--screenshots", action="store_true")
    parser.add_argument("--backend-only", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp).resolve()
        try:
            prepare(root)
            write_sources(root, "http://fixture.invalid")
            sys.path.insert(0, str(root / "backend"))
            import civitai_credentials
            with (patch.object(civitai_credentials, "credential_path", return_value=root / "civitai.bin"),
                  patch.dict(os.environ, {"CIVITAI_API_TOKEN": ""})):
                import studio
                from desktop_api import dispatch
                studio.initialize()
                assert studio.WORK.parent == root
                check_backend(root, studio, dispatch)
                if not args.backend_only:
                    check_ui(root, studio, dispatch, ROOT / ("Windows版/web" if args.packaged else "desktop/ui/dist"), args.screenshots)
        finally:
            studio = sys.modules.get("studio")
            if studio is not None and getattr(studio, "db", None) is not None:
                studio.db.close()
