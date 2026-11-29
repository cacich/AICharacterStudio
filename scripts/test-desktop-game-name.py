"""Check free-text work title suggestions in the desktop character autofill dialog."""
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "desktop/ui/dist"
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"


def respond(route):
    path = urlsplit(route.request.url).path
    if path == "/api/records":
        return route.fulfill(json=[dict(id="fixture", kind="character", character="", created=1,
                                        status="", data=dict(name="Fixture", game="Known Title", trigger="fixture"))])
    if path == "/api/desktop":
        op = route.request.post_data_json["op"]
        return route.fulfill(json={"result": {} if op in ("state", "hardware") else []})
    if path.startswith("/desktop/"):
        file = DIST / (path.removeprefix("/desktop/") or "index.html")
        return route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
    return route.fulfill(status=404)


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=EDGE, headless=True)
        page = browser.new_page(reduced_motion="reduce")
        page.route("**/*", respond)
        page.goto("http://localhost:19490/desktop/#/characters/fixture")
        expect(page.get_by_role("combobox", name="作品名稱", exact=True)).to_have_value("Known Title")
        page.locator(".chrf__autofill").click()
        box = page.get_by_role("dialog").get_by_role("combobox", name="作品名稱", exact=True)
        field = box.locator("..")
        menu = field.locator("[role=listbox]")

        box.fill("新動畫")
        expect(menu).to_be_hidden()
        expect(box).to_have_attribute("aria-expanded", "false")
        box.press("Tab")
        expect(box).to_have_value("新動畫")

        box.fill("Kno")
        expect(menu.get_by_role("option", name="Known Title")).to_be_visible()
        box.fill("unknown")
        expect(menu).to_be_hidden()
        field.locator(".usel__arrow").click()
        menu.get_by_role("option", name="Known Title").click()
        expect(box).to_have_value("Known Title")
        expect(menu).to_be_hidden()

        box.fill("Kno")
        box.press("ArrowDown")
        box.press("Enter")
        expect(box).to_have_value("Known Title")
        expect(menu).to_be_hidden()
        browser.close()
    print("Desktop work title suggestions passed")


if __name__ == "__main__":
    main()
