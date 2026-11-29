"""Exercise the desktop roster filters against isolated character records."""
import mimetypes
import os
import time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "desktop/ui/dist"
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"
now = int(time.time())
records = [
    dict(id=f"c{i}", kind="character", character="", status="", created=now - i * 86400,
         data=dict(name=f"Character {i}", game=f"Work {i:02}", trigger=f"fixture_{i}",
                   tags="long" if i % 2 else "short", favorite=i == 2))
    for i in range(35)
]
records.extend([
    dict(id="asset", kind="image", character="c2", status="Approved", created=now,
         data=dict(name="fixture.png", source="Official", width=256, height=256)),
    dict(id="version", kind="model", character="c2", status="", created=now, data=dict(name="fixture")),
])


def respond(route):
    path = urlsplit(route.request.url).path
    if path == "/api/records":
        return route.fulfill(json=records)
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
        page = browser.new_page(viewport={"width": 880, "height": 850}, reduced_motion="no-preference")
        page.route("**/*", respond)
        page.goto("http://localhost:19490/desktop/#/characters")
        quick = page.locator(".chrr__track button")
        result = page.locator(".chrs:not(.is-out)")
        all_works = page.locator('[aria-controls="chrr-works"]')
        more = page.locator('[aria-controls="chrr-more"]')
        advanced = page.locator("#chrr-more")
        expect(result).to_have_count(35)
        assert 0 < page.locator(".chrr__track button:visible").count() < 35
        order = quick.all_text_contents()
        quick.nth(2).click()
        expect(result).to_have_count(1)
        all_works.click()
        works = page.locator("#chrr-works")
        works.get_by_role("searchbox").fill("Work 34")
        works.get_by_role("button", name="Work 34", exact=False).click()
        expect(result).to_have_count(2)
        assert quick.all_text_contents() == order
        works.get_by_role("button", name="清除作品選取").click()
        expect(result).to_have_count(35)
        all_works.click()

        # Sample actual layout while the drawer and the portrait rail move together.
        page.wait_for_function("document.querySelector('#chrr-works').offsetHeight === 0")
        heights = page.evaluate("""async () => {
            const el = document.querySelector('#chrr-more'), button = document.querySelector('[aria-controls="chrr-more"]');
            const rail = document.querySelector('.chrr__rail'), frame = () => new Promise(requestAnimationFrame);
            const measure = () => [el.offsetHeight, rail.offsetTop + rail.parentElement.offsetTop];
            const positions = [measure()];
            for (const time of [180, 130]) {
                button.click(); await frame(); await frame();
                const animations = el.getAnimations();
                if (!animations.some(a => a.transitionProperty === 'grid-template-rows')) throw Error('Missing height transition');
                for (const a of animations) { a.pause(); a.currentTime = time; }
                positions.push(measure());
                for (const a of animations) a.finish();
                await frame(); positions.push(measure());
            }
            return positions;
        }""")
        start, opening, opened, closing, closed = heights
        for axis in (0, 1):
            assert start[axis] < opening[axis] < opened[axis] and opened[axis] > closing[axis] > closed[axis], heights
            assert start[axis] == closed[axis], heights

        more.click()
        for label in ("只看收藏", "有訓練素材", "有 LoRA 版本", "近 7 天"):
            advanced.get_by_role("button", name=label).click()
            expect(result).to_have_count(1)
        advanced.get_by_placeholder("搜尋標籤").fill("long")
        advanced.get_by_role("button", name="long", exact=False).click()
        expect(result).to_have_count(0)
        page.keyboard.press("Escape")
        expect(more).to_be_focused()
        expect(more).to_contain_text("5")
        expect(result).to_have_count(0)
        page.get_by_role("button", name="清除篩選", exact=True).click()
        expect(result).to_have_count(35)
        more.click()
        advanced.get_by_placeholder("搜尋名稱、作品、Trigger、標籤").fill("fixture_34")
        expect(result).to_have_count(1)
        advanced.get_by_role("button", name="近 30 天").click()
        expect(result).to_have_count(0)
        advanced.get_by_role("button", name="清除進階條件").click()
        expect(result).to_have_count(35)
        page.set_viewport_size({"width": 360, "height": 640})
        page.emulate_media(reduced_motion="reduce")
        expect(page.locator("html")).to_have_attribute("data-motion", "reduced")
        more.click()
        expect(more).to_have_attribute("aria-expanded", "false")
        assert more.bounding_box()["x"] + more.bounding_box()["width"] <= 360
        expect(advanced).to_have_css("height", "0px")
        assert advanced.evaluate("e => e.inert")
        browser.close()
    print("Desktop roster filters passed")


if __name__ == "__main__":
    main()
