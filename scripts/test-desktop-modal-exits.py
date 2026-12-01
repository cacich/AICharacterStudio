"""Verify desktop confirmations, dataset snapshots and mask editing in an isolated Edge profile."""
import base64
import re
from io import BytesIO
from pathlib import Path
from runpy import run_path
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import expect, sync_playwright


fixtures = run_path(str(Path(__file__).with_name("test-desktop-lobby-background.py")))
origin = "http://localhost:19490/desktop/#/"


def main():
    records = [
        dict(id="subject", kind="character", character="", created=1, status="", data=dict(name="Fixture", game="Example", trigger="subject")),
        dict(id="namesake", kind="character", character="", created=2, status="", data=dict(name="Fixture", game="Other", trigger="other")),
        dict(id="second-sample", kind="image", character="namesake", created=2, status="Approved",
             data=dict(name="other.png", source="Official", caption="other", width=768, height=768)),
        dict(id="sample", kind="image", character="subject", created=2, status="Approved",
             data=dict(name="sample.png", source="Official", caption="sample", width=768, height=768)),
        dict(id="result", kind="image", character="subject", created=3, status="Generated",
             data=dict(name="result.png", job="batch", cull="trash", width=768, height=768)),
    ]
    calls = []

    def respond(route):
        path = urlsplit(route.request.url).path
        if path == "/api/records":
            return route.fulfill(json=records)
        if path.startswith("/files/"):
            return route.fulfill(body=fixtures["picture"]("orange")["buffer"], content_type="image/png")
        if path == "/api/deleteImages":
            assert route.request.post_data_json["ids"] == ["result"]
            calls.append("deleteImages")
            records[:] = [row for row in records if row["id"] != "result"]
            return route.fulfill(json={"result": {"deleted": 1, "skipped": []}})
        if path == "/api/snapshot":
            payload = route.request.post_data_json
            assert (payload["character"],payload["trigger"],payload["imageIds"]) == ("namesake","other",["second-sample"])
            calls.append("snapshot")
            if calls.count("snapshot") == 1:
                return route.fulfill(status=409, body="test snapshot failure")
            records.append(dict(id="new-snapshot", character="subject", kind="snapshot", created=4, status="",
                                data=dict(name="Fixture snapshot", trigger="subject", train=1, count=1)))
            return route.fulfill(json={"result": "new-snapshot"})
        if path == "/api/desktop":
            op = route.request.post_data_json["op"]
            calls.append(op)
            if op == "upload":
                with Image.open(BytesIO(base64.b64decode(route.request.post_data_json["bytes"]))) as painted:
                    assert painted.getchannel("A").getextrema() == (0, 255)
                if calls.count(op) == 1:
                    return route.fulfill(status=409, body="test upload failure")
                return route.fulfill(json={"result": "masked"})
            if op == "flowList":
                flow = dict(id="flow", created=1, data=dict(name="Fixture", version="v1"), techniques=[],
                            graph={}, params={}, setting="", fingerprint="flow")
                return route.fulfill(json={"result": [flow]})
        return fixtures["respond"](route)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=fixtures["EDGE"])
        page = browser.new_page(reduced_motion="no-preference", viewport={"width": 1440, "height": 900})
        page.route("**/*", respond)
        page.set_default_timeout(6500)

        def enter(path):
            page.goto(origin + path)

        def check_exit(dialog, trigger):
            fixtures["observe_exit"](dialog)
            trigger()
            expect(dialog).to_have_count(0)
            page.wait_for_function("window.nativeCloses === 1")
            assert page.evaluate("window.dialogFolded")

        enter("characters/subject")
        # 刪除角色收在「更多操作」選單裡；取消後焦點回到開選單的按鈕
        page.locator(".chrf__more").click()
        page.locator(".chrf__menu button.is-danger").click()
        dialog = page.locator("dialog.chrc")
        expect(dialog.locator("button[autofocus]")).to_be_focused()
        check_exit(dialog, lambda: page.keyboard.press("Escape"))
        expect(page.locator(".chrf__more")).to_be_focused()

        enter("workflows")
        page.locator(".wflc__open").first.click()
        page.locator(".wfd__more > button").click()
        page.locator(".wfd__more [role=menuitem].is-danger").first.click()
        dialog = page.locator("dialog.wflx")
        check_exit(dialog, lambda: page.mouse.click(5, 5))
        assert "workflowEdit" not in calls

        enter("assets/outputs")
        page.locator(".abar .btn--danger-solid").click()
        dialog = page.locator("dialog.acf")
        check_exit(dialog, lambda: dialog.evaluate("""d => {
            d.querySelector('.acf__go').click();
            d.querySelector('.acf__go').click();
            d.dispatchEvent(new Event('cancel', {cancelable:true}));
        }"""))
        expect(page.locator(".abar .btn--danger-solid")).to_have_count(0)
        assert calls.count("deleteImages") == 1

        enter("lora/train")
        open_snapshot = page.get_by_role("button", name="建立新快照").first
        open_snapshot.click()
        dialog = page.locator("dialog.sb")
        check_exit(dialog, lambda: dialog.locator(".sb__head button").click())
        open_snapshot.click()
        dialog.locator(".sb__quick").get_by_role("button", name="Other ／ Fixture").click()
        dialog.get_by_role("button", name="other.png").click()
        save = dialog.locator(".sb__btns .btn--solid")
        save.click()
        expect(dialog.get_by_role("alert")).to_contain_text("test snapshot failure")
        check_exit(dialog, lambda: save.evaluate("b => { b.click(); b.click() }"))
        assert calls.count("snapshot") == 2
        expect(page.locator(".tb__snaps [aria-checked=true]")).to_contain_text("Fixture snapshot")

        enter("generate")
        page.get_by_role("button", name="手動配方", exact=True).first.click()
        page.locator(".gman__models button").first.click()
        page.get_by_role("radio", name="局部重繪").click()
        page.locator(".gslot__card").first.click()
        page.locator(".gpick__tabs button").filter(has_text="訓練素材").click()
        page.get_by_role("button", name="sample.png", exact=True).dblclick()
        edit = page.get_by_role("button", name="繪製遮罩", exact=True)
        edit.click()
        dialog = page.locator("dialog.mask-tool")
        check_exit(dialog, lambda: page.keyboard.press("Escape"))
        edit.click()
        canvas = dialog.locator("canvas")
        canvas.click()
        save = dialog.get_by_role("button", name="套用遮罩")
        save.click()
        expect(dialog.get_by_role("alert")).to_contain_text("test upload failure")
        check_exit(dialog, lambda: save.evaluate("b => { b.click(); b.click() }"))
        expect(page.locator(".gslot__card").first).to_have_attribute("aria-label", re.compile("inpaint-mask"))
        assert calls.count("upload") == 2
        page.emulate_media(reduced_motion="reduce")
        edit.click()
        assert dialog.evaluate("""d => {
            d.dispatchEvent(new Event('cancel', {cancelable:true}));
            return !d.open;
        }""")
        expect(edit).to_be_focused()
        browser.close()
    print("Passed: shared modal exits, focus, result delivery and write retries")


if __name__ == "__main__":
    main()
