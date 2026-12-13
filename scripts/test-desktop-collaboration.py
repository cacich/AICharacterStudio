"""Exercise the built desktop UI in Edge with an isolated Studio/CLI fixture."""
import base64
import copy
import mimetypes
from io import BytesIO
from PIL import Image
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "desktop/ui/dist"
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"


def verify_palette_layout(page, viewer):
    summary = viewer.locator("summary")
    panel = viewer.locator(".palette")
    summary.click()
    expect(panel).to_be_visible()
    for width, height in [(1440, 960), (600, 640), (390, 844), (320, 640)]:
        page.set_viewport_size({"width": width, "height": height})
        page.evaluate("document.fonts.ready")
        viewer.evaluate("""async el => {
            await Promise.allSettled(el.getAnimations({subtree: true})
                .filter(animation => animation.effect.getComputedTiming().endTime < Infinity)
                .map(animation => animation.finished))
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        }""")
        box = panel.bounding_box()
        frame = Image.open(BytesIO(page.screenshot(animations="disabled")))
        plane = panel.locator(".plane").bounding_box()
        def plane_pixel(x, y):
            return frame.getpixel((int(plane["x"] + x * plane["width"]), int(plane["y"] + y * plane["height"])))[:3]
        assert min(plane_pixel(.05, .05)) > 210
        assert plane_pixel(.95, .05)[0] > 210 and max(plane_pixel(.95, .05)[1:]) < 35
        assert max(plane_pixel(.5, .95)) < 35
        if directory := os.environ.get("STUDIO_PALETTE_SCREENSHOTS"):
            Path(directory).mkdir(parents=True, exist_ok=True)
            left = max(0, int(box["x"]) - 36)
            top = max(0, int(box["y"]) - 22)
            frame.crop((left, top, min(width, int(box["x"] + box["width"]) + 48),
                        min(height, int(box["y"] + box["height"]) + 62))).save(Path(directory) / f"palette-{width}.png")
        assert box["x"] >= 0 and box["x"] + box["width"] <= width
        assert box["y"] >= 0 and box["y"] + box["height"] <= height
        for control in panel.locator("button, input, label").all():
            rect = control.bounding_box()
            assert rect["x"] >= box["x"] + 6 and rect["x"] + rect["width"] <= box["x"] + box["width"] - 6, (
                width, control.evaluate("el => el.outerHTML"), box, rect)
            assert rect["y"] >= box["y"] and rect["y"] + rect["height"] <= box["y"] + box["height"]
    plane = panel.locator(".plane")
    plane.click(position={"x": 8, "y": 120})
    plane.press("ArrowUp")
    slider = panel.get_by_role("slider", name="色相")
    slider.focus()
    slider.press("Home")
    slider.press("ArrowRight")
    expect(slider).to_have_value("1")
    red = panel.get_by_role("textbox", name="R", exact=True)
    red.fill("238")
    red.press("Tab")
    assert summary.get_attribute("title").startswith("#ee")
    change_mode = panel.get_by_role("button", name="切換色碼格式")
    change_mode.click()
    lightness = panel.get_by_role("textbox", name="L", exact=True)
    lightness.fill("100")
    lightness.press("Tab")
    expect(summary).to_have_attribute("title", "#ffffff")
    change_mode.click()
    hex_field = panel.get_by_role("textbox", name="筆色色碼")
    hex_field.fill("#ff3434")
    hex_field.press("Enter")
    expect(summary).to_have_attribute("title", "#ff3434")
    page.set_viewport_size({"width": 1440, "height": 960})


def main():
    sessions, batches, turns, records = {}, [], [], []
    uploads = {}
    visual_inputs = []
    assistants = [dict(id=k, name=k.title(), via="cli", target=k, connected=True) for k in ("codex","claude")]

    def intercept(route):
        path = unquote(urlsplit(route.request.url).path)
        if path == "/api/records":
            return route.fulfill(json=records)
        if path in uploads:
            return route.fulfill(body=uploads[path], content_type="image/png")
        if path == "/api/desktop":
            req = route.request.post_data_json
            op = req["op"]
            result = []
            if op == "state":
                result = dict(sessions=sessions, assistants={"all":{"items":assistants}})
            elif op == "meta":
                if req["kind"] == "sessions":
                    sessions[req["id"]] = copy.deepcopy(req["patch"])
                result = req["id"]
            elif op == "upload":
                result = f"attachment-{len(uploads)}"
                uploads["/files/" + result] = base64.b64decode(req["bytes"])
            elif op == "assistant":
                context = req["context"]
                turns.append(context)
                visual_inputs.append(req.get('images', []))
                if context["message"] in ("請提供方案", "雨後的車站") or context.get("characterSwap") or context.get("delegatePlan"):
                    result = dict(kind="plan", positive="train by a window,\nwarm film grain", negative="", note="測試方案",
                                  direction={"preserved":"膠片質感","changed":"車窗場景","expanded":"**窗側暖光**"})
                elif context["message"] == "先討論火車構圖":
                    result = dict(kind="answer", note="**已檢視測試資料**\n\n- `**取景**`\n- 鏡位\n\n<img src=x>\n\n[說明](https://example.org/)", brief="保留窗框")
                else:
                    result = dict(kind="answer", note="已檢視測試資料", brief="保留窗框")
            elif op == "queueRound":
                batches.append(req)
                result = [f"job-{len(batches)}-{i}" for i in range(len(req["items"]))]
                for key in result:
                    records.append(dict(id=key, kind="job", character="fixture", status="queued", created=1,
                                        data={"task":"generate"}))
            elif op == "references":
                result = [{"id":"fixture.png","format":"PNG","width":64,"height":64,"positive":["train"],"negative":[],"modified":1}]
            elif op == "referenceGallery":
                assert req["kind"] == "outfit"
                result = [dict(key="anime:01", id="01", library="測試庫", name="雨衣", file="outfit-test", width=64, height=64)]
                result.extend(dict(key=f"test:{i}", id=str(i), library="測試庫", name=f"索引 {i}") for i in range(300))
            elif op == "hardware":
                result = {}
            return route.fulfill(json={"result":result})
        if path.startswith("/desktop/"):
            file = DIST / (path.removeprefix("/desktop/") or "index.html")
            return route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        return route.fulfill(status=404, body="")

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=EDGE, headless=True)
        page = browser.new_page(viewport={"width":1440,"height":960})
        page.route("**/*", intercept)
        page.goto("http://localhost:19490/desktop/#/generate")
        def send(text):
            area = page.locator(".gchat__composer textarea:visible")
            area.fill(text)
            area.press("Enter")
        send("先討論火車構圖")
        expect(page.get_by_text("已檢視測試資料",exact=True)).to_be_visible()
        reply = page.locator(".gmsg--ai .gmsg__text").first
        expect(reply.locator("strong")).to_have_text("已檢視測試資料")
        expect(reply.locator("li")).to_have_count(2)
        expect(reply.locator("code")).to_have_text("**取景**")
        expect(reply.locator("img")).to_have_count(0)
        expect(reply).to_contain_text("<img src=x>")
        expect(reply.locator("a")).to_have_attribute("target", "_blank")
        assert not batches and page.locator(".gprop").count() == 0
        send("生成前先檢查")
        expect(page.locator(".gmsg--ai .gmsg__text")).to_have_count(2)
        assert not batches
        page.locator(".gchat__head .gpai").click()
        page.get_by_role("option").filter(has_text="Claude").click()
        detail = page.get_by_role("checkbox", name="精細複核")
        expect(detail).not_to_be_checked()
        assert turns[-1].get("deepReview") is False
        detail.check()
        send("請提供方案")
        card = page.locator(".gprop")
        expect(card).to_be_visible()
        expect(card.locator("dd strong")).to_have_text("窗側暖光")
        assert turns[-1].get("deepReview") is True
        expect(detail).not_to_be_checked()
        card.get_by_text("查看完整提示詞").click()
        assert card.locator(".gprop__prompt").first.text_content() == "train by a window,\nwarm film grain"
        assert not batches and turns[-1]["brief"] == "保留窗框" and turns[-1]["assistant"] == "Claude"
        expect(card.locator(".gprop__batch button")).to_have_count(2)
        send("照這個方案生成一張")
        expect(page.locator(".ground")).to_have_count(1)
        card.locator(".gprop__batch button").first.click()
        expect(page.locator(".ground")).to_have_count(2)
        assert [len(b["items"]) for b in batches] == [1,4]
        assert batches[0]["session"] == batches[1]["session"]
        assert batches[0]["submissionId"] != batches[1]["submissionId"]
        assert all(i["prompt"] == "train by a window,\nwarm film grain" for b in batches for i in b["items"])
        records[0].update(status="completed",data={"task":"generate","result":["sample-output"]})
        records.append(dict(id="sample-output", kind="image", character="fixture", status="new",
                            created=2, data={"job":records[0]["id"],"parameters":{},"name":"output.png"}))
        page.evaluate("window.dispatchEvent(new Event('studio-refresh'))")
        review = page.get_by_role("button",name="一起檢視這一輪").first
        expect(review).to_be_visible()
        generated = BytesIO()
        fixture = Image.new("RGB", (2048, 1024), "#778899")
        fixture.paste("#126ab5", (1280, 0, 2048, 1024))
        fixture.save(generated, format="PNG")
        uploads["/files/sample-output"] = generated.getvalue()
        uploads["/files/outfit-test"] = generated.getvalue()
        uploads["/api/artworks/image"] = generated.getvalue()
        page.locator(".ground__shot").first.click()
        result_viewer = page.locator("dialog.output-viewer[open]")
        result_viewer.get_by_role("button", name="標記", exact=True).click()
        canvas = result_viewer.locator("canvas")
        expect(canvas).to_be_visible()
        verify_palette_layout(page, result_viewer)
        box = canvas.bounding_box()
        assert box["width"] < fixture.width
        def pick_result_color():
            result_viewer.get_by_text("顏色", exact=True).click()
            result_viewer.get_by_role("button", name="滴管・從圖片取色").click()
        pick_result_color()
        cursor = canvas.evaluate(r"""async el => {
            const style = getComputedStyle(el).cursor
            const src = /^url\("(.+)"\) 4 27, crosshair$/.exec(style)
            if (!src) return []
            const image = new Image()
            image.src = src[1]
            await image.decode()
            return [image.naturalWidth, image.naturalHeight]
        }""")
        assert cursor == [32, 32]
        page.keyboard.press("Escape")
        expect(canvas).to_be_visible()
        expect(canvas).to_have_css("cursor", "crosshair")
        pick_result_color()
        canvas.click(position={"x": int(box["width"] * .75), "y": int(box["height"] / 2)})
        expect(result_viewer.locator("summary")).to_have_attribute("title", "#126ab5")
        expect(canvas).to_have_css("cursor", "crosshair")
        expect(result_viewer.get_by_role("button", name="復原")).to_be_disabled()
        canvas.click()
        pick_result_color()
        canvas.click()
        expect(result_viewer.locator("summary")).to_have_attribute("title", "#126ab5")
        before_save = set(uploads)
        result_viewer.get_by_role("button", name="加入對話草稿").click()
        draft_copy = page.locator(".gchat__attached:visible > span").first
        expect(draft_copy).to_contain_text("output-標記.png")
        copy_path, = uploads.keys() - before_save
        result_copy = Image.open(BytesIO(uploads[copy_path])).convert("RGB")
        assert result_copy.getpixel((1024, 512)) == (18, 106, 181)
        draft_copy.locator("button").last.click()
        assert len(batches) == 2 and uploads["/files/sample-output"] == generated.getvalue()
        # 「一起檢視這一輪」只把要求填進輸入框並附帶這一輪，按送出才真的送出
        turns_before = len(turns)
        review.click()
        review_area = page.locator(".gchat__composer textarea:visible")
        expect(review_area).to_have_value("請比較這一輪與方案的參考圖、實際執行設定，分析結果與問題。")
        expect(page.locator(".gthread__context")).to_contain_text("第 1 輪・整輪檢視")
        assert len(turns) == turns_before
        review_area.press("Enter")
        expect(page.locator(".gthread__context")).to_have_count(0)
        expect(page.locator(".gmsg--ai .gmsg__text")).to_have_count(4)
        assert turns[-1]["reviewRound"] == 1 and turns[-1]["roundIndex"][0]["job"] == records[0]["id"]
        assert len(batches) == 2
        page.evaluate("window.studioFlush()")
        active = sessions[batches[0]["session"]]["session"]
        assert len(active["rounds"]) == 2 and len(active["versions"]) == 1
        page.reload()
        expect(page.locator(".gses__open[aria-current=true]")).to_have_attribute("aria-label","先討論火車構圖")
        expect(reply.locator("strong")).to_have_text("已檢視測試資料")
        expect(page.locator(".ground")).to_have_count(2)
        assert len(batches) == 2
        send("生成一張，完成後比較")
        expect(page.locator(".ground")).to_have_count(3)
        records[-1].update(status="failed", data={"task":"generate","error":"test node missing"})
        page.evaluate("window.dispatchEvent(new Event('studio-refresh'))")
        expect(page.locator(".gmsg--ai .gmsg__text")).to_have_count(5)
        assert turns[-1]["reviewRound"] == 3 and len(batches) == 3
        page.evaluate("window.studioFlush()")
        active = sessions[batches[0]["session"]]["session"]
        active["recipe"]["images"]["style"] = {"artworkId":"fixture.png","from":"refs","hue":0,"seed":0,
            "ratio":1,"label":"fixture.png","strength":1,"tags":[],"url":"/api/artworks/image?name=fixture.png"}
        records.append(dict(id="character-test",kind="character",character="",status="",created=1,
                            data={"name":"測試角色","game":"測試","trigger":"test"}))
        records.extend(dict(id=f"extra-{i}",kind="character",character="",status="",created=1,
                            data={"name":f"候選 {i}","game":"其他作品","trigger":f"extra_{i}"}) for i in range(300))
        page.reload()
        composer = page.locator(".gthread__composer")
        area = composer.locator("textarea")
        def remix(name):
            # 換角與三個討論方向收成輸入框的一顆「改編方向」，打開「這次要做什麼」視窗選，按套用才放進輸入框
            composer.get_by_role("button", name="改編方向").click()
            purposes = page.locator(".gtask")
            expect(purposes).to_be_visible()
            purposes.get_by_role("radio", name=name).click()
            purposes.get_by_role("button", name="套用", exact=True).click()
            expect(purposes).to_have_count(0)
        before = len(turns)
        area.fill("保留背景細節")
        expect(composer.get_by_role("button", name="保留構圖、替換角色")).to_have_count(0)
        composer.get_by_role("button", name="改編方向").click()
        purposes = page.locator(".gtask")
        expect(purposes.get_by_role("radio")).to_have_count(4)
        expect(purposes.get_by_role("radio", name="重現原圖")).to_have_count(0)
        expect(purposes.locator(".gtask__sechead h3").first).to_have_text("改編方向")
        purposes.get_by_role("button", name="取消").click()
        expect(purposes).to_have_count(0)
        assert area.input_value() == "保留背景細節" and len(turns) == before
        remix("保留構圖、替換角色")
        character_picker = page.locator(".swap-dialog .gchar--embedded")
        expect(character_picker.locator(".gchar__card")).to_have_count(301)
        character_picker.get_by_role("searchbox").fill("測試角色")
        expect(character_picker.locator(".gchar__card")).to_have_count(1)
        character_picker.locator(".gchar__card").click()
        page.get_by_role("button", name="放入輸入框").click()
        expect(area).to_be_focused()
        swap_text = area.input_value()
        assert "測試角色" in swap_text and "原圖的服裝" in swap_text and "保留背景細節" in swap_text
        assert len(turns) == before and len(batches) == 3
        remix("保留構圖、替換角色")
        swap_dialog = page.locator(".swap-dialog")
        swap_dialog.get_by_role("radio", name="從服裝庫選擇").click()
        swap_dialog.get_by_role("searchbox").press("Escape")
        expect(swap_dialog.get_by_role("button", name="放入輸入框")).to_be_disabled()
        swap_dialog.get_by_role("button", name="從服裝庫選擇").click()
        footer = swap_dialog.locator(".rg-footer")
        use = footer.get_by_role("button", name="使用這張圖")
        expect(use).to_be_disabled()
        # 每頁筆數依畫面大小決定，只確認能翻到第 2 頁
        footer.get_by_role("button", name="下一頁").click()
        expect(footer.locator(".rg-pages")).to_contain_text("2 /")
        footer.get_by_role("button", name="上一頁").click()
        swap_dialog.get_by_role("searchbox").fill("雨衣")
        swap_dialog.get_by_title("雨衣").click()
        pages_box = footer.locator(".rg-pages").bounding_box()
        footer_box = footer.bounding_box()
        assert abs(pages_box["x"] + pages_box["width"]/2 - footer_box["x"] - footer_box["width"]/2) < 2
        use_box = use.bounding_box()
        assert abs(use_box["x"] + use_box["width"] - footer_box["x"] - footer_box["width"]) < 2
        use.click()
        expect(swap_dialog.get_by_role("button", name="雨衣")).to_be_visible()
        swap_dialog.get_by_role("button", name="放入輸入框").click()
        expect(area).to_be_focused()
        swap_text = area.input_value()
        outfit_thumb = composer.get_by_role("button", name="雨衣", exact=True)
        expect(outfit_thumb.locator("img")).to_have_attribute("src", "/files/outfit-test")
        composer.locator(".gchat__attached button").last.click()
        expect(outfit_thumb).to_have_count(0)
        remix("保留構圖、替換角色")
        expect(swap_dialog.get_by_role("button", name="放入輸入框")).to_be_disabled()
        swap_dialog.get_by_role("button", name="從服裝庫選擇").click()
        swap_dialog.get_by_title("雨衣").click()
        page.set_viewport_size({"width":390,"height":844})
        expect(use).to_be_in_viewport()
        expect(footer.get_by_role("button", name="下一頁")).to_be_in_viewport()
        assert swap_dialog.evaluate("el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1")
        use.click()
        page.set_viewport_size({"width":1440,"height":960})
        swap_dialog.get_by_role("button", name="放入輸入框").click()
        outfit_thumb.click()
        expect(page.locator(".output-viewer[open] img")).to_be_visible()
        page.keyboard.press("Escape")
        expect(result_viewer).to_have_count(0)
        assert "雨衣" in swap_text and "原圖的服裝" not in swap_text and "保留背景細節" in swap_text
        swap_text = swap_text.replace("從服裝庫選擇 · 雨衣", "穿上雨衣")
        assert len(turns) == before
        area.fill(swap_text + "，鏡頭拉遠")
        area.press("Enter")
        expect(page.locator(".gprop")).to_have_count(2)
        assert turns[-1]["characterSwap"] == {"wardrobe":"gallery", "outfitImageId":"outfit-test"} and len(turns[-1]["history"]) > 1
        assert visual_inputs[-1][0]["ref"] == "fixture.png"
        assert sum(im.get("id") == "outfit-test" for im in visual_inputs[-1]) == 1
        expect(page.locator(".gmsg--user").last.get_by_role("img")).to_have_attribute("alt","雨衣")
        expect(page.locator(".gprop").last.locator(".gprop__summary")).to_contain_text("雨衣")
        reference = page.locator(".gprop").last.locator("button.gprop__reference")
        expect(reference).to_have_accessible_name("放大檢視參考圖 · fixture.png")
        reference.click()
        original = result_viewer.get_by_role("img", name="fixture.png")
        expect(original).to_have_attribute("src", "/api/artworks/image?name=fixture.png&v=1")
        expect(original).to_have_js_property("naturalWidth", fixture.width)
        original.click()
        expect(result_viewer.locator(".zoom-surface")).to_have_attribute("aria-pressed", "true")
        page.keyboard.press("Escape")
        expect(result_viewer).to_have_count(0)
        assert turns[-1]["message"] == swap_text + "，鏡頭拉遠" and len(turns) == before + 1
        assert len(batches) == 3
        page.locator(".gprop").last.locator(".gprop__actions .btn--solid").first.dblclick()
        expect(page.locator(".ground")).to_have_count(4)
        assert len(batches) == 4 and batches[-1]["character"] == "character-test"
        before = len(turns)
        area.fill("保留已有草稿")
        remix("保留構圖，重設光影")
        assert "重設光影" in area.input_value()
        remix("沿用風格，替換畫面")
        remix("沿用風格，替換畫面")
        prompt = area.input_value()
        assert prompt.count("沿用風格") == 1 and "重設光影" not in prompt and prompt.endswith("保留已有草稿")
        assert len(turns) == before and len(batches) == 4
        area.fill(prompt + "，加入遠景")
        composer.get_by_role("button", name="送出", exact=True).click()
        expect(area).to_have_value("")
        delegate = page.get_by_role("button", name="交給AI", exact=True)
        expect(delegate).to_be_enabled()
        expect(page.get_by_role("button", name="依討論擴寫方案")).to_have_count(0)
        expect(page.get_by_role("button", name="結束討論")).to_have_count(0)
        assert turns[-1]["referenceDiscussion"] == {"preset":"style", "stage":"discuss"}
        assert turns[-1]["message"] == prompt + "，加入遠景" and len(turns) == before + 1
        assert turns[-1]["originalArtwork"]["id"] == "fixture.png"
        page.evaluate("window.studioFlush()")
        page.reload()
        expect(delegate).to_be_enabled()
        send("生成一張")
        expect(delegate).to_be_enabled()
        assert turns[-1]["message"] == "生成一張" and len(batches) == 4
        send("雨後的車站")
        expect(page.locator(".gprop")).to_have_count(3)
        expect(delegate).to_be_enabled()
        assert turns[-1]["referenceDiscussion"]["stage"] == "discuss" and len(batches) == 4
        before = len(turns)
        remix("保留場景，改變鏡位")
        expect(delegate).to_be_enabled()
        assert len(turns) == before
        area.fill(area.input_value().replace("鏡位與光影由你安排。", "低角度看向月台"))
        delegate.click()
        expect(page.locator(".gprop")).to_have_count(4)
        expect(delegate).to_be_enabled()
        assert turns[-1]["delegatePlan"] is True
        assert turns[-1]["referenceDiscussion"] == {"preset":"camera", "stage":"expand"}
        assert "低角度看向月台" in turns[-1]["message"] and len(batches) == 4
        expect(page.locator(".gprop").last.locator(".gprop__batch button")).to_have_count(2)
        delegate.click()
        expect(page.locator(".gprop")).to_have_count(5)
        assert turns[-1]["delegatePlan"] and not turns[-1].get("referenceDiscussion") and len(batches) == 4
        page.locator(".gses__new").click()
        page.locator(".gnew .gchat__composer textarea").fill("生成一張")
        page.locator(".gnew").get_by_role("checkbox", name="精細複核").check()
        page.locator(".gnew").get_by_role("button", name="交給AI", exact=True).click()
        expect(page.locator(".gthread .gprop")).to_have_count(1)
        assert turns[-1]["deepReview"] and turns[-1]["delegatePlan"] and "生成一張" in turns[-1]["message"] and len(batches) == 4
        expect(detail).not_to_be_checked()
        def attach(name, count):
            area = page.locator(".gchat__composer textarea:visible")
            area.evaluate("""async (area, name) => {
                const canvas = document.createElement('canvas')
                canvas.width = 480
                canvas.height = 250
                const blob = await new Promise(resolve => canvas.toBlob(resolve))
                const data = new DataTransfer()
                data.items.add(new File([blob], name, {type:'image/png'}))
                area.dispatchEvent(new DragEvent('drop', {dataTransfer:data, bubbles:true, cancelable:true}))
            }""", name)
            expect(page.locator(".gchat__attached:visible > span")).to_have_count(count)
        page.locator(".gses__new").click()
        expect(page.locator(".gthread")).to_have_count(0)
        expect(page.locator(".gnew textarea")).to_be_visible()
        attach("first.png", 1)
        page.locator(".gnew textarea").press("Enter")
        first = page.locator(".gmsg--user").first
        expect(first.get_by_role("button", name="first.png")).to_be_visible()
        expect(first.locator(".gmsg__bubble")).to_have_count(0)
        attach("left.png", 1)
        attach("right.png", 2)
        send("比較兩張圖")
        group = page.locator(".gmsg--user").last
        expect(group.locator(".message-attachments + .gmsg__bubble")).to_have_text("比較兩張圖")
        page.evaluate("window.studioFlush()")
        page.reload()
        group.get_by_role("button", name="right.png").click()
        viewer = page.locator("dialog.output-viewer[open]")
        expect(viewer.get_by_role("img")).to_have_attribute("alt", "right.png")
        expect(viewer.locator("footer")).to_contain_text("2 / 2")
        assert viewer.evaluate("el => getComputedStyle(el, '::backdrop').backgroundColor") == "rgba(0, 0, 0, 0.8)"
        viewer.get_by_role("button", name="上一張").click()
        expect(viewer.get_by_role("img")).to_have_attribute("alt", "left.png")
        viewer.get_by_role("button", name="下一張").click()
        expect(viewer.locator("footer")).to_contain_text("2 / 2")
        picture = viewer.get_by_role("img")
        expect(picture).to_have_css("width", "480px")
        box = picture.bounding_box()
        x, y = box["x"] + box["width"] / 4, box["y"] + box["height"] / 2
        page.mouse.click(x, y)
        enlarged = picture.bounding_box()
        assert abs(enlarged["width"] - 2 * box["width"]) < 1
        assert abs(enlarged["x"] + enlarged["width"] / 4 - x) < 1
        page.mouse.down()
        page.mouse.move(x - 50, y + 25, steps=5)
        page.mouse.up()
        moved = picture.bounding_box()
        assert abs(moved["x"] - enlarged["x"] + 50) < 1 and moved["width"] == enlarged["width"]
        page.mouse.wheel(0, -100)
        page.wait_for_function("w => document.querySelector('.zoom-surface').getBoundingClientRect().width > w", arg=moved["width"])
        page.mouse.wheel(0, 50)
        page.wait_for_function("w => document.querySelector('.zoom-surface').getBoundingClientRect().width < w", arg=moved["width"] * 1.2)
        page.mouse.click(x, y)
        assert picture.bounding_box() == box
        page.mouse.click(x, y)
        page.keyboard.press("ArrowLeft")
        expect(picture).to_have_attribute("alt", "left.png")
        expect(picture).to_have_css("width", "480px")
        assert picture.bounding_box() == box
        page.keyboard.press("Escape")
        expect(viewer).to_have_count(0)
        assert page.url.endswith("#/generate")
        # Mark a historical attachment and verify that the flattened pixels reach the next turn.
        group.get_by_role("button", name="right.png").click()
        viewer.get_by_role("button", name="標記", exact=True).click()
        canvas = viewer.locator("canvas")
        expect(canvas).to_be_visible()
        box = canvas.bounding_box()
        viewer.get_by_role("button", name="畫圈").click()
        page.mouse.move(box["x"] + box["width"] * .25, box["y"] + box["height"] * .25)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] * .75, box["y"] + box["height"] * .75, steps=6)
        page.mouse.up()
        save = viewer.get_by_role("button", name="加入對話草稿")
        page.keyboard.press("Control+z")
        expect(save).to_be_disabled()
        viewer.get_by_role("button", name="重做").click()
        save.click()
        expect(viewer).to_have_count(0)
        pending = page.locator(".gchat__attached:visible")
        copy_button = pending.get_by_role("button", name="right-標記.png", exact=True)
        expect(copy_button).to_be_visible()
        copy_button.click()
        viewer.get_by_role("button", name="標記", exact=True).click()
        viewer.get_by_role("button", name="文字", exact=True).click()
        viewer.get_by_role("textbox", name="標記文字").fill("調亮")
        canvas.click(position={"x":10, "y":10})
        label = viewer.get_by_role("textbox", name="標記文字")
        label.press("End")
        label.press("A")
        label.press("Control+z")
        expect(label).to_have_value("調亮")
        expect(viewer.get_by_role("button", name="復原")).to_be_enabled()
        viewer.get_by_role("button", name="套用到附件").click()
        expect(viewer).to_have_count(0)
        expect(pending.locator(":scope > span")).to_have_count(1)
        expect(group.get_by_role("button", name="right.png", exact=True)).to_be_visible()
        send("請調亮圈選範圍")
        expect(page.locator(".gmsg--user").last).to_contain_text("請調亮圈選範圍")
        expect(page.get_by_role("button", name="right-標記.png", exact=True)).to_be_visible()
        assert visual_inputs[-1] and "修改位置標記" in visual_inputs[-1][0]["label"]
        bitmap = Image.open(BytesIO(uploads["/files/" + visual_inputs[-1][0]["id"]])).convert("RGBA")
        assert bitmap.size == (480, 250)
        assert bitmap.getpixel((240, 63))[0] > 200 and bitmap.getpixel((240, 63))[3] > 100
        assert bitmap.crop((0, 0, 95, 55)).getbbox() and bitmap.getpixel((240, 125))[3] == 0
        # Previous generation scenarios deliberately produce a failed-job notice.
        expect(page.locator(".error-notices")).to_have_count(0, timeout=15000)
        page.clock.install()
        def report(message):
            page.evaluate("msg => window.dispatchEvent(new CustomEvent('studio-error', {detail: msg}))", message)
        message = "測試錯誤 " + "long-file-name" * 100
        page.set_viewport_size({"width":390,"height":844})
        report(message)
        notice = page.locator(".error-notices")
        expect(notice).to_be_visible()
        assert notice.evaluate("e => e.scrollWidth <= e.clientWidth")
        assert notice.locator(".error-notice-open span").evaluate("e => e.scrollHeight > 30 && e.scrollWidth <= e.clientWidth")
        notice.locator(".error-notice-open").click()
        expect(notice).to_have_count(0)
        page.clock.fast_forward(10_001)
        expect(page.locator(".error-detail[open] pre")).to_have_text(message)
        page.keyboard.press("Escape")
        report("第一則")
        page.clock.fast_forward(5_000)
        report("第二則")
        page.clock.fast_forward(5_001)
        expect(notice.locator(".error-notice-open")).to_have_count(1)
        expect(notice).to_contain_text("第二則")
        page.clock.fast_forward(5_000)
        expect(notice).to_have_count(0)
        browser.close()
    print("Passed: collaboration, generation, result review, attachment annotation pixels, assistant inputs and reload")


if __name__ == "__main__":
    main()
