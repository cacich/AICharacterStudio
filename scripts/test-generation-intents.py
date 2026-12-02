"""Picking a purpose must set how the image is generated, and reproducing an artwork must not need the assistant.

Drives the built desktop UI against the real backend modules in a disposable workspace:
the new-chat preset list, the purpose each preset sets (mode, image roles, starting denoise),
the purpose and fidelity shown on the plan card, the fallback on a text-only model,
and "reproduce the original" with the carried recipe or a fresh seed.
Set STUDIO_INTENTS_SCREENSHOTS to a folder to keep screenshots of each state.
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
ORIGIN = "http://localhost:19493/"
SHOTS = os.environ.get("STUDIO_INTENTS_SCREENSHOTS")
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

        def open_purposes(page):
            """The one summary line under the prompt box opens the "what to make this time" dialog."""
            page.locator(".gsum").click()
            dialog = page.locator(".gtask")
            expect(dialog).to_be_visible()
            return dialog

        def purpose(page, name):
            """Pick a purpose in the dialog and apply it; nothing is sent."""
            dialog = open_purposes(page)
            dialog.get_by_role("radio", name=name).click()
            dialog.get_by_role("button", name="套用", exact=True).click()
            expect(dialog).to_have_count(0)

        # ---- carried artwork: the default purpose is to borrow the style, in text-to-image ----
        chat = carry_in()
        line = chat.locator(".gsum")
        expect(line).to_contain_text("借風格")
        expect(line).to_contain_text("Anima Base v1.0・文生圖")
        expect(line).to_contain_text("風格參考")
        expect(line).to_contain_text(ARTWORK)
        expect(line).to_contain_text("給助手看")
        expect(line).to_contain_text("更改")
        expect(line.locator(".gsum__warn")).to_have_count(0)
        expect(line).not_to_contain_text("LoRA")
        expect(chat.locator(".gnew__inner > *:visible")).to_have_count(3)  # title, prompt box, summary line
        shot(chat, "1-new-chat-with-artwork")
        chat.set_viewport_size({"width": 1024, "height": 760})
        no_overflow(chat, ".gnew__inner, .gsum, .gsum__body")
        shot(chat, "1-new-chat-with-artwork-1024")
        chat.set_viewport_size({"width": 1366, "height": 860})
        dialog = open_purposes(chat)
        expect(dialog.locator(".gtask__head")).to_contain_text("參考 " + ARTWORK)
        expect(dialog.get_by_role("radio", name="用這個風格畫別的")).to_have_attribute("aria-checked", "true")
        expect(dialog.get_by_role("radio")).to_have_count(8)  # six uses of the image, text only, inpaint
        expect(dialog.get_by_role("radio", name="沿用風格，替換畫面")).to_have_count(0)
        expect(dialog.locator(".gdo__how")).to_contain_text("只借風格")
        dialog.get_by_role("radio", name="重現原圖").click()
        expect(dialog).to_contain_text("內建配方近似")
        expect(dialog.locator(".gdo__how")).to_contain_text("不經助手")
        expect(dialog.get_by_role("button", name="照原配方生成")).to_be_enabled()
        expect(dialog.get_by_role("button", name="套用", exact=True)).to_have_count(0)
        chat.set_viewport_size({"width": 1024, "height": 760})
        no_overflow(chat, ".gtask__panel, .gdo__tiles, .gtask__foot")
        chat.set_viewport_size({"width": 1366, "height": 860})
        dialog.get_by_role("button", name="取消").click()
        expect(dialog).to_have_count(0)
        assert jobs() == 0, "cancelling the dialog must not queue anything"

        # ---- keep the composition, relight: the artwork becomes the source at a low starting denoise ----
        purpose(chat, "保留構圖，重設光影")
        expect(chat.locator(".gnew textarea").first).to_have_value(__import__("re").compile("重設光影"))
        expect(line).to_contain_text("以原圖為底修改")
        expect(line).to_contain_text("圖生圖")
        expect(line).to_contain_text("送進生成")
        expect(line.locator(".gsum__warn")).to_have_count(0)
        how = plan_card(chat)
        expect(how).to_contain_text("以原圖為底修改")
        expect(how).to_contain_text("重繪幅度 0.4")
        expect(how).to_contain_text("逐像素")
        expect(chat.locator(".gprop").first.locator(".gprop__issues .is-block")).to_have_count(0)
        shot(chat, "2-plan-on-image")
        print("PASS a carried artwork defaults to borrowing the style; relight turns it into the source at denoise 0.4")

        # ---- borrow the pose: the artwork goes into the pose slot, still text-to-image ----
        pose = carry_in()
        purpose(pose, "借這個姿勢")
        expect(pose.locator(".gsum")).to_contain_text("借姿勢")
        expect(pose.locator(".gsum")).to_contain_text("文生圖")
        how = plan_card(pose)
        expect(how).to_contain_text("借姿勢")
        expect(how).to_contain_text("動作參考")
        expect(how).to_contain_text("骨架")
        print("PASS borrowing the pose feeds the artwork as the pose reference and reports skeleton fidelity")

        # ---- a text-only model cannot take the image: stay in text-to-image and say it is approximate ----
        moss = carry_in()
        way(moss, "手動配方")
        moss.locator(".gman__models").get_by_role("radio", name="MOSS Image Heal").click()
        way(moss, "AI 協作")
        purpose(moss, "保留構圖，重設光影")
        expect(moss.locator(".gsum")).to_contain_text("文生圖")
        how = plan_card(moss)
        expect(how).to_contain_text("以原圖為底修改")
        expect(how).to_contain_text("近似")
        expect(how).to_contain_text("只支援文生圖")
        shot(moss, "3-plan-approximate")
        print("PASS a text-only model keeps text-to-image for an on-image purpose and labels the result approximate")

        # ---- reproduce the original: straight to the queue with the carried recipe, no assistant ----
        before = jobs()
        same = carry_in()
        dialog = open_purposes(same)
        dialog.get_by_role("radio", name="重現原圖").click()
        expect(dialog.get_by_role("checkbox", name="換一個種子")).not_to_be_checked()
        asked_before = len(asked)
        dialog.get_by_role("button", name="照原配方生成").dblclick()  # a double click still queues one image
        expect(same.locator(".gnew")).to_have_count(0, timeout=8000)
        expect(same.locator(".gtask")).to_have_count(0)
        same.wait_for_timeout(500)
        assert len(asked) == asked_before, "reproducing must not go through the assistant"
        item = queued[-1]["items"][0]
        assert item["mode"] == "text" and item["seed"] == 7 and item["prompt"] == "fixture subject, plain background", item
        assert item["steps"] == 30 and "reference" not in item, item
        fresh = carry_in()
        dialog = open_purposes(fresh)
        dialog.get_by_role("radio", name="重現原圖").click()
        dialog.get_by_role("checkbox", name="換一個種子").check()
        dialog.get_by_role("button", name="照原配方生成").click()
        expect(fresh.locator(".gnew")).to_have_count(0, timeout=8000)
        fresh.wait_for_timeout(500)
        assert queued[-1]["items"][0]["seed"] == -1 and queued[-1]["items"][0]["prompt"] == item["prompt"], queued[-1]["items"][0]
        assert jobs() == before + 2
        shot(fresh, "4-reproduced")
        print("PASS reproducing queues the carried recipe with the original seed, or a fresh one, without the assistant")

        # ---- the assistant's reply: what it is told, and how its new fields are applied ----
        told = asked[0]
        assert told["baseModel"] == "anima" and told["purpose"]["intent"] == "on-image" and told["purpose"]["mode"] == "img2img", told["purpose"]
        assert told["purpose"]["denoise"] == 0.4 and told["purpose"]["fidelity"] == "pixel", told["purpose"]

        def reply_with(**fields):
            plan_reply.clear()
            plan_reply.update(dict(kind="plan", positive="fixture plan prompt", negative="", note="fixture plan"), **fields)

        # it names an attached image as the source, lowers denoise, and reports the purpose it inferred
        reply_with(builtin="anima:img2img", inputs={"source": "風格／參考原圖"}, params={"denoise": 0.3}, intent="on-image",
                   loraSuggestions=[dict(file="not-installed.safetensors", strength=1, clip=1, reason="fixture")], reissued=True)
        named = carry_in()
        named.locator(".gnew textarea").first.fill("只換光線，其他不要動")
        how = plan_card(named)
        expect(how).to_contain_text("圖生圖")
        expect(how).to_contain_text("重繪幅度 0.3")
        expect(how).to_contain_text("來源圖")
        expect(how).to_contain_text("逐像素")
        notes = named.locator(".gprop").first.locator(".gprop__notes")
        expect(notes).to_contain_text("LoRA 建議有 1 項")
        expect(notes).to_contain_text("已請它重出")
        expect(named.locator(".gprop").first.locator(".gprop__issues .is-block")).to_have_count(0)
        shot(named, "6-assistant-inputs")
        # it picks a mode that needs an image without naming one: back to text to image, and the card says so
        reply_with(builtin="anima:img2img")
        lost = carry_in()
        lost.locator(".gnew textarea").first.fill("換個場景")
        how = plan_card(lost)
        expect(how).to_contain_text("文生圖")
        expect(lost.locator(".gprop").first.locator(".gprop__notes")).to_contain_text("已改回文生圖")
        expect(lost.locator(".gprop").first.locator(".gprop__issues .is-block")).to_have_count(0)
        reply_with()
        print("PASS the assistant is told the model and purpose; its source image, denoise, fallback and dropped LoRA suggestions are applied and shown")

        # ---- no artwork: presets fill the prompt, ask only for what is missing, and inpaint goes to the manual recipe ----
        plain = page_at("desktop/#/generate")
        line = plain.locator(".gsum")
        expect(line).not_to_contain_text("風格參考")
        expect(line).not_to_contain_text("LoRA")
        dialog = open_purposes(plain)
        expect(dialog.get_by_role("radio", name="重現原圖")).to_have_count(0)
        expect(dialog.get_by_role("radio")).to_have_count(6)  # five ways to start and inpaint
        expect(dialog.locator(".gtask__sechead h3").first).to_have_text("怎麼開始")
        dialog.get_by_role("button", name="取消").click()
        # the example ideas take turns in the empty prompt box's placeholder
        box = plain.locator(".gnew textarea").first
        expect(box).to_have_attribute("placeholder", __import__("re").compile("^例如：夜市裡回頭微笑"), timeout=6000)
        expect(box).to_have_attribute("aria-label", "描述想要的場景，或說說哪裡要改")
        purpose(plain, "只用文字描述")
        first = box.input_value()
        assert first.strip(), "the preset did not fill the prompt box"
        expect(line).to_contain_text("只用文字描述")
        purpose(plain, "模仿風格")
        picker = plain.locator(".gpick")
        expect(picker).to_be_visible()
        picker.locator(".gpick__grid button").first.click()
        picker.get_by_role("button", name="使用這張").click()
        expect(picker).to_have_count(0)
        second = box.input_value()
        assert second.strip() and first not in second, (first, second)
        expect(line).to_contain_text("借風格")
        expect(line).to_contain_text("風格參考")
        shot(plain, "5-new-chat-plain")
        purpose(plain, "局部重繪")
        expect(mode(plain, "局部重繪")).to_have_attribute("aria-checked", "true")
        print("PASS without an artwork the presets fill the prompt box, replace each other, and inpaint opens the manual recipe")

        # Select an output in a blank chat. A legacy display label also exists in
        # the library, but the output's job actually used the built-in Krea graph.
        owner = dispatch(dict(op="generalRecord"), studio)
        from PIL import Image
        with Image.open(root / "external_artworks" / ARTWORK) as im:
            template = im.info["prompt"]
        saved = dispatch(dict(op="workflowSave", name="Fixture flow", version="v1", json=template), studio)
        parameters = dict(task="generate", baseModel="krea2-turbo", mode="text", workflowLabel="Fixture flow v1",
                          width=512, height=288, steps=12, cfg=1, seed=41, sampler="euler",
                          scheduler="simple", prompt="original fixture", negative="", denoise=0.55)
        job = studio.save("job", owner, parameters, "completed")
        studio.image_record(owner, root / "external_artworks" / ARTWORK, "edit-source.png", "Synthetic", "fixture",
                            dict(job=job, parameters=parameters))
        custom = dict(parameters, baseModel="anima", workflowId=saved, workflowLabel="Previous name v1")
        custom_job = studio.save("job", owner, custom, "completed")
        studio.image_record(owner, root / "external_artworks" / ARTWORK, "custom-source.png", "Synthetic", "fixture",
                            dict(job=custom_job, parameters=custom))
        for file in json.loads((root / "configs/generation-models.json").read_text("utf8"))["krea2-turbo"]["files"]:
            path = root / "shared_models" / file["path"]
            path.parent.mkdir(parents=True, exist_ok=True)
            path.touch()
        studio.db.commit()

        def select_output(file="edit-source.png", model="Krea 2 Turbo", workflow="內建配方"):
            page = page_at("desktop/#/generate")
            way(page, "AI 協作")
            dialog = open_purposes(page)
            dialog.get_by_role("radio", name="修改既有的圖").click()
            dialog.locator(".gtask__slot").first.locator(".gslot__card").click()
            picker = page.locator(".gpick")
            picker.get_by_role("button", name=file, exact=True).dblclick()
            expect(dialog.locator(".gtask__hint").last).to_have_text(model)
            expect(dialog.get_by_role("button", name="工作流", exact=True)).to_contain_text(workflow)
            return page, dialog

        edit, dialog = select_output()
        dialog.get_by_role("button", name="套用", exact=True).click()
        how = plan_card(edit)
        expect(how).to_contain_text("Krea 2 Turbo")
        expect(how).to_contain_text("圖生圖")
        edit.locator(".gprop__actions .btn--solid").first.click()
        expect(edit.locator(".gnew")).to_have_count(0)
        expect(edit.locator(".ground").first).to_be_visible()
        item = queued[-1]["items"][0]
        assert item["baseModel"] == "krea2-turbo" and item["mode"] == "img2img" and item["reference"], item
        assert not item.get("workflowId") and not item.get("refinement") and item["steps"] == 12 and item["denoise"] == 0.55
        override, dialog = select_output()
        dialog.get_by_role("button", name="工作流", exact=True).click()
        override.get_by_role("option", name="Fixture flow v1").click()
        dialog.get_by_role("button", name="套用", exact=True).click()
        expect(plan_card(override)).to_contain_text("Anima Base")
        assert asked[-1]["selectedWorkflow"] == saved and asked[-1]["purpose"]["mode"] == "img2img"
        custom_page, dialog = select_output("custom-source.png", "Anima Base v1.0", "Fixture flow v1")
        dialog.get_by_role("button", name="套用", exact=True).click()
        expect(plan_card(custom_page)).to_contain_text("圖生圖")
        assert asked[-1]["selectedWorkflow"] == saved
        print("PASS source output keeps its original Krea workflow through submission, and an explicit workflow selection wins")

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
