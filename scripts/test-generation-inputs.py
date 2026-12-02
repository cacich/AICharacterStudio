"""Generation must not be queued without the image its mode needs, and the reasons must be specific.

Runs the built desktop UI against the real backend modules in a disposable workspace:
the backend messages, the client-side check before queueing, the manual submit guard,
and the rule that carrying a reference artwork into generation starts in text-to-image.
"""
import argparse
import json
import mimetypes
import os
from pathlib import Path
import shutil
import sys
import tempfile
import time
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"
ORIGIN = "http://localhost:19491/"


def reference_artwork(path):
    """A PNG whose embedded ComfyUI graph ends in a low-denoise sampler, like a two-pass text-to-image."""
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo
    graph = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "fixture-model.safetensors"}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": "fixture subject, plain background", "clip": ["1", 1]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"text": "low quality", "clip": ["1", 1]}},
        "4": {"class_type": "EmptyLatentImage", "inputs": {"width": 832, "height": 1216, "batch_size": 1}},
        "5": {"class_type": "KSampler", "inputs": {"seed": 7, "steps": 30, "cfg": 4.5, "sampler_name": "er_sde",
              "scheduler": "simple", "denoise": 0.46, "model": ["1", 0], "positive": ["2", 0],
              "negative": ["3", 0], "latent_image": ["4", 0]}},
        "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
        "7": {"class_type": "SaveImage", "inputs": {"images": ["6", 0], "filename_prefix": "fixture"}},
    }
    info = PngInfo()
    info.add_text("prompt", json.dumps(graph))
    Image.new("RGB", (96, 144), (90, 110, 160)).save(path, pnginfo=info)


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
    reference_artwork(root / "external_artworks/fixture-two-pass.png")
    sys.path.insert(0, str(backend))
    import studio
    from desktop_api import dispatch

    studio.initialize()
    assert studio.WORK.parent == root
    dispatch(dict(op="meta", kind="assistants", id="all", patch={"items": [
        dict(id="codex", name="Codex", via="cli", target="codex", connected=True)]}), studio)

    def queue(*more, owner=None, **item):
        items = [dict(dict(baseModel="anima", prompt="fixture"), **item), *more]
        return dispatch(dict(op="queueRound", session="fixture", character=owner, items=items), studio)

    def rejected(expected, *more, **item):
        try:
            queue(*more, **item)
        except ValueError as error:
            studio.db.rollback()
            assert expected in str(error), (expected, str(error))
            assert "找不到指定的專案項目" not in str(error), str(error)
            return
        raise AssertionError(f"{item} was queued")

    # ---- backend: every missing input names the image it needs ----
    jobs = lambda: studio.db.execute("select count(*) from records where kind='job'").fetchone()[0]
    before = jobs()
    rejected("圖生圖需要來源圖", mode="img2img")
    rejected("局部重繪需要來源圖", mode="inpaint")
    rejected("參考圖生成需要角色參考圖", mode="reference")
    rejected("指定的圖找不到", mode="img2img", reference="0" * 32)
    studio.db.rollback()
    assert jobs() == before, "a rejected round left a job behind"
    assert len(queue(mode="text")) == 1
    studio.db.commit()
    assert jobs() == before + 1
    print("PASS backend names the missing source image for img2img, inpaint and reference; text still queues")

    # ---- backend: the remaining enqueue-time reasons are specific too ----
    from PIL import Image
    char = studio.action("character", dict(name="Fixture", game="Fixture", trigger="fixture"))
    plain = studio.WORK / "incoming-plain.png"
    Image.new("RGB", (64, 64), (120, 120, 120)).save(plain)
    unmasked = studio.image_record(char, plain, "plain.png", "Others", "fixture")
    studio.db.commit()
    before = jobs()
    rejected("還沒有畫遮罩", mode="inpaint", reference=unmasked, owner=char)
    rejected("步數超出範圍 1–150", mode="text", steps=999)
    rejected("寬度超出範圍 128–1536", mode="text", width=4096)
    rejected("不支援「bogus」", mode="bogus")
    rejected("Anima 已安裝的 LoRA 清單中找不到「missing」", mode="text", loras=[dict(name="missing.safetensors")])
    # 檔案已下載、但屬於別的基礎模型：訊息說明原因，不讓人以為沒裝好
    foreign = "Civitai/" + "0" * 64 + "/other-base.safetensors"
    studio.db.execute("insert or replace into desktop_meta values('lora',?,?)", (foreign, json.dumps(dict(base="SD 1.5", organized=True))))
    studio.db.commit()
    rejected("「other-base」是 SD 1.5 的 LoRA，Anima 無法載入", mode="text", loras=[dict(name=foreign)])
    # a blank prompt is the caller's business: the backend has always run it, only the desktop UI refuses it before queueing
    queued = jobs()
    queue(mode="text", prompt=" ")
    assert jobs() == queued + 1, "a blank prompt must still be queued by the backend"
    before = jobs()  # queueRound commits on its own, so the round above stays
    rejected("請填寫正向提示詞", mode="text", prompt=None)
    rejected("第 2 張：圖生圖需要來源圖", dict(baseModel="anima", mode="img2img", prompt="second"), mode="text")
    rejected("找不到指定的服裝圖", mode="reference", reference=unmasked, outfit="0" * 32, owner=char)
    rejected("工作流版本已被移除", mode="text", workflowId="0" * 32)
    assert jobs() == before, "a rejected round left a job behind"

    # a saved workflow with one image node cannot take two images; with enough nodes it queues
    def saved_workflow(name, loaders):
        graph = {str(i + 1): {"class_type": "LoadImage", "inputs": {"image": f"template-{i}.png"}} for i in range(loaders)}
        graph["90"] = {"class_type": "KSampler", "inputs": {"seed": 1, "steps": 20, "cfg": 4, "sampler_name": "euler", "scheduler": "simple", "denoise": 1}}
        graph["91"] = {"class_type": "SaveImage", "inputs": {"images": ["90", 0], "filename_prefix": "fixture"}}
        return dispatch(dict(op="workflowSave", name=name, version="v1", json=json.dumps(graph)), studio)
    one, three = saved_workflow("One loader", 1), saved_workflow("Three loaders", 3)
    studio.db.commit()
    outfit = studio.save_reference(plain, "outfit", "outfit.png")
    studio.db.commit()
    masked = studio.WORK / "incoming-source.png"
    Image.new("RGBA", (64, 64), (120, 120, 120, 255)).save(masked)
    source = studio.image_record(char, masked, "source.png", "Others", "fixture")
    studio.db.commit()
    before = jobs()
    rejected("只有 1 個圖片輸入節點（LoadImage），這次生成要送 2 張圖", mode="reference", reference=source, outfit=outfit, workflowId=one, owner=char)
    rejected("只有 1 個圖片輸入節點", mode="reference", reference=source, outfit=outfit, workflowId=one, workflowImageSlots=9, owner=char)
    assert len(queue(mode="reference", reference=source, outfit=outfit, workflowId=three, owner=char)) == 1
    assert len(queue(mode="img2img", reference=source, workflowId=one, owner=char)) == 1
    assert jobs() == before + 2, "the two rejected rounds must not leave jobs behind"
    flows = {item["id"]: item["imageSlots"] for item in dispatch(dict(op="flowList"), studio)}
    assert (flows[one], flows[three]) == (1, 3), flows
    print("PASS a saved workflow's image nodes are counted from its own file, and too few of them block the round")

    # A saved text workflow with one standard sampling entry can accept the edit
    # as a latent while preserving its model, VAE, refinement and saved template.
    from desktop_workflow import bind
    graph = {
        "1": dict(class_type="CheckpointLoaderSimple", inputs={"ckpt_name": "fixture.safetensors"}),
        "2": dict(class_type="EmptyLatentImage", inputs=dict(width=512, height=512, batch_size=1)),
        "3": dict(class_type="KSampler", inputs=dict(model=["1", 0], latent_image=["2", 0], denoise=1)),
        "4": dict(class_type="KSampler", inputs=dict(model=["1", 0], latent_image=["3", 0], denoise=0.2)),
        "5": dict(class_type="VAEDecode", inputs=dict(vae=["1", 2], samples=["4", 0])),
        "6": dict(class_type="SaveImage", inputs=dict(images=["5", 0])),
    }
    version = dispatch(dict(op="workflowSave", name="Edit original", version="v1", json=json.dumps(graph)), studio)
    studio.db.commit()
    assert len(queue(mode="img2img", reference=source, workflowId=version, owner=char)) == 1
    schema = {kind: {} for kind in [*(n["class_type"] for n in graph.values()), "LoadImage", "VAEEncode"]}
    api, _ = bind(graph, dict(mode="img2img", image="source.png", output="edited", denoise=0.6,
                              width=512, height=512, batch=1), schema)
    encoder = api[api["3"]["inputs"]["latent_image"][0]]
    assert encoder["class_type"] == "VAEEncode" and encoder["inputs"]["vae"] == ["1", 2]
    assert api[encoder["inputs"]["pixels"][0]]["inputs"]["image"] == "source.png"
    assert api["3"]["inputs"]["denoise"] == 0.6 and api["4"] == graph["4"]
    assert graph["3"]["inputs"]["latent_image"] == ["2", 0]
    print("PASS editing adapts the selected text workflow and preserves the downstream sampler")

    # an oversized source image is fitted to the model's size limit before it is used; the original is left alone
    big = root / "external_artworks" / "fixture-large.png"
    large = Image.new("RGBA", (3000, 2000), (60, 90, 140, 255))
    large.paste((0, 0, 0, 0), (100, 100, 400, 400))
    large.save(big)
    def source_size(**extra):
        key = dispatch(dict(op="slot", slot="source", ref="fixture-large.png", name="fixture-large.png", character=char, **extra), studio)
        data = studio.get(key, "image", char)["data"]
        with Image.open(studio.inside(data["path"])) as fitted:
            return key, fitted.size, fitted.getchannel("A").getextrema()[0] if "A" in fitted.getbands() else None
    key, size, alpha = source_size(maxSize=1536)
    assert size == (1536, 1024) and alpha == 0, (size, alpha)
    _, untouched, _ = source_size()
    assert untouched == (3000, 2000), untouched
    with Image.open(big) as original:
        assert original.size == (3000, 2000)
    # an existing character image: reused as is when it fits, copied and fitted when it does not
    assert dispatch(dict(op="slot", slot="source", id=source, character=char, maxSize=1536), studio) == source
    huge = studio.image_record(char, big, "huge.png", "Others", "fixture")
    studio.db.commit()
    fitted_key = dispatch(dict(op="slot", slot="source", id=huge, name="huge.png", character=char, maxSize=1024), studio)
    assert fitted_key != huge
    assert (studio.get(fitted_key)["data"]["width"], studio.get(fitted_key)["data"]["height"]) == (1024, 672), studio.get(fitted_key)["data"]
    assert not list(studio.WORK.glob("tmp*.png")), "a temporary fitted file was left behind"
    studio.db.commit()
    print("PASS a source image larger than the model's limit is scaled down to it, keeping its mask, before generation")

    # a LoRA from the official list is accepted by the same lookup the worker uses
    official = next(Path(m["path"]).name for m in json.loads((root / "configs/official-loras.json").read_text("utf8"))
                    if m["path"].startswith("loras/") and m.get("architecture") == "Anima")
    assert len(queue(mode="text", loras=[dict(name=official, strength=1)])) == 1
    studio.db.rollback()
    print("PASS backend explains an unpainted mask, out-of-range values, unknown modes and LoRAs, missing images and workflows, and names the failing item")

    references = json.dumps(dispatch(dict(op="references"), studio))
    assert "0.46" in references, "fixture artwork's low denoise was not read; the carry-in check would prove nothing"

    queued, errors = [], []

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
                if data["op"] == "queueRound":
                    queued.append(data)
                    time.sleep(0.4)  # long enough for a second click to land while the first is in flight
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
        ctx = browser.new_context(viewport={"width": 1440, "height": 960}, reduced_motion="reduce")
        ctx.set_default_timeout(9000)
        ctx.route("**/*", handle)
        ctx.route_web_socket("**/events", lambda ws: None)
        script_errors = []

        def page_at(path):
            page = ctx.new_page()
            page.on("pageerror", lambda err: script_errors.append(str(err)))
            page.goto(ORIGIN + path)
            return page

        def manual(page):
            page.locator(".rseg").get_by_role("button", name="手動配方").click()
            expect(page.locator(".gman__modes")).to_be_visible()
            return lambda label: page.locator(".gman__modes").get_by_role("radio", name=label)

        # ---- client: the check runs before anything is sent ----
        gen = page_at("desktop/#/generate")
        mode = manual(gen)
        gen.locator(".gman__positive").fill("fixture subject")
        submit = gen.locator(".gman__submit .btn--solid")
        for label, expected in (("圖生圖", "圖生圖需要來源圖"), ("局部重繪", "局部重繪需要來源圖"), ("參考圖生成", "參考圖生成需要角色參考圖")):
            mode(label).click()
            # the reason is listed above the submit button, which stays disabled until it is resolved
            expect(gen.locator("#gman-issues")).to_contain_text(expected)
            expect(submit).to_be_disabled()
            submit.click(force=True)
        gen.wait_for_timeout(300)
        assert not queued, f"a round without its required image reached the backend: {queued}"
        print("PASS manual recipe refuses img2img, inpaint and reference without their image, before queueing")

        # ---- manual submit: a double click queues one round ----
        mode("文生圖").click()
        before = jobs()
        submit.dblclick()
        expect(submit).to_be_enabled(timeout=5000)
        gen.wait_for_timeout(600)
        assert len(queued) == 1, f"double click sent {len(queued)} rounds"
        assert queued[0]["items"][0]["mode"] == "text" and "reference" not in queued[0]["items"][0]
        assert jobs() == before + 1
        print("PASS a double click on the manual submit button queues a single round")

        # ---- carry-in: a low-denoise artwork does not turn the recipe into img2img ----
        refs = page_at("desktop/#/references")
        refs.locator('.rtile[data-art*="fixture-two-pass"]').click()
        refs.get_by_role("button", name="帶入圖片生成").click()
        refs.wait_for_url("**/#/generate")
        expect(manual(refs)("文生圖")).to_have_attribute("aria-checked", "true")
        expect(refs.locator(".gman__positive")).to_have_value("fixture subject, plain background")
        print("PASS carrying a two-pass reference artwork into generation starts in text-to-image")

        assert not script_errors, script_errors
        unexpected = [e for e in errors if "需要" not in e[1]]
        assert not unexpected, unexpected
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
