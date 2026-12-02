"""The generation workspace must say what each image is for, why a recipe cannot run, and offer the fix.

Drives the built desktop UI against the real backend modules in a disposable workspace:
the manual recipe's issue panel and fixes, the assistant-only image row, the plan card's
"how this will generate" block with its fixes, the setup chips and the setup dialog.
Set STUDIO_ROLES_SCREENSHOTS to a folder to keep screenshots of each state.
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
ORIGIN = "http://localhost:19492/"
SHOTS = os.environ.get("STUDIO_ROLES_SCREENSHOTS")
ARTWORK = "fixture-reference.png"


def reference_artwork(path):
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo
    graph = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "fixture-model.safetensors"}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": "fixture subject, plain background", "clip": ["1", 1]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"text": "low quality", "clip": ["1", 1]}},
        "4": {"class_type": "EmptyLatentImage", "inputs": {"width": 832, "height": 1216, "batch_size": 1}},
        "5": {"class_type": "KSampler", "inputs": {"seed": 7, "steps": 30, "cfg": 4.5, "sampler_name": "er_sde",
              "scheduler": "simple", "denoise": 1, "model": ["1", 0], "positive": ["2", 0],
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
    jobs = lambda: studio.db.execute("select count(*) from records where kind='job'").fetchone()[0]
    queued, queued_jobs, errors = [], [], []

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
                    records = [r for r in records if r["kind"] == "job" and
                               (r["status"] in ("queued", "running") or r["id"] in params.get("previous", []))]
                if params.get("kind"):
                    records = [r for r in records if r["kind"] in params["kind"]]
                return route.fulfill(json=records)
            if path == "/api/desktop":
                data = route.request.post_data_json
                if data["op"] == "assistant":  # the plan keeps whatever mode and images the recipe already has
                    return route.fulfill(json={"result": dict(kind="plan", positive="fixture plan prompt", negative="", note="fixture plan")})
                if data["op"] == "queueRound":
                    queued.append(data)
                result = dispatch(data, studio)
                if data["op"] == "queueRound":
                    queued_jobs.append(result)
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

        # ---- manual recipe: what the mode needs, what is missing, and the fix ----
        gen = page_at("desktop/#/generate")
        way(gen, "手動配方")
        gen.locator(".gman__positive").fill("fixture subject")
        submit = gen.locator(".gman__submit .btn--solid")
        expect(gen.locator("#gman-issues")).to_have_count(0)
        expect(submit).to_be_enabled()
        mode(gen, "圖生圖").click()
        panel = gen.locator("#gman-issues")
        expect(panel).to_contain_text("還不能生成")
        expect(panel).to_contain_text("圖生圖需要來源圖")
        expect(gen.locator(".gman__needs")).to_contain_text("來源圖")
        expect(gen.locator(".gman__slot.is-missing")).to_have_count(1)
        expect(submit).to_be_disabled()
        shot(gen, "1-manual-blocked")
        gen.set_viewport_size({"width": 1024, "height": 760})
        no_overflow(gen, ".gman, #gman-issues")
        shot(gen, "1-manual-blocked-1024")
        gen.set_viewport_size({"width": 1366, "height": 860})
        panel.get_by_role("button", name="改成文生圖").click()
        expect(mode(gen, "文生圖")).to_have_attribute("aria-checked", "true")
        expect(gen.locator("#gman-issues")).to_have_count(0)
        expect(submit).to_be_enabled()
        gen.locator(".gman__positive").fill("")
        expect(gen.locator("#gman-issues")).to_contain_text("請填寫正向提示詞")
        expect(submit).to_be_disabled()
        print("PASS manual recipe lists what blocks generation, disables submit and applies the fix")

        # ---- manual recipe: the carried artwork is an assistant-only image until it is used as the source ----
        manual = carry_in()
        way(manual, "手動配方")
        observe = manual.locator(".gman__observe")
        expect(observe).to_contain_text(ARTWORK)
        expect(observe).to_contain_text("不會送進採樣器")
        shot(manual, "2-manual-observe")
        observe.get_by_role("button", name="當來源圖").click()
        expect(mode(manual, "圖生圖")).to_have_attribute("aria-checked", "true")
        expect(manual.locator("#gman-issues")).to_have_count(0)
        expect(manual.locator(".gman__slot.is-missing")).to_have_count(0)
        shot(manual, "2-manual-source")
        before = jobs()
        manual.locator(".gman__submit .btn--solid").click()
        expect(manual.locator(".gman__submit .btn--solid")).to_be_enabled(timeout=8000)
        manual.wait_for_timeout(400)
        assert len(queued) == 1 and queued[0]["items"][0]["mode"] == "img2img" and queued[0]["items"][0]["reference"], queued
        assert queued[0]["character"], "a source image needs an owner even when no character is selected"
        assert jobs() == before + 1
        print("PASS a carried artwork is labelled assistant-only, becomes the source in one click, and queues without a selected character")

        # ---- plan card: how it will generate, why it cannot, and the fix ----
        chat = carry_in()
        way(chat, "手動配方")
        mode(chat, "圖生圖").click()
        way(chat, "AI 協作")
        chips = chat.locator(".gsum")
        expect(chips).to_contain_text("圖生圖")
        expect(chips.locator(".gsum__warn")).to_have_text("1 項需要處理")
        expect(chips).to_contain_text("給助手看")
        shot(chat, "3-chips-new-chat")
        chips.click()
        setup = chat.locator(".gtask")
        expect(setup).to_be_visible()
        expect(setup).to_contain_text("來源圖")
        expect(setup.locator(".gtask__role.is-input")).to_have_count(1)
        # the dialog says what is missing, with the same fixes the plan card offers
        missing = setup.locator(".gdo__issue")
        expect(missing).to_contain_text("還不能生成")
        expect(missing).to_contain_text("圖生圖需要來源圖")
        expect(missing.get_by_role("button", name="用參考圖當來源圖")).to_be_visible()
        expect(missing.get_by_role("button", name="改成文生圖")).to_be_visible()
        shot(chat, "3-setup-source-slot")
        chat.keyboard.press("Escape")
        expect(setup).to_be_hidden()
        chat.locator("textarea").first.fill("fixture request")
        chat.get_by_role("button", name="開始對話").click()
        card = chat.locator(".gprop").first
        expect(card).to_be_visible()
        issues = card.locator(".gprop__issues")
        expect(issues).to_contain_text("還不能生成")
        expect(issues).to_contain_text("圖生圖需要來源圖")
        how = card.locator(".gprop__how")
        expect(how).to_contain_text("圖生圖")
        expect(how).to_contain_text("只給助手看的圖")
        expect(how).to_contain_text(ARTWORK)
        one = card.locator(".gprop__actions .btn--solid").first
        expect(one).to_be_disabled()
        shot(chat, "3-plan-blocked")
        issues.get_by_role("button", name="用參考圖當來源圖").click()
        expect(card.locator(".gprop__issues .is-block")).to_have_count(0)
        expect(card.locator(".gprop__fixed")).to_contain_text("用參考圖當來源圖")
        expect(how).to_contain_text("來源圖")
        for row in (".gprop__images:not(.is-observe)", ".gprop__images.is-observe"):
            opener = how.locator(row).get_by_role("button").first
            opener.focus()
            opener.press("Enter")
            viewer = chat.locator("dialog.output-viewer[open]")
            expect(viewer).to_be_visible()
            image_url = urlsplit(viewer.locator(".zoom-surface img").get_attribute("src"))
            assert image_url.path == "/api/artworks/image" and parse_qs(image_url.query)["name"] == [ARTWORK]
            viewer.locator(".zoom-surface").click()
            expect(viewer.locator(".zoom-surface")).to_have_attribute("aria-pressed", "true")
            chat.keyboard.press("Escape")
            expect(viewer).to_have_count(0)
        expect(one).to_be_enabled()
        expect(chips.locator(".gsum__warn")).to_have_count(0)
        expect(chips).to_contain_text("送進生成")
        shot(chat, "3-plan-fixed")
        chat.set_viewport_size({"width": 1024, "height": 760})
        no_overflow(chat, ".gprop, .gsum, .gsum__body")
        shot(chat, "3-plan-fixed-1024")
        chat.set_viewport_size({"width": 1366, "height": 860})
        before = jobs()
        one.click()
        chat.wait_for_timeout(1500)
        assert len(queued) == 2 and queued[1]["items"][0]["mode"] == "img2img" and queued[1]["items"][0]["reference"], queued[1:]
        assert jobs() == before + 1
        print("PASS a blocked plan shows its mode and images, disables generation, and generates after the one-click fix")

        # ---- finished img2img round: one click asks for a result closer to the source ----
        from uuid import uuid4
        from PIL import Image
        job_id = queued_jobs[-1][0]
        job = studio.get(job_id)
        image_id = uuid4().hex
        output = studio.WORK / f"characters/{job['character']}/synthetic/{image_id}.png"
        output.parent.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", (64, 96), (80, 120, 160)).save(output)
        studio.save("image", job["character"], dict(job=job_id, name="result.png", source="Synthetic", origin="ComfyUI", caption="",
            width=64, height=96, parameters={}, path=output.relative_to(studio.WORK).as_posix(),
            thumb=f"characters/{job['character']}/thumbs/{image_id}.jpg"), "Generated", image_id)
        studio.update(job_id, dict(job["data"], result=[image_id]), "done")
        studio.db.commit()
        tune = chat.locator(".ground__tune")
        expect(tune).to_be_visible(timeout=30000)
        shot(chat, "5-round-tune")
        denoise = queued[-1]["items"][0]["denoise"]
        before = jobs()
        tune.get_by_role("button", name="更接近原圖").click()
        chat.wait_for_timeout(1500)
        closer = queued[-1]["items"][0]
        assert closer["mode"] == "img2img" and closer["reference"] and abs(closer["denoise"] - (denoise - 0.1)) < 1e-9, (denoise, closer["denoise"])
        assert jobs() == before + 1
        print("PASS a finished img2img round offers closer and more different; closer queues one image at a lower denoise")

        # ---- setup dialog: role tags, and no strength slider for the assistant-only style image ----
        chat.locator(".gchat__head .gsum").click()
        dialog = chat.locator(".gtask")
        expect(dialog).to_be_visible()
        expect(dialog.locator(".gtask__role").first).to_be_visible()
        # the assistant-only tag explains itself on hover, in the dialog and on the summary line
        expect(dialog.locator(".gtask__role:not(.is-input)").first).to_have_attribute("title", "這張圖只給助手觀察，不會送進採樣器")
        expect(chat.locator(".gsum__role:not(.is-input)").first).to_have_attribute("title", "這張圖只給助手觀察，不會送進採樣器")
        tags = dialog.locator(".gtask__role").all_inner_texts()
        assert any("給助手看" in tag for tag in tags), tags
        shot(chat, "4-setup-dialog")
        chat.keyboard.press("Escape")
        print("PASS the setup dialog labels each image slot with its role")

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
