"""Check cold image requests in the packaged desktop asset hub and grids."""
import mimetypes
import os
import re
from io import BytesIO
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from PIL import Image
from playwright.sync_api import expect, sync_playwright


DIST = Path(__file__).resolve().parents[1] / "desktop/ui/dist"
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"


def check_preview_bundle():
    def reachable(entry):
        assets = DIST / "assets"
        pending = re.findall(r'assets/([\w.-]+\.js)', (DIST / entry).read_text("utf8"))
        seen = set()
        while pending:
            name = pending.pop()
            if name in seen:
                continue
            seen.add(name)
            source = (assets / name).read_text("utf8")
            yield source
            pending.extend(dep for dep in re.findall(r'([\w.-]+\.js)[\x22\x27\x60]', source)
                           if dep not in seen and (assets / dep).is_file())

    for entry, preview in (("index.html", False), ("prototype.html", True)):
        sources = list(reachable(entry))
        for marker in ("food stalls", "unknown_char_e12.safetensors", "veil_songstress, 1girl, solo, wavy teal hair"):
            assert any(marker in js for js in sources) == preview, (entry, marker)


def jpeg(size):
    buffer = BytesIO()
    Image.new("RGB", size, "#778899").save(buffer, format="JPEG")
    return buffer.getvalue()


def check_sweep(page, side, returning):
    moving = page.locator(f".ahub__tile.{side}.is-moving")
    # 圖片複本可能等子頁清單讀完才建立
    expect(page.locator(".assets__fly > *").first).to_be_attached()
    result = moving.evaluate("""async tile => {
        const hub = tile.parentElement, wall = tile.querySelector('.ahub__wall')
        const view = document.querySelector('.assets__view'), fly = document.querySelector('.assets__fly')
        const body = view.querySelector('.ao__scroll, .rg-content'), bar = view.querySelector('.ao__bar, .rg-tools')
        const animations = [hub, view, fly].flatMap(el => el.getAnimations({subtree: true}))
        const duration = animations[0].effect.getTiming().duration
        animations.forEach(a => a.pause())
        await Promise.all(animations.map(a => a.ready))
        const seek = position => animations.forEach(a => a.currentTime = position * duration)
        const frames = [0, .15, .85, .98].map(position => {
            seek(position)
            const w = wall.getBoundingClientRect(), h = hub.getBoundingClientRect()
            return {clip: getComputedStyle(tile).clipPath, opacity: Number(getComputedStyle(hub).opacity),
                view: Number(getComputedStyle(body).opacity), bar: getComputedStyle(bar).clipPath,
                fixed: Math.abs(w.left - h.left) < 1 && Math.abs(w.top - h.top) < 1 &&
                    Math.abs(w.width - h.width) < 1 && Math.abs(w.height - h.height) < 1}
        })
        // 子頁的圖先藏起來等複本飛到，複本落定後換成子頁的圖：起飛時有圖在等，結束前全部現身
        const back = animations[0].effect.getComputedTiming().direction === 'reverse'
        const images = [...view.querySelectorAll('[data-asset-id], .rg-grid img')]
        const waiting = position => { seek(back ? 1 - position : position); return images.filter(el => Number(getComputedStyle(el).opacity) === 0).length }
        const landed = {waiting: waiting(.4), left: waiting(.95)}
        animations.forEach(a => a.play())
        return {frames, landed, clones: fly.children.length, cells: wall.children.length}
    }""")
    frames = result["frames"]
    # 返回是倒放：取樣點由收回後往展開前排，反過來即可沿用同一組檢查
    start, middle, end, last = frames[::-1] if returning else frames
    full = "polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)"
    # 圖牆始終鋪滿首頁且不縮放，展開只擴大區塊的裁切範圍
    assert all(frame["fixed"] for frame in frames)
    assert start["clip"] != full and start["opacity"] == 1 and start["view"] == 0
    assert middle["clip"] not in (start["clip"], full)
    # 背景圖複製成飛行層，飛到子頁同一張圖的圖格上，之後由子頁清單接手
    assert result["clones"] == result["cells"] == 48
    # 測試資料的圖庫目錄是空的，只有產出與訓練素材有圖可以歸位
    if side in ("outputs", "training"):
        assert result["landed"]["waiting"] > 0, result
    assert result["landed"]["left"] == 0, result
    # 圖格框與名稱先浮現成空位，圖片飛進來才換成子頁的圖
    assert end["clip"] == full and end["opacity"] == 0 and end["view"] == 1
    # 工具列像窗簾由上往下展開
    assert start["bar"] == "inset(0px 0px 100%)" and last["bar"] in ("inset(0px)", "none")
    assert last["clip"] == full and last["view"] == 1
    expect(page.locator(".is-moving.ahub__tile")).to_have_count(0)
    expect(page.locator(".assets__fly")).to_have_count(0)


def check_cull(page, records):
    launch = page.locator(".ao__cull")
    strip = page.locator(".cm__strip button")
    expect(launch.locator("b")).to_have_text("30")
    launch.click()
    expect(strip).to_have_count(30)
    expect(page.locator(".cm__tally .is-keep b")).to_have_text("2")
    expect(page.locator(".cm__tally .is-trash b")).to_have_text("1")
    expect(page.locator(".cm__tally .is-new b")).to_have_text("27")
    expect(page.locator(".cm__strip .is-on")).to_have_attribute("aria-label", "output-0.jpg")
    expect(strip.first.locator("img")).to_have_js_property("naturalWidth", 400)
    expect(strip.last.locator("img")).to_have_count(0)
    strip.last.click()
    expect(strip.last.locator("img")).to_have_js_property("naturalWidth", 400)
    page.keyboard.press("Escape")
    keep = page.locator(".ao__row--facets .tchip.is-keep")
    keep.click()
    expect(launch.locator("b")).to_have_text("2")
    launch.click()
    expect(strip).to_have_count(2)
    expect(page.locator(".cm__finished")).to_have_count(0)
    page.keyboard.press("x")
    expect(page.locator(".cm__tally .is-keep b")).to_have_text("1")
    expect(strip).to_have_count(2)
    page.locator(".cm__top .btn--solid").click()
    expect(launch.locator("b")).to_have_text("1")
    keep.click()
    page.locator(".otile__open").first.click()
    page.locator(".ao__batchbtns button").first.click()
    expect(strip).to_have_count(4)
    page.locator(".sub__back").click()
    expect(page.locator(".cm")).to_have_count(0)
    page.evaluate("location.hash = '#/assets/outputs/cull'")
    expect(strip).to_have_count(30)
    page.reload()
    expect(strip).to_have_count(30)
    expect(page.locator(".cm__tally .is-keep b")).to_have_text("1")
    # 模擬其他分頁永久刪掉目前圖之前的圖，以及整份清單被移除。
    old = records.copy()
    strip.nth(2).click()
    records[:] = [r for r in records if r["id"] != "output-0"]
    page.evaluate("window.dispatchEvent(new Event('studio-refresh'))")
    expect(strip).to_have_count(29)
    expect(strip.nth(1)).to_have_attribute("aria-current", "true")
    expect(strip.nth(1)).to_have_attribute("aria-label", "output-2.jpg")
    records[:] = [r for r in records if not r["data"].get("job")]
    page.evaluate("window.dispatchEvent(new Event('studio-refresh'))")
    expect(page.locator(".cm")).to_have_count(0)
    expect(launch).to_be_disabled()
    page.evaluate("location.hash = '#/assets/outputs/cull'")
    page.wait_for_url("**/#/assets/outputs")
    records[:] = old
    page.evaluate("window.dispatchEvent(new Event('studio-refresh'))")
    expect(launch.locator("b")).to_have_text("30")
    print("PASS cull all statuses, lazy thumbnails, keep-only, stable selection, batch, direct URL and deletion")


def main():
    original, thumbnail = jpeg((1920, 1080)), jpeg((400, 225))
    records = [dict(id="character", kind="character", character="", created=1, status="", data={"name": "Fixture"})]
    for i in range(30):
        records.append(dict(id=f"output-{i}", kind="image", character="character", created=2, status="new",
                            data=dict(name=f"output-{i}.jpg", job="first" if i < 4 else "batch", thumb=f"thumbs/{i}.jpg",
                                      cull="keep" if i in (0, 2) else "trash" if i == 3 else "new",
                                      width=1920, height=1080)))
    for key in ("training", "legacy", "missing"):
        data = dict(name=key, width=1920, height=1080, source="Official")
        if key != "legacy":
            data["thumb"] = key + ".jpg"
        records.append(dict(id=key, kind="image", character="character", created=1, status="new", data=data))
    for kind, prefix in (("pose", "pose:"), ("outfit", "anime:")):
        records.append(dict(id=kind, kind="reference", character="", created=1, status="new",
                            data=dict(source=kind, thumb=kind + ".jpg", galleryKeys=[prefix + "1"])))
    requests, record_queries, heartbeats = [], [], []

    def respond(route):
        url = urlsplit(route.request.url)
        if url.path.startswith("/files/"):
            key = url.path.split("/")[-1]
            small = parse_qs(url.query).get("field") == ["thumb"]
            requests.append((key, small))
            if small and key == "missing":
                return route.fulfill(status=404)
            return route.fulfill(body=thumbnail if small else original, content_type="image/jpeg")
        if url.path == "/api/records":
            params = parse_qs(url.query)
            record_queries.append(params)
            return route.fulfill(json=[] if params.get("scope") == ["activeJobs"] else records)
        if url.path == "/api/desktop":
            op = route.request.post_data_json["op"]
            if op == "cullBatch":
                change = route.request.post_data_json
                result = []
                for item in change["items"]:
                    data = next(r for r in records if r["id"] == item["id"])["data"]
                    assert item["version"] == data.get("cullVersion", "")
                    data.update(cull=change["state"], cullVersion="fixture-version")
                    result.append(dict(id=item["id"], status="saved", version=data["cullVersion"]))
                return route.fulfill(json={"result": result})
            return route.fulfill(json={"result": {} if op in ("state", "hardware") else []})
        if url.path.startswith("/desktop/"):
            file = DIST / (url.path.removeprefix("/desktop/") or "index.html")
            return route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        return route.fulfill(status=404)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=EDGE, headless=True)
        page = browser.new_page(viewport={"width":1440, "height":960}, reduced_motion="reduce")
        page.route("**/*", respond)
        page.route_web_socket("**/events", lambda ws: heartbeats.append(ws))
        page.goto("http://localhost:19490/desktop/#/assets")
        hub = page.locator(".ahub__tile.outputs")
        expect(hub.locator(".ahub__wall > *")).to_have_count(48)
        page.wait_for_load_state("networkidle")
        before = list(record_queries)
        for _ in range(3):
            heartbeats[0].send('{"active":0}')
        # The subsequent active heartbeat is an ordering barrier for the idle frames.
        with page.expect_response(lambda response: "scope=activeJobs" in response.url):
            heartbeats[0].send('{"active":1}')
        assert record_queries[:-1] == before and record_queries[-1]["scope"] == ["activeJobs"], record_queries
        print("PASS idle heartbeats read no records and active heartbeats read only active jobs")
        hub_requests = {item for item in requests if item[0].startswith("output-")}
        # 滑過區塊時才載入裁切範圍外的圖，展開前整面就緒
        hub.locator(".ahub__go").hover()
        page.wait_for_load_state("networkidle")
        primed = {item for item in requests if item[0].startswith("output-")}
        assert len(primed) == 30 and all(small for _, small in primed)
        hub.locator(".ahub__go").click()
        tiles = page.locator(".output-wall .otile__open")
        expect(tiles).to_have_count(30)
        expect(page.locator(".ahub")).to_be_hidden()
        for tile in tiles.all():
            tile.scroll_into_view_if_needed()
            expect(tile.locator("img")).to_have_js_property("complete", True)
        grid_requests = {item for item in requests if item[0].startswith("output-")}
        print(f"Originals requested: hub {sum(not small for _, small in hub_requests)}/{len(hub_requests)} visible, "
              f"through grid {sum(not small for _, small in grid_requests)}/30")
        assert 0 < len(hub_requests) < 30 and all(small for _, small in hub_requests)
        assert len(grid_requests) == 30 and all(small for _, small in grid_requests)
        expect(tiles.last.locator("img")).to_have_js_property("naturalWidth", 400)
        # 第一下選取並打開右側資訊欄，第二下才放大檢視
        tiles.last.click()
        expect(page.locator(".ao__panelbody")).to_be_visible()
        expect(page.locator("dialog.output-viewer[open]")).to_have_count(0)
        tiles.last.click()
        expect(page.locator("dialog.output-viewer[open] img")).to_have_js_property("naturalWidth", 1920)
        assert {key for key, small in requests if key.startswith("output-") and not small} == {"output-29"}
        page.keyboard.press("Escape")
        check_cull(page, records)
        page.evaluate("location.hash = '#/assets/training'")
        for key, width in (("training", 400), ("legacy", 1920), ("missing", 1920)):
            tile = page.locator(".ttile").get_by_role("button", name=key, exact=True)
            expect(tile.locator("img")).to_have_js_property("naturalWidth", width)
        page.locator(".sub__back").click()
        expect(page.locator(".assets__view")).to_have_count(0)
        page.emulate_media(reduced_motion="no-preference")
        for side in ("outputs", "training", "poses", "outfits"):
            entry = page.locator(f".ahub__tile.{side}")
            expect(entry.locator("img").first).to_have_js_property("naturalWidth", 400)
            entry.locator(".ahub__go").click()
            check_sweep(page, side, False)
            expect(page.locator(".assets__view")).to_be_visible()
            if side == "poses":
                page.go_back()
            elif side == "training":
                page.keyboard.press("Escape")
            else:
                page.locator(".sub__back").click()
            check_sweep(page, side, True)
            expect(page.locator(".assets__view")).to_have_count(0)
            expect(entry).to_be_enabled()
        page.locator(".ahub__tile.outputs .ahub__go").click()
        page.locator(".sub__back").click()
        expect(page.locator(".assets__view")).to_have_count(0)
        expect(page.locator(".ahub[inert]")).to_have_count(0)
        preview = browser.new_page(reduced_motion="reduce")
        api_calls = []
        def preview_file(route):
            path = urlsplit(route.request.url).path
            if path.startswith("/api/"):
                api_calls.append(path)
                return route.fulfill(status=503)
            file = DIST / path.lstrip("/")
            if file.is_file():
                return route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
            return route.fulfill(status=404)
        preview.route("**/*", preview_file)
        preview.goto("http://localhost:19490/index.html?preview=1#/assets")
        preview.wait_for_url("**/prototype.html?preview=1#/assets")
        expect(preview.locator(".ahub__tile.outputs")).to_be_visible()
        assert not api_calls, api_calls
        print("PASS packaged design preview preserves its route and opens offline")
        browser.close()
    print("Passed: asset image loading and all four hub transitions in both directions")


if __name__ == "__main__":
    check_preview_bundle()
    main()
