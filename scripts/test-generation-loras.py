"""A LoRA that the current model cannot load must not reach the queue.

Drives the built desktop UI against the real backend modules in a disposable workspace.
The carried artwork uses three LoRAs: one registered for Anima, one downloaded but made for another
base model, and one that is not installed. Carrying it in turns the two unusable ones off and says so;
turning one back on in the manual recipe is reported with a one-click fix; reproducing the artwork
queues with only the usable LoRA.
"""
import argparse
import json
import mimetypes
import os
from pathlib import Path
import shutil
import sys
import tempfile
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"
ORIGIN = "http://localhost:19496/"
SHOTS = os.environ.get("STUDIO_INTENTS_SCREENSHOTS")
ARTWORK = "fixture-reference.png"


def reference_artwork(path):
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo
    graph = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "fixture-model.safetensors"}},
        "8": {"class_type": "LoraLoader", "inputs": {"lora_name": "fixture-anima.safetensors", "strength_model": 1, "strength_clip": 1, "model": ["1", 0], "clip": ["1", 1]}},
        "9": {"class_type": "LoraLoader", "inputs": {"lora_name": "other-base.safetensors", "strength_model": 1, "strength_clip": 1, "model": ["8", 0], "clip": ["1", 1]}},
        "10": {"class_type": "LoraLoader", "inputs": {"lora_name": "not-downloaded.safetensors", "strength_model": 1, "strength_clip": 1, "model": ["9", 0], "clip": ["1", 1]}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": "fixture subject, plain background", "clip": ["1", 1]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"text": "low quality", "clip": ["1", 1]}},
        "4": {"class_type": "EmptyLatentImage", "inputs": {"width": 832, "height": 1216, "batch_size": 1}},
        "5": {"class_type": "KSampler", "inputs": {"seed": "7", "steps": 30, "cfg": 4.5, "sampler_name": "er_sde",
              "scheduler": "simple", "denoise": 1, "model": ["10", 0], "positive": ["2", 0],
              "negative": ["3", 0], "latent_image": ["4", 0]}},
        "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
        "7": {"class_type": "SaveImage", "inputs": {"images": ["6", 0], "filename_prefix": "fixture"}},
    }
    info = PngInfo()
    info.add_text("prompt", json.dumps(graph))
    image = Image.new("RGB", (192, 288), (70, 96, 150))
    image.paste((210, 150, 90), (48, 72, 144, 216))
    image.save(path, pnginfo=info)


def check(root, desktop):
    backend = root / "backend"
    backend.mkdir()
    for path in (ROOT / "backend").glob("*.py"):
        shutil.copyfile(path, backend / path.name)
    (root / "configs").mkdir()
    for path in (ROOT / "configs").glob("*.json"):
        shutil.copyfile(path, root / "configs" / path.name)
    (root / "shared_models/loras").mkdir(parents=True)
    (root / "external_artworks").mkdir()
    reference_artwork(root / "external_artworks" / ARTWORK)
    sys.path.insert(0, str(backend))
    import studio
    from desktop_api import dispatch

    studio.initialize()
    assert studio.WORK.parent == root
    dispatch(dict(op="meta", kind="assistants", id="all", patch={"items": [
        dict(id="codex", name="Codex", via="cli", target="codex", connected=True)]}), studio)
    studio.db.commit()
    # Two downloaded LoRAs: one registered for Anima, one catalogued for another base model. The third is not installed.
    loras = root / "shared_models/loras"
    (loras / "fixture-anima.safetensors").write_bytes(b"anima fixture")
    foreign = "Civitai/" + "0" * 64 + "/other-base.safetensors"
    (loras / foreign).parent.mkdir(parents=True)
    (loras / foreign).write_bytes(b"other base fixture")
    studio.save("lora", "", dict(registered="fixture-anima.safetensors", architecture="Anima", version="v1", category="Style",
                                  source="fixture", license="", sha256=studio.digest(loras / "fixture-anima.safetensors")))
    studio.db.execute("insert or replace into desktop_meta values('lora',?,?)", (foreign, json.dumps(dict(
        name="other-base", base="SD 1.5", organized=True, sourceVersion="v1", hash="0" * 64))))
    # The catalogue's base label can be edited or wrong. A LoRA the scheduler accepts must stay usable whatever the label says.
    studio.db.execute("insert or replace into desktop_meta values('lora',?,?)", ("fixture-anima.safetensors", json.dumps(dict(
        name="fixture-anima", base="Illustrious-XL", organized=True, sourceVersion="v1"))))
    studio.db.commit()
    jobs = lambda: studio.db.execute("select count(*) from records where kind='job'").fetchone()[0]
    queued, errors, asked = [], [], []
    plan_reply = dict(kind="plan", positive="fixture plan prompt", negative="", note="fixture plan")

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
                if data["op"] == "assistant":  # by default the plan keeps whatever mode and images the recipe already has
                    asked.append(data["context"])
                    return route.fulfill(json={"result": dict(plan_reply)})
                if data["op"] == "queueRound":
                    queued.append(data)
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
            return route.fulfill(status=400, body=str(exc))

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=EDGE, headless=True)
        ctx = browser.new_context(viewport={"width": 1366, "height": 860}, reduced_motion="reduce")
        ctx.set_default_timeout(9000)
        ctx.route("**/*", handle)
        ctx.route_web_socket("**/events", lambda ws: None)
        script_errors = []

        def page_at(path):
            page = ctx.new_page()
            page.on("pageerror", lambda err: script_errors.append(str(err)))
            page.goto(ORIGIN + path)
            return page

        def shot(page, name):
            if SHOTS:
                Path(SHOTS).mkdir(parents=True, exist_ok=True)
                page.wait_for_timeout(350)
                page.screenshot(path=str(Path(SHOTS) / f"{name}.png"))

        def no_overflow(page, selector):
            over = page.evaluate("s => [...document.querySelectorAll(s)].map(e => e.scrollWidth - e.clientWidth)", selector)
            assert over and max(over) <= 1, (selector, over)

        way = lambda page, name: page.locator(".rseg").get_by_role("button", name=name).click()
        mode = lambda page, label: page.locator(".gman__modes").get_by_role("radio", name=label)

        def carry_in():
            page = page_at("desktop/#/references")
            page.locator(".rtile").first.click()
            page.get_by_role("button", name="帶入圖片生成").click()
            page.wait_for_url("**/#/generate")
            return page

        def plan_card(page, request="fixture request"):
            page.locator(".gnew textarea").first.fill(page.locator(".gnew textarea").first.input_value() or request)
            page.get_by_role("button", name="開始對話").click()
            card = page.locator(".gprop").first
            expect(card).to_be_visible()
            return card.locator(".gprop__how")

        # ---- carrying the artwork in turns off what Anima cannot load, and says so ----
        chat = carry_in()
        expect(chat.locator(".gen__carried")).to_contain_text("已停用 2 個這個模型不能用的 LoRA")
        # the summary line counts the enabled LoRAs out of the carried ones, and nothing blocks
        line = chat.locator(".gsum")
        expect(line.locator(".gsum__loras")).to_have_text("LoRA1/3")
        expect(line.locator(".gsum__warn")).to_have_count(0)
        shot(chat, "1-carried")
        # the dialog repeats it next to what will be generated, and leads to the LoRA list
        line.click()
        dialog = chat.locator(".gtask")
        note = dialog.locator(".gdo__issue.is-note")
        expect(note).to_contain_text("已停用 2 個這個模型不能用的 LoRA")
        expect(dialog.locator(".gdo__carried")).to_contain_text("LoRA 1")
        expect(dialog.locator(".gdo__issue:not(.is-note)")).to_have_count(0)
        shot(chat, "1-carried-dialog")
        note.get_by_role("button", name="查看 LoRA").click()
        expect(dialog).to_have_count(0)
        expect(chat.locator(".gman__loras")).to_be_visible()
        rows = chat.locator(".gman__loras > li:not(.gman__lorahead)")
        expect(rows).to_have_count(3)
        row = lambda name: rows.filter(has_text=name)
        expect(row("fixture-anima").locator("input[type=checkbox]")).to_be_checked()
        expect(row("other-base").locator("input[type=checkbox]")).not_to_be_checked()
        expect(row("other-base").locator("input[type=checkbox]")).to_be_disabled()
        expect(row("not-downloaded").locator("input[type=checkbox]")).not_to_be_checked()
        expect(chat.locator("#gman-issues")).to_have_count(0)
        print("PASS carrying an artwork in turns off the LoRAs the model cannot load and reports how many")

        # ---- turning the missing one back on is reported before queueing, with a one-click fix ----
        row("not-downloaded").locator(".lform__check").click()
        issues = chat.locator("#gman-issues")
        expect(issues).to_contain_text("「not-downloaded」不在 Anima Base v1.0 已安裝的 LoRA 清單裡")
        shot(chat, "2-manual-missing")
        before = jobs()
        issues.get_by_role("button", name="停用不能用的 LoRA").click()
        expect(issues).to_have_count(0)
        expect(row("not-downloaded").locator("input[type=checkbox]")).not_to_be_checked()
        assert jobs() == before
        print("PASS a LoRA that is not installed is reported in the manual recipe and the fix turns it off")

        # ---- reproducing the artwork queues with only the usable LoRA ----
        same = carry_in()
        same.locator(".gsum").click()
        same.locator(".gtask").get_by_role("radio", name="重現原圖").click()
        same.locator(".gtask").get_by_role("button", name="照原配方生成").click()
        expect(same.locator(".gnew")).to_have_count(0, timeout=8000)
        same.wait_for_timeout(500)
        item = queued[-1]["items"][0]
        enabled = [lora["name"] for lora in item["loras"] if lora.get("enabled") is not False]
        assert enabled == ["fixture-anima.safetensors"], item["loras"]
        # the artwork recorded its seed as text; it must be queued as that number, not joined with the image index
        assert item["seed"] == 7, item["seed"]
        assert jobs() == before + 1
        print("PASS reproducing the artwork queues with only the LoRA registered for the model")

        assert not script_errors, script_errors
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--packaged", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        try:
            check(Path(tmp), ROOT / ("Windows版/web" if args.packaged else "desktop/ui/dist"))
        finally:
            # The workspace database lives in the temporary directory; Windows cannot remove it while open.
            studio = sys.modules.get("studio")
            if studio is not None and getattr(studio, "db", None) is not None:
                studio.db.close()
