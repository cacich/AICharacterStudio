"""Exercise outfit editing and the character-to-recipe handoff with an isolated catalog."""
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


DIST = Path(__file__).resolve().parents[1] / "desktop/ui/dist"
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"
URL = "http://localhost:19490/desktop/#/characters/fixture"


def main():
    profile = dict(game="Fixture", name="Test", trigger="fixture", core="green eyes")
    record = dict(id="fixture", kind="character", character="fixture", status="", created=1, data=profile)
    guest = dict(record, id="guest", character="guest", data=dict(game="Fixture", name="Guest", trigger="guest",
                 core="silver hair", outfitPresets={"selected": "vest", "options": [
                     {"id": "vest", "name": "背心", "prompt": "linen vest"}]}))

    def respond(route):
        path = urlsplit(route.request.url).path
        if path == "/api/records":
            return route.fulfill(json=[record, guest])
        if path == "/api/character":
            fields = route.request.post_data_json.copy()
            assert fields.pop("id") == record["id"]
            for key, old in fields.pop("expectedFields").items():
                assert profile.get(key) == old
            profile.update(fields)
            return route.fulfill(json={"result": record["id"]})
        if path == "/api/desktop":
            op = route.request.post_data_json["op"]
            return route.fulfill(json={"result": {} if op in ("state", "hardware") else []})
        if path.startswith("/desktop/"):
            file = DIST / (path.removeprefix("/desktop/") or "index.html")
            return route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        return route.fulfill(status=404)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=EDGE, headless=True)
        page = browser.new_page(reduced_motion="reduce")
        page.route("**/*", respond)
        page.goto(URL)
        selected = page.locator('button[aria-haspopup="listbox"][aria-label="目前造型"]')
        save = page.get_by_role("button", name="儲存角色", exact=True)
        expect(selected).to_have_text("不指定造型")
        for label, prompt in [("制服", "black uniform"), ("外套", "red coat")]:
            page.get_by_role("button", name="新增造型").click()
            save.click()
            expect(page.get_by_role("status").filter(has_text="請填寫造型名稱與提示詞")).to_be_visible()
            page.get_by_role("textbox", name="造型名稱").fill(label)
            page.get_by_role("textbox", name="造型提示詞").fill(prompt)
            save.click()
            expect(save).to_be_disabled()
        page.reload()
        expect(selected).to_have_text("外套")
        page.get_by_role("button", name="移除這個造型").click()
        expect(selected).to_have_text("不指定造型")
        page.get_by_role("button", name="復原", exact=True).click()
        expect(selected).to_have_text("外套")
        selected.focus()
        selected.press("Enter")
        page.get_by_role("option", name="制服", exact=True).click()
        page.get_by_role("button", name="用這個角色生成").click()
        page.get_by_role("group", name="製作方式").get_by_role("button", name="手動配方").click()
        expect(page.locator(".gman__positive")).to_have_value("green eyes\nblack uniform")
        assert profile["core"] == "green eyes"
        field = page.locator(".gman__positive")
        field.fill(field.input_value() + "\nreading at a desk")
        ways = page.get_by_role("group", name="製作方式")
        ways.get_by_role("button", name="AI 協作").click()
        dialog = page.locator(".gtask")
        for action in ("取消", "套用"):
            page.locator(".gnew .gsum").click()
            picker = dialog.get_by_role("button", name="Test · 目前造型")
            expect(picker).to_have_text("制服")
            picker.click()
            page.get_by_role("option", name="外套", exact=True).click()
            if action == "套用":
                dialog.locator(".gtask__add").click()
                page.locator(".gchar").get_by_text("Guest", exact=True).first.click()
                expect(dialog.get_by_role("button", name="Guest · 目前造型")).to_have_text("背心")
            dialog.get_by_role("button", name=action, exact=True).click()
            expect(dialog).to_be_hidden()
        ways.get_by_role("button", name="手動配方").click()
        expect(field).to_have_value("green eyes\nred coat\nreading at a desk\nsilver hair\nlinen vest")
        manual = page.locator(".gman__member").get_by_role("button", name="Test · 目前造型")
        expect(manual).to_have_text("外套")
        manual.click()
        page.get_by_role("option", name="不指定造型", exact=True).click()
        expect(field).to_have_value("green eyes\nreading at a desk\nsilver hair\nlinen vest")
        page.goto(URL)
        page.reload()
        expect(selected).to_have_text("制服")
        browser.close()
    print("Character outfit creation, validation, undo, persistence and recipe handoff passed.")


if __name__ == "__main__":
    main()
