"""Repeatable, isolated Edge measurements. All records, media and writes are fixtures."""
import argparse
from collections import Counter
from io import BytesIO
import json
import mimetypes
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from PIL import Image
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "http://127.0.0.1:19561"


def jpeg(size):
    output = BytesIO()
    Image.new("RGB", size, "#768495").save(output, format="JPEG")
    return output.getvalue()


class Fixture:
    def __init__(self, dist, size, training=False):
        self.dist = dist
        self.media = {"thumb": jpeg((400, 225)), "original": jpeg((2304, 1296))}
        self.requests = Counter()
        self.changes = []
        self.fail_next = None
        self.records = {"fixture": dict(id="fixture", kind="character", character="", created=1, status="",
                                         data={"name": "Fixture"})}
        for i in range(size):
            key = f"image-{i}"
            data = dict(name=key + ".jpg", thumb=key + ".jpg", width=2304, height=1296, source="Official")
            if not training:
                data.update(job=f"batch-{i // 8}", cull="keep" if i % 5 == 4 else "new",
                            parameters=dict(prompt="garden, " * 100, seed=i, model="anima",
                                            workflowLabel=f"flow-{i // 8 % 12}",
                                            loras=[dict(name=f"weight-{i // 8 % 31}")]))
            self.records[key] = dict(id=key, kind="image", character="fixture", created=size + 2 - i,
                                     status="Pending Review", data=data)

    def mark(self, item, state):
        record = self.records[item["id"]]
        data = record["data"]
        if item.get("version", "") != data.get("cullVersion", "") or item.get("character", "fixture") != record["character"]:
            return {"id": record["id"], "status": "conflict"}
        self.changes.append(record["id"])
        data.update(cull=state, cullVersion=str(len(self.changes)))
        return {"id": record["id"], "status": "saved", "version": data["cullVersion"]}

    def respond(self, route):
        url = urlsplit(route.request.url)
        params = parse_qs(url.query)
        if url.path.startswith("/desktop/"):
            file = (self.dist / (url.path.removeprefix("/desktop/") or "index.html")).resolve()
            if file.is_file() and file.is_relative_to(self.dist):
                return route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        if url.path.startswith("/files/"):
            field = params.get("field", ["original"])[0]
            self.requests[field] += 1
            if field == "original" and self.fail_next == "original":
                self.fail_next = None
                return route.fulfill(status=404, body="missing fixture")
            if field == "log":
                return route.fulfill(body="fixture console", content_type="text/plain")
            return route.fulfill(body=self.media.get(field, self.media["original"]), content_type="image/jpeg")
        if url.path == "/api/records":
            if params.get("scope") == ["job"]:
                self.requests["job"] += 1
                if self.fail_next == "job":
                    self.fail_next = None
                    return route.fulfill(status=503, body="temporary failure")
                job = self.records[params["id"][0]]
                data = {k: v for k, v in job["data"].items() if k != "_catalogSummary"}
                return route.fulfill(json=[dict(job, data=dict(data, prompt="fixture garden", negative="haze"))])
            if params.get("scope") == ["activeJobs"]:
                return route.fulfill(json=[])
            self.requests["records"] += 1
            reset = "since" not in params
            since = int(params.get("since", ["0"])[0])
            ids = self.records if reset else dict.fromkeys(self.changes[since:])
            return route.fulfill(json=dict(cursor=str(len(self.changes)), reset=reset,
                                           deleted=[key for key in ids if key not in self.records],
                                           records=[self.records[key] for key in ids if key in self.records]))
        if url.path == "/api/character":
            data = route.request.post_data_json
            self.requests["character"] += 1
            profile = self.records["fixture"]["data"]
            for key, expected in data.get("expectedFields", {}).items():
                assert profile.get(key) == expected
            profile.update({key: value for key, value in data.items() if key not in ("id", "expectedFields")})
            self.changes.append("fixture")
            return route.fulfill(json={"result": "fixture"})
        if url.path in ("/api/desktop", "/api/review"):
            payload = route.request.post_data_json
            op = payload.get("op", "review")
            self.requests[op] += 1
            if op == self.fail_next:
                self.fail_next = None
                return route.fulfill(status=503, body="temporary failure")
            result = {} if op in ("state", "hardware", "catalogVersions") else []
            if op == "cull":
                saved = self.mark(payload, payload["state"])
                if saved["status"] == "conflict":
                    return route.fulfill(status=409, body="conflict")
                result = saved["version"]
            if op == "cullBatch":
                result = [self.mark(item, payload["state"]) for item in payload["items"]]
            if op == "review":
                for key in payload["ids"]:
                    self.changes.append(key)
                    self.records[key]["data"]["favorite"] = payload["favorite"]
                result = payload["ids"]
            return route.fulfill(json={"result": result})
        return route.fulfill(status=404)


PROBE = """
window.longTasks = []
new PerformanceObserver(list => {
  for (const entry of list.getEntries()) window.longTasks.push(entry.duration)
}).observe({type: 'longtask', buffered:true})
const raf = () => new Promise(requestAnimationFrame)
window.measure = async (selector, action, count, pause) => {
  const times = []
  const start = longTasks.length
  for (let i=0;i<count;i++) {
    await raf()
    const before = performance.now()
    const node = document.querySelector(selector)
    if (action === 'scroll') node.scrollTop += 125
    else if (action === 'click') node.click()
    else window.dispatchEvent(new KeyboardEvent('keydown', { key: action, bubbles:true, cancelable:true }))
    await raf()
    times.push(performance.now()-before)
    if (pause) await new Promise(done=>setTimeout(done,pause))
  }
  await new Promise(done=>setTimeout(done,250))
  const sorted = times.sort((a,b)=>a-b)
  const nth = p=>+sorted[Math.ceil(p*count)-1].toFixed(1)
  return { p50: nth(.5), p95: nth(.95), max: nth(1), long: longTasks.length - start }
}

// Track consecutive animation frames separately from input-to-callback latency.
// Check only visible cells so the measurement doesn't scan a 5,000-node baseline every frame.
window.measureGlide = async (step, frames) => {
  const wall = document.querySelector('.ao__scroll')
  const grid = wall.querySelector('.otile').parentElement
  const stride = grid.firstElementChild.getBoundingClientRect().height + (parseFloat(getComputedStyle(grid).rowGap) || 0)
  const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
  const viewport = wall.getBoundingClientRect()
  const paddingTop = parseFloat(getComputedStyle(wall).paddingTop) || 0
  const paddingBottom = parseFloat(getComputedStyle(wall).paddingBottom) || 0
  const start = longTasks.length
  let missing = 0, viewed = 0, gaps = 0
  const ticks = []
  for (let i = 0; i < frames; i++) {
    ticks.push(await raf())
    const top = grid.firstElementChild.getBoundingClientRect().top
    // Padding above the first and below the last content row isn't an unrendered row.
    const head = Math.max(0, paddingTop - wall.scrollTop)
    const tail = Math.max(0, paddingBottom - (wall.scrollHeight - wall.clientHeight - wall.scrollTop))
    const low = Math.floor((viewport.top + head - top + .1) / stride)
    const high = Math.ceil((viewport.bottom - tail - top - .1) / stride)
    const cells = grid.children
    if (low < 0 || high > Math.ceil(cells.length / columns)) gaps++
    for (let j = Math.max(0, low * columns); j < Math.min(cells.length, high * columns); j++) {
      viewed++
      if (!cells[j].querySelector('img')?.naturalWidth) missing++
    }
    if (i + 1 < frames) wall.scrollTop += step
  }
  const times = ticks.slice(1).map((t,i) => t - ticks[i]).sort((a,b)=>a-b)
  return {
    p95: +times[Math.ceil(.95 * times.length) - 1].toFixed(1),
    max: +times.at(-1).toFixed(1), over25: times.filter(t => t >= 25).length,
    missing_pct: +(100 * missing / viewed).toFixed(2), gaps, long: longTasks.length - start,
  }
}
"""


def launch(browser, fixture, route="assets/outputs"):
    page = browser.new_page(viewport={"width": 1600, "height": 960}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script(PROBE)
    page.route("**/*", fixture.respond)
    page.route_web_socket("**/events", lambda ws: None)
    page.goto(f"{ORIGIN}/desktop/#/{route}", wait_until="domcontentloaded")
    return page, errors


def benchmark(browser, dist, size, baseline, training=False):
    fixture = Fixture(dist, size, training)
    page, errors = launch(browser, fixture, "assets/training" if training else "assets/outputs")
    page.wait_for_selector(".otile__open", timeout=60000)
    results = {"images": size, "wall": "training" if training else "outputs",
               "ready_ms": round(page.evaluate("performance.now()"))}
    page.wait_for_timeout(400)
    results.update(nodes=page.locator("*").count(), tiles=page.locator(".otile").count(),
                   first_thumbs=fixture.requests["thumb"], first_originals=fixture.requests["original"])
    if not baseline:
        assert results["tiles"] < 130 and not results["first_originals"], results
    results["scroll"] = page.evaluate("measure('.ao__scroll','scroll',30,0)")
    scroller = page.locator(".ao__scroll")
    if size >= 1000:
        results["glide"] = page.evaluate("measureGlide(125,90)")
        if not baseline:
            assert not results["glide"]["gaps"] and not fixture.requests["original"], results
    scroller.evaluate("el=>el.scrollTop=el.scrollHeight")
    last = page.locator(".otile__open").last
    expect(last).to_have_attribute("aria-label", f"image-{size - 1}.jpg")
    expect(last.locator("img")).to_have_js_property("naturalWidth", 400)
    scroller.evaluate("el=>el.scrollTop=0")
    expect(page.locator(".otile__open").first).to_have_attribute("aria-label", "image-0.jpg")
    if not training:
        results["filter"] = page.evaluate("measure('.ao__row--facets .is-keep','click',6,50)")
        expect(page.locator(".ao__cull b")).to_have_text(str(size))
        results["enter"] = page.evaluate("measure('.ao__cull','click',1,0)")
        expect(page.locator(".cm__tally .is-keep b")).to_have_text(str(size // 5))
        results.update(strip=page.locator(".cm__strip button").count(), cull_nodes=page.locator("*").count())
        results["navigate"] = page.evaluate("measure('.cm','d',30,25)")
        results["mark"] = page.evaluate("measure('.cm','w',20,65)")
        expect(page.locator(".cm__strip .is-on")).to_have_attribute("aria-label", "image-50.jpg")
        expect(page.locator(".cm__tally .is-keep b")).to_have_text(str(size // 5 + 16), timeout=30000)
        if not baseline:
            assert results["strip"] < 80, results
        page.keyboard.press("Escape")
        expect(page.locator(".cm")).to_have_count(0)
    assert not errors, errors
    page.close()
    print(json.dumps(results), flush=True)


def check_marks(browser, dist):
    fixture = Fixture(dist, 500)
    page, errors = launch(browser, fixture)
    expect(page.locator(".ao__cull b")).to_have_text("500")
    page.locator(".otile__open").first.click()
    batch = page.locator(".ao__batchbtns")
    # The other tab saves a mark after this page loaded. Reject only that image.
    fixture.mark({"id": "image-2"}, "keep")
    batch.locator("button").nth(1).click()
    expect(page.locator(".ao__row--facets .is-trash em")).to_have_text("6")
    expect(page.locator(".ao__row--facets .is-keep em")).to_have_text("101")
    expect(page.locator(".mark-status")).to_contain_text("1 張已變更")
    page.locator(".mark-status button").last.click()
    assert fixture.requests["cullBatch"] == 1 and fixture.requests["cull"] == 0
    assert fixture.records["image-2"]["data"]["cull"] == "keep"
    fixture.fail_next = "cullBatch"
    page.locator(".abar--inline button").first.click()
    expect(page.locator(".mark-status")).to_contain_text("6 張標記未儲存")
    page.locator(".mark-status").get_by_text("重試").click()
    expect(page.locator(".ao__row--facets .is-trash em")).to_have_text("0")
    assert fixture.requests["cullBatch"] == 3
    page.locator(".ao__cull").click()
    expect(page.locator(".cm__strip .is-on")).to_have_attribute("data-image-id", "image-0")
    fixture.fail_next = "cullBatch"
    page.keyboard.press("w")
    expect(page.locator(".mark-status")).to_contain_text("1 張標記未儲存")
    expect(page.locator(".cm__strip [data-mark=failed]")).to_have_attribute("data-image-id", "image-0")
    page.keyboard.press("s")
    expect(page.locator(".cm__tally .is-trash b")).to_have_text("1")
    page.locator(".mark-status").get_by_text("查看").click()
    expect(page.locator(".cm__strip .is-on")).to_have_attribute("data-image-id", "image-0")
    page.locator(".mark-status").get_by_text("重試").click()
    expect(page.locator(".cm__tally .is-keep b")).to_have_text("102")
    assert fixture.requests["cullBatch"] == 6 and not fixture.requests["cull"]
    # An old failed request must retain its version on retry.
    fixture.fail_next = "cullBatch"
    page.keyboard.press("s")
    expect(page.locator(".mark-status b")).to_be_visible()
    fixture.mark({"id": "image-0", "version": fixture.records["image-0"]["data"]["cullVersion"]}, "new")
    page.locator(".mark-status").get_by_text("重試").click()
    expect(page.locator(".mark-status")).to_contain_text("1 張已變更")
    expect(page.locator(".cm__tally .is-keep b")).to_have_text("101")
    assert fixture.records["image-0"]["data"]["cull"] == "new"
    page.locator(".mark-status button").last.click()
    strip = page.locator(".cm__strip")
    strip.evaluate("el => el.scrollLeft=el.scrollWidth")
    expect(strip.locator("button").last).to_have_attribute("data-image-id", "image-499")
    strip.locator("button").last.click()
    expect(page.locator(".cm__img")).to_have_attribute("aria-label", "image-499.jpg")
    expect(page.locator(".cm__img img").last).to_have_js_property("naturalWidth", 2304)
    # Deleting a failed mark from another tab must remove the retry entry and stale preview.
    fixture.fail_next = "cullBatch"
    page.keyboard.press("s")
    expect(page.locator(".mark-status")).to_contain_text("1 張標記未儲存")
    del fixture.records["image-499"]
    fixture.changes.append("image-499")
    page.evaluate("window.dispatchEvent(new Event('studio-refresh'))")
    expect(page.locator(".cm__img")).to_have_attribute("aria-label", "image-498.jpg")
    expect(page.locator(".cm__img img").last).to_have_attribute("src", "/files/image-498")
    expect(page.locator(".mark-status")).to_have_count(0)
    page.keyboard.press("Escape")
    expect(page.locator(".cm")).to_have_count(0)
    assert not errors, errors
    page.close()
    print("PASS batch counts, conflict, retry, version, end of strip and deleting a failed mark", flush=True)


def check_previews(browser, dist):
    fixture = Fixture(dist, 500)
    page, errors = launch(browser, fixture)
    page.locator(".ao__cull").click()
    shot = page.locator(".cm__img")
    expect(shot.locator("img")).to_have_count(1)
    expect(shot.locator("img").last).to_have_js_property("naturalWidth", 2304)
    # Burst navigation should not submit every intermediate original for decoding.
    before = fixture.requests["original"]
    page.evaluate("""async () => {
        for (let i=0; i<10; i++) {
            window.dispatchEvent(new KeyboardEvent('keydown', {key:'d',bubbles:true,cancelable:true}))
            await new Promise(requestAnimationFrame)
        }
    }""")
    expect(shot).to_have_attribute("aria-label", "image-10.jpg")
    expect(shot.locator("img").last).to_have_attribute("src", "/files/image-10")
    expect(shot.locator("img").last).to_have_js_property("naturalWidth", 2304)
    expect(shot.locator("img")).to_have_count(1)
    assert fixture.requests["original"] - before <= 3, fixture.requests
    fixture.fail_next = "original"
    page.keyboard.press("d")
    expect(shot.locator("[role=status]")).to_contain_text("無法讀取原圖")
    expect(shot.locator("img")).to_have_attribute("src", "/files/image-11?field=thumb")
    expect(shot.locator("img")).to_have_js_property("naturalWidth", 400)
    shot.click()
    viewer = page.locator(".output-viewer")
    expect(viewer.locator(".zoom-surface img")).to_have_js_property("naturalWidth", 2304)
    fixture.fail_next = "original"
    page.keyboard.press("ArrowRight")
    expect(viewer.locator(".zoom-surface [role=status]")).to_have_text("無法讀取原圖")
    assert "/files/image-12?field=thumb" in viewer.locator(".zoom-surface").evaluate("el=>el.style.backgroundImage")
    page.keyboard.press("ArrowRight")
    expect(viewer.locator(".zoom-surface img")).to_have_attribute("src", "/files/image-13")
    expect(viewer.locator(".zoom-surface img")).to_have_js_property("naturalWidth", 2304)
    expect(viewer.locator(".zoom-surface [role=status]")).to_have_count(0)
    page.keyboard.press("Escape")
    expect(viewer).to_have_count(0)
    expect(shot).to_have_attribute("aria-label", "image-13.jpg")
    assert not errors, errors
    page.close()
    print("PASS fast navigation, missing originals and recovery in the culler and viewer", flush=True)


def check_history(browser, dist):
    fixture = Fixture(dist, 8)
    for i in range(5000):
        key = f"batch-{i}"
        data = dict(_catalogSummary=True, task="generate", mode="text", baseModel="anima",
                    result=["image-0"] if i == 0 else [], seed=321, steps=20, cfg=4,
                    sampler="euler", scheduler="simple", width=832, height=1216,
                    workflowLabel="last row" if i == 4999 else "fixture")
        fixture.records[key] = dict(id=key, kind="job", character="fixture", created=5002-i, status="done", data=data)
    page, errors = launch(browser, fixture, "jobs")
    rows = page.locator(".hist__rows .jrow")
    expect(rows.first).to_be_visible(timeout=20000)
    assert rows.count() < 50 and not fixture.requests["job"]
    fixture.fail_next = "job"
    rows.first.locator(".jrow__main").press("Enter")
    detail = page.locator(".jrow__detail")
    reuse = detail.locator(".jrow__actions button").nth(1)
    expect(reuse).to_be_disabled()
    detail.locator(".jrow__prompt button").click()
    expect(detail.locator(".jrow__prompt")).to_contain_text("fixture garden")
    expect(reuse).to_be_enabled()
    detail.locator(".jrow__actions button").nth(2).click()
    expect(detail.locator(".jrow__log")).to_contain_text("fixture console")
    page.wait_for_function("""() => {
        const [first, second] = document.querySelectorAll('.hist__rows .jrow')
        return Math.abs(first.getBoundingClientRect().bottom - second.getBoundingClientRect().top) < 1
    }""")
    scroll = page.locator(".hist__list")
    scroll.evaluate("el=>el.scrollTop=el.scrollHeight")
    expect(rows.last).to_contain_text("last row")
    assert rows.count() < 50
    scroll.evaluate("el=>el.scrollTop=0")
    expect(detail.locator(".jrow__log")).to_be_in_viewport()
    assert fixture.requests["job"] == 2 and fixture.requests["log"] == 1
    reuse.click()
    page.wait_for_url("**/#/generate")
    page.locator(".rseg").get_by_role("button", name="手動配方").click()
    expect(page.locator(".gman__positive")).to_have_value("fixture garden")
    assert not errors, errors
    page.close()
    print("PASS 5,000 jobs, demand-loaded detail, retry, expanded log, deep scroll and recipe", flush=True)


def check_galleries(browser, dist):
    size = 5000
    fixture = Fixture(dist, size)
    profile = fixture.records["fixture"]["data"]
    profile.update(game="Demo", trigger="demo", portraitId="removed", portraitFocus={"x": .4, "y": .2})
    page, errors = launch(browser, fixture, "characters/fixture")
    warn = page.locator(".chrf__auto")
    expect(warn).to_contain_text("自動立繪")
    assert not fixture.requests["character"]
    warn.locator("button").click()
    grid = page.locator(".chrworks__grid").first
    buttons = grid.locator("button")
    expect(buttons.first).to_have_attribute("aria-label", "image-0.jpg")
    assert buttons.count() < 120 and not fixture.requests["original"]
    scroll = page.locator("#chr-area-works")
    scroll.evaluate("""async el => {
        await document.fonts.ready
        for (let i=0; i<4; i++) await new Promise(requestAnimationFrame)
        el.scrollTop=el.scrollHeight
    }""")
    expect(buttons.last).to_have_attribute("aria-label", f"image-{size-1}.jpg")
    expect(buttons.last).to_be_in_viewport()
    page.set_viewport_size(dict(width=780, height=710))
    page.locator(".chrf").evaluate("""async el => {
        // Switching to a single scroll container also reflows the variable-height rows.
        for (let i=0; i<3; i++) await new Promise(requestAnimationFrame)
        el.scrollTop = el.scrollHeight
    }""")
    expect(buttons.last).to_have_attribute("aria-label", f"image-{size-1}.jpg")
    expect(buttons.last).to_be_in_viewport()
    buttons.last.click()
    viewer = page.locator("dialog.output-viewer")
    expect(viewer).to_have_attribute("aria-label", "image-4999.jpg")
    viewer.locator(".chrworks__portrait").click()
    page.locator("dialog.pframe .btn--solid").click()
    expect(warn).to_have_count(0)
    assert profile["portraitId"] == "image-4999"
    assert not errors, errors
    page.close()
    print("PASS 5,000 character works, wide and narrow windows, missing portrait, viewer and reassign", flush=True)

    fixture = Fixture(dist, size, training=True)
    profile = fixture.records["fixture"]["data"]
    profile.update(game="Demo", trigger="demo")
    for i in range(size):
        record = fixture.records[f"image-{i}"]
        record.update(status="Approved")
        record["data"].update(caption="garden", dhash=f"{(i * 11400714819323198485) % 2**64:016x}",
                              sha256=str(i), lineage=[str(i if i > 12 else 0)])
    page, errors = launch(browser, fixture, "lora/train")
    page.get_by_role("button", name="建立新快照").first.click()
    dialog = page.locator("dialog.sb")
    tiles = dialog.locator(".sbtile")
    expect(tiles.first).to_be_visible()
    assert tiles.count() < 120
    dialog.locator(".sb__quick button").first.click()
    result = page.evaluate("measure('.sb__toolbar button', 'click', 1, 0)")
    expect(dialog.locator(".sb__big")).to_contain_text("5000")
    expect(dialog.locator(".sb__pages")).to_contain_text("1 / 2")
    assert dialog.locator(".sb__checks li").count() == 60
    dialog.locator(".sb__pages button").last.click()
    expect(dialog.locator(".sb__pages")).to_contain_text("2 / 2")
    expect(dialog.locator(".sb__btns .btn--solid")).to_be_enabled()
    tiles.first.locator(".sbtile__val").click()
    expect(dialog.locator(".sb__btns .btn--solid")).to_be_disabled()
    expect(dialog.locator(".sb__checks.is-blocked")).to_be_visible()
    dialog.locator(".sb__grid").evaluate("el=>el.scrollTop=el.scrollHeight")
    expect(tiles.last.locator(".otile__open")).to_have_attribute("aria-label", "image-4999.jpg")
    expect(tiles.last.locator(".otile__open")).to_have_attribute("aria-pressed", "true")
    expect(tiles.last.locator("img")).to_have_js_property("naturalWidth", 400)
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    assert not errors, errors
    page.close()
    print("PASS 5,000 snapshot choices, all selected, paging and validation split blocked", result, flush=True)


def check_grid_focus(browser, dist):
    fixture = Fixture(dist, 500)
    page, errors = launch(browser, fixture)
    scroll = page.locator(".ao__scroll")
    tiles = page.locator(".otile__open")
    expect(tiles.first).to_be_visible()
    scroll.evaluate("el => el.scrollTop=el.scrollHeight")
    expect(tiles.last).to_have_attribute("aria-label", "image-499.jpg")
    tiles.last.click()
    selected = page.locator(".otile.is-selected .otile__open")
    expect(selected).to_be_in_viewport()
    page.keyboard.press("ArrowRight")
    expect(selected).to_have_attribute("aria-label", "image-0.jpg")
    expect(selected).to_be_in_viewport()
    expect(selected).to_be_focused()
    page.keyboard.press("ArrowLeft")
    expect(selected).to_have_attribute("aria-label", "image-499.jpg")
    expect(selected).to_be_focused()
    expect(selected).to_be_in_viewport()
    page.set_viewport_size(dict(width=1250, height=780))
    expect(selected).to_be_in_viewport()
    page.keyboard.press("Escape")
    expect(tiles.last).to_have_attribute("aria-label", "image-499.jpg")
    before = scroll.evaluate("""async el => {
        // Closing the detail panel changes the column count and the pixel offset of that row.
        for (let i=0; i<3; i++) await new Promise(requestAnimationFrame)
        return el.scrollTop
    }""")
    page.locator(".ao__cull").click()
    expect(page.locator(".cm")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator(".cm")).to_have_count(0)
    expect(tiles.last).to_have_attribute("aria-label", "image-499.jpg")
    assert before and abs(scroll.evaluate("el => el.scrollTop") - before) < 3
    assert not errors, errors
    page.close()

    fixture = Fixture(dist, 500, training=True)
    page, errors = launch(browser, fixture, "assets/training")
    scroll = page.locator(".ao__scroll")
    tiles = page.locator(".ttile__check")
    tiles.first.click()
    scroll.evaluate("el => el.scrollTop=el.scrollHeight")
    expect(tiles.last.locator("input")).to_have_value("image-499")
    tiles.last.click()
    expect(page.locator(".abar b")).to_contain_text("2")
    scroll.evaluate("el => el.scrollTop=0")
    expect(tiles.first.locator("input")).to_have_value("image-0")
    expect(tiles.first.locator("input")).to_be_checked()
    assert not errors, errors
    page.close()
    print("PASS keyboard wrap and focus, resize, scroll restoration and training multiselect", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, default=ROOT / "desktop/ui/dist")
    parser.add_argument("--sizes", type=int, nargs="+", default=[500, 5000])
    parser.add_argument("--checks-only", action="store_true")
    parser.add_argument("--baseline", action="store_true", help="Measure older builds without enforcing DOM limits")
    args = parser.parse_args()
    with sync_playwright() as pw, pw.chromium.launch(channel="msedge", headless=True) as browser:
        if not args.baseline:
            check_marks(browser, args.dist.resolve())
            check_previews(browser, args.dist.resolve())
            check_history(browser, args.dist.resolve())
            check_galleries(browser, args.dist.resolve())
            check_grid_focus(browser, args.dist.resolve())
        if args.checks_only:
            return
        for size in args.sizes:
            for training in [False, True]:
                benchmark(browser, args.dist.resolve(), size, args.baseline, training)


if __name__ == "__main__":
    main()
