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


def check_rail(page):
    page.set_viewport_size({"width": 2560, "height": 1353})
    page.emulate_media(reduced_motion="reduce")
    visible = page.locator(".chrs:not([inert])")
    prev, following = page.locator(".chrr .rail-nav--prev"), page.locator(".chrr .rail-nav--next")
    expect(visible.first).to_have_css("width", "208px")
    expect(visible.first).to_have_attribute("data-chr", "c0")
    assert 1 < visible.count() < 17
    assert visible.count() < page.locator(".chrs__art").count() < 35
    assert page.locator(".chrr__rail").evaluate("""e => {
        const frames = [...e.querySelectorAll('.chrs__art')].map(a => a.parentElement.getBoundingClientRect())
        return getComputedStyle(e).maskImage.includes('linear-gradient')
            && frames.some(r => r.left < 0) && frames.some(r => r.right > innerWidth)
    }""")
    page.mouse.move(2559, 650)
    expect(visible.first).to_have_attribute("data-chr", "c2")
    page.mouse.move(1280, 650)
    page.wait_for_timeout(560)
    expect(visible.first).to_have_attribute("data-chr", "c2")
    page.mouse.move(0, 650)
    expect(visible.first).to_have_attribute("data-chr", "c0")
    page.mouse.move(60, 80)
    prev.click()
    expect(visible.first).to_have_attribute("data-chr", "c34")
    expect(visible.nth(1)).to_have_attribute("data-chr", "c0")
    following.click()
    expect(visible.first).to_have_attribute("data-chr", "c0")
    visible.nth(2).locator(".chrs__open").hover()
    expect(visible.nth(2)).to_have_css("width", "400px")
    expect(visible.first).to_have_css("width", "208px")
    page.keyboard.press("ArrowLeft")
    expect(visible.first.locator(".chrs__open")).to_be_focused()
    expect(visible.first).to_have_attribute("data-chr", "c34")
    assert visible.evaluate_all("els => els.filter(e => e.offsetWidth > 208).length") == 1
    page.keyboard.press("ArrowRight")
    expect(page.locator('[data-chr="c0"] .chrs__open')).to_be_focused()
    page.mouse.wheel(0, 100)
    expect(visible.first).to_have_attribute("data-chr", "c0")
    page.mouse.wheel(-100, 0)
    expect(visible.first).to_have_attribute("data-chr", "c34")
    page.mouse.move(1250, 650)
    page.mouse.down()
    page.mouse.move(1032, 650, steps=6)
    page.mouse.up()
    expect(visible.first).to_have_attribute("data-chr", "c0")
    expect(page.locator(".chrf")).to_have_count(0)
    page.mouse.move(5, 5)
    page.emulate_media(reduced_motion="no-preference")
    prev.click()
    expect(page.locator(".chrr__rail.is-moving")).to_have_count(0)
    expect(visible.first).to_have_attribute("data-chr", "c34")
    visible.first.locator(".chrs__open").click()
    expect(page.locator(".chrr")).to_be_hidden()
    page.keyboard.press("Escape")
    expect(page.locator(".chrr:not([inert])")).to_be_visible()
    expect(visible.first).to_have_attribute("data-chr", "c34")
    assert len(set(page.locator(".chrs").evaluate_all("els => els.map(e => e.dataset.chr)"))) == 35
    page.set_viewport_size({"width": 880, "height": 850})
    print("PASS fixed portrait widths, looping buttons, keyboard, wheel, drag and file return")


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
        check_rail(page)
        assert 0 < page.locator(".chrr__track button:visible").count() < 35
        order = quick.all_text_contents()
        quick.nth(2).click()
        expect(result).to_have_count(1)
        expect(page.locator(".chrr__mid .rail-nav")).to_have_count(0)
        expect(result).to_have_css("width", "144px")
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
