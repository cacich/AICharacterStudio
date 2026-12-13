"""Exercise lobby backgrounds and the slanted settings drawer in an isolated Edge profile."""
import io
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
DIST = Path(os.environ.get("STUDIO_BACKGROUND_DIST", ROOT / "desktop/ui/dist"))
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"
LOBBY = "http://localhost:19490/desktop/#/"


def respond(route):
    path = urlsplit(route.request.url).path
    if path.startswith("/desktop/"):
        file = DIST / (path.removeprefix("/desktop/") or "index.html")
        return route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
    if path == "/api/records":
        return route.fulfill(json=[dict(id="output-1", character="", kind="image", status="", created=1,
                                        data=dict(name="generated.png", job="sample", thumb="thumb.png"))])
    if path == "/api/desktop":
        op = route.request.post_data_json["op"]
        if op == "references":
            return route.fulfill(json={"result": [dict(id="folder/ref.png", modified=1)]})
        return route.fulfill(json={"result": {} if op in ("state", "hardware") else []})
    if path in ("/files/output-1", "/api/artworks/thumb", "/api/artworks/image"):
        return route.fulfill(body=picture("gold" if path.startswith("/files") else "violet")["buffer"], content_type="image/png")
    route.fulfill(status=404)


def picture(color):
    stream = io.BytesIO()
    Image.new("RGB", (60, 100), color).save(stream, format="PNG")
    return {"name": color + ".png", "mimeType": "image/png", "buffer": stream.getvalue()}


def editor(page):
    page.locator(".gear").last.click()
    page.get_by_role("tab", name="首頁背景").click()
    return page.locator(".bg-set")


def observe_exit(dialog):
    dialog.evaluate("""async d => {
      await Promise.all(d.getAnimations().map(a => a.finished));
      window.dialogFolded = false;
      window.nativeCloses = 0;
      d.addEventListener('close', () => window.nativeCloses++, {once: true});
      function sample() {
        if (!d.matches(':modal')) return;
        const style = getComputedStyle(d);
        if (d.inert && Number(style.opacity) > 0 && Number(style.opacity) < 1
            && style.clipPath !== 'none' && style.clipPath !== 'inset(0px)')
          window.dialogFolded = true;
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    }""")


def check_dialog_exits(browser):
    page = browser.new_page(reduced_motion="no-preference")
    page.route("**/*", respond)
    page.goto(LOBBY)
    form = editor(page)
    form.get_by_role("button", name="單張圖片", exact=True).click()
    picker = page.locator("dialog.bg-library")
    for action in ("outside", "escape", "cancel", "apply"):
        form.get_by_role("button", name="選擇圖片", exact=True).click()
        observe_exit(picker)
        if action == "outside":
            box = picker.bounding_box()
            page.mouse.click(box["x"] - 5, box["y"] + box["height"] / 2)
        elif action == "escape":
            page.keyboard.press("Escape")
        elif action == "cancel":
            picker.get_by_role("button", name="取消", exact=True).click()
        else:
            picker.get_by_role("button", name="generated.png").click()
            picker.get_by_role("button", name="使用選取圖片 · 1").click()
        expect(picker).to_have_count(0)
        assert page.evaluate("window.dialogFolded"), action
        expect(form).to_be_visible()
    # 錯誤詳情會重用同一個原生 dialog；退場不能留在最後一格或重複關閉。
    page.get_by_role("button", name="完成", exact=True).click()
    detail = page.locator("dialog.error-detail")
    for message in ("first", "second"):
        page.evaluate("s => dispatchEvent(new CustomEvent('studio-error', {detail:s}))", message)
        page.locator(".error-notice-open").filter(has_text=message).click()
        expect(detail.locator("pre")).to_have_text(message)
        observe_exit(detail)
        expect(detail).to_have_css("opacity", "1")
        assert not detail.evaluate("d => d.inert")
        detail.evaluate("""d => {
          d.querySelector('footer button:last-child').click();
          d.dispatchEvent(new Event('cancel', {cancelable:true}));
        }""")
        expect(detail).to_be_hidden()
        page.wait_for_function("window.nativeCloses === 1")
        assert page.evaluate("window.dialogFolded")
    page.close()


def check_material_fade(browser):
    context = browser.new_context(reduced_motion="no-preference")
    context.route("**/*", respond)
    page = context.new_page()
    page.goto(LOBBY)
    form = editor(page)
    form.get_by_role("button", name="幻燈片", exact=True).click()
    form.locator("input[type=file]").set_input_files([picture("coral"), picture("teal")])
    lobby = page.locator("#app > .shell .lobby").first
    preview = form.locator(".bg-set__mini .lobby")
    for surface in (lobby, preview):
        expect(surface).to_have_attribute("data-tinted", "")
        expect(surface).to_have_css("--wallpaper-tint", "rgb(255 127 80)")
    frost_switch = form.get_by_role("switch", name="霧面半透明")
    expect(frost_switch).to_be_checked()
    expect(form.get_by_role("slider", name="霧面透明度")).to_have_value("40")
    frost_switch.click()
    for material, next_image, tint in (("跟隨背景取色", "teal.png", "rgb(0 128 128)"),
                                       ("霧面半透明", "coral.png", "rgb(255 127 80)")):
        if material == "霧面半透明":
            form.get_by_role("switch", name=material).click()
        expect(form.get_by_role("switch", name="跟隨背景取色")).to_be_checked()
        card = lobby.locator(".card").first
        expect(card).to_have_css("backdrop-filter", "none" if material == "跟隨背景取色" else "blur(14px)")
        card.evaluate("e => Promise.all(e.getAnimations().map(a => a.finished))")
        lobby.evaluate("""e => {
          window.materialFaded = false;
          const card = e.querySelector('.card'), until = performance.now() + 4000;
          function sample() {
            const img = e.querySelector('.bg-photo-enter-active');
            const opacity = img && Number(getComputedStyle(img).opacity);
            const fading = card.getAnimations().find(a => a.transitionProperty === 'background-color');
            const progress = fading?.effect.getComputedTiming().progress;
            if (opacity > 0 && opacity < 1 && progress > 0 && progress < 1)
              window.materialFaded = true;
            else if (performance.now() < until) requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
        }""")
        form.get_by_role("button", name=next_image, exact=True).click()
        page.wait_for_function("window.materialFaded")
        for surface in (lobby, preview):
            expect(surface).to_have_css("--wallpaper-tint", tint)
        card.evaluate("e => Promise.all(e.getAnimations().map(a => a.finished))")
        colors = lobby.locator(".card").evaluate_all("els => els.map(e => getComputedStyle(e).backgroundColor)")
        assert len(colors) == 7 and len(set(colors)) == 1
    # A multicolour wallpaper with a large neutral area used to turn nearly grey.
    art = Image.new("RGB", (192, 64), "#888888")
    art.paste("#2854db", (0, 0, 69, 64))
    art.paste("#e192a6", (144, 0, 192, 64))
    stream = io.BytesIO()
    art.save(stream, format="PNG")
    form.get_by_role("button", name="單張圖片", exact=True).click()
    expect(form.get_by_role("button", name="單張圖片", exact=True)).to_have_attribute("aria-pressed", "true")
    form.locator("input[type=file]").set_input_files({"name": "palette.png", "mimeType": "image/png", "buffer": stream.getvalue()})
    expect(lobby).to_have_css("--wallpaper-tint", "rgb(40 84 219)")
    # Compare tint contrast against the same 30% transparency reference image.
    form.get_by_role("slider", name="霧面透明度").fill("30")
    expect(lobby).to_have_css("--frost-transparency", "30%")
    for frosted in (True, False):
        frost = form.get_by_role("switch", name="霧面半透明")
        if not frosted:
            frost.click()
        for tinted in (True, False):
            toggle = form.get_by_role("switch", name="跟隨背景取色")
            if toggle.is_checked() != tinted:
                toggle.click()
            expect(toggle).to_be_checked(checked=tinted)
            expect(frost).to_be_checked(checked=frosted)
            page.get_by_role("button", name="完成", exact=True).click()
            page.mouse.move(0, 0)
            # The settings drawer and the grey filter on its parent have their own exit
            # transitions. Sampling through either one measures the overlay, not the card.
            expect(form).to_be_hidden()
            lobby.evaluate("el => Promise.allSettled(el.closest('.shell').getAnimations().map(a => a.finished))")
            expect(lobby).to_have_css("--wallpaper-tint", "rgb(40 84 219)")
            card = lobby.locator(".card").first
            expect(card).to_have_css("backdrop-filter", "blur(14px)" if frosted else "none")
            card.evaluate("e => Promise.all(e.getAnimations().map(a => a.finished))")
            shot = Image.open(io.BytesIO(card.screenshot(animations="disabled"))).convert("RGB")
            r, g, b = shot.getpixel((shot.width // 2, shot.height // 4))
            if tinted:
                tinted_blues = b - r
            else:
                assert tinted_blues - (b - r) >= 35, (frosted, (r, g, b), tinted_blues)
            check_hover(page, lobby)
            form = editor(page)
    # Old albums with one material preference retain their background and frost.
    page.evaluate("""() => new Promise((resolve, reject) => {
      const open = indexedDB.open('studio-lobby-background');
      open.onsuccess = () => {
        const tx = open.result.transaction('settings', 'readwrite'), store = tx.objectStore('settings');
        const album = store.get('album');
        album.onsuccess = () => {
          const data = album.result;
          delete data.tinted; delete data.frosted; delete data.tintRatio; delete data.frostTransparency;
          data.material = 'frosted'; store.put(data, 'album');
        };
        tx.oncomplete = () => { open.result.close(); resolve(); }; tx.onabort = reject;
      };
    })""")
    page.reload()
    form = editor(page)
    for label in ("跟隨背景取色", "霧面半透明"):
        expect(form.get_by_role("switch", name=label)).to_be_checked()
    expect(form.get_by_role("button", name="palette.png")).to_be_visible()
    check_material_ranges(page, form, lobby)
    context.close()


def check_hover(page, lobby):
    cards = lobby.locator(".card")
    for active in (0, 1):
        cards.nth(active).hover()
        expect(cards.nth(active)).to_have_css("opacity", "1")
        for i in range(cards.count()):
            if i != active:
                expect(cards.nth(i)).to_have_css("opacity", "0.55")
    page.mouse.move(0, 0)
    for card in cards.all():
        expect(card).to_have_css("opacity", "1")


def check_material_ranges(page, form, lobby):
    page.set_viewport_size({"width": 1920, "height": 1250})
    tint = form.get_by_role("slider", name="取色比例")
    frost = form.get_by_role("slider", name="霧面透明度")
    expect(tint).to_have_value("45")
    expect(frost).to_have_value("40")
    other = page.context.new_page()
    other.goto(LOBBY)
    other_form = editor(other)
    page.bring_to_front()
    preview = form.locator(".bg-set__mini .lobby")
    for slider, label in ((tint, "取色比例"), (frost, "霧面透明度")):
        slider.scroll_into_view_if_needed()
        box = slider.bounding_box()
        y = box["y"] + box["height"] / 2
        page.mouse.move(box["x"] + box["width"] / 2, y)
        page.mouse.down()
        previous_pixels = []
        for fraction in (.18, .76):
            page.mouse.move(box["x"] + box["width"] * fraction, y, steps=3)
            ratio, transparency = int(tint.input_value()), int(frost.input_value())
            value = int(slider.input_value())
            assert abs(value / 100 - fraction) < .04
            expect(slider).to_have_attribute("aria-valuetext", f"{value}%")
            shot = Image.open(io.BytesIO(page.screenshot())).convert("RGB")
            for i, surface in enumerate((lobby, preview)):
                # The middle of the fixture is neutral; a blue-tinted card over it
                # shows a clearer alpha change than the blue-on-blue first card.
                card = surface.locator(".card").nth(2)
                rect = card.bounding_box()
                pixel = shot.getpixel((round(rect["x"] + rect["width"] * .5), round(rect["y"] + rect["height"] * .3)))
                if fraction == .18:
                    previous_pixels.append(pixel)
                else:
                    assert pixel != previous_pixels[i], (label, i, previous_pixels[i], pixel)
                actual, base = card.evaluate("""card => {
                  const style = getComputedStyle(card), ctx = document.createElement('canvas').getContext('2d');
                  function pixel(css) {
                    ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1);
                    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
                  }
                  return [pixel(style.backgroundColor), pixel(style.getPropertyValue('--card'))];
                }""")
                expected = [round(c * ratio / 100 + b * (1 - ratio / 100)) for c, b in zip((40, 84, 219), base)]
                expected.append(round(255 * (1 - transparency / 100)))
                assert all(abs(a - b) <= 3 for a, b in zip(actual, expected)), (actual, expected)
            expect(other_form.get_by_role("slider", name=label)).to_have_value("45" if label == "取色比例" else "40")
        page.mouse.up()
        expect(other_form.get_by_role("slider", name=label)).to_have_value(str(value))
    saved = (tint.input_value(), frost.input_value())
    other.close()
    page.reload()
    editor(page)
    expect(tint).to_have_value(saved[0])
    expect(frost).to_have_value(saved[1])
    for slider in (tint, frost):
        slider.press("Home")
        expect(slider).to_have_value("0")
        slider.press("End")
        expect(slider).to_have_value("100")
    expect(lobby).to_have_css("--frost-transparency", "100%")
    expect(lobby).to_have_css("--tint-ratio", "100%")
    form.get_by_role("switch", name="霧面半透明").click()
    expect(frost).to_be_hidden()
    page.get_by_role("button", name="重設全部").click()
    expect(form.get_by_role("button", name="預設", exact=True)).to_have_attribute("aria-pressed", "true")
    form.get_by_role("button", name="單張圖片", exact=True).click()
    expect(tint).to_have_value("45")
    expect(form.get_by_role("switch", name="霧面半透明")).to_be_checked()
    expect(frost).to_have_value("40")


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=EDGE)
        context = browser.new_context(reduced_motion="reduce", viewport={"width": 1280, "height": 780})
        context.route("**/*", respond)
        page = context.new_page()
        page.clock.install()
        page.goto(LOBBY)
        form = editor(page)
        btn = lambda name: form.get_by_role("button", name=name, exact=True)
        wallpaper = page.locator("#app > .shell .lobby > .bg-photo img:not(.bg-photo-leave-active)")
        upload = form.locator("input[type=file]")
        btn("單張圖片").click()
        btn("選擇圖片").click()
        picker = page.get_by_role("dialog", name="選擇背景圖片", exact=True)
        for width, height in ((2560, 1350), (1280, 780), (680, 470), (320, 760)):
            page.set_viewport_size({"width": width, "height": height})
            thumb = picker.get_by_role("button", name="generated.png").locator("img")
            expect(thumb).to_be_visible()
            page.wait_for_function("""width =>
              document.querySelector('dialog.bg-library').getBoundingClientRect().width >= Math.min(1760, width * .90)
              && document.querySelector('dialog.bg-library').getBoundingClientRect().width <= width""", arg=width)
            assert thumb.bounding_box()["width"] >= (300 if width == 2560 else 175)
            page.wait_for_function("""() => {
              const d = document.querySelector('dialog.bg-library');
              const b = d.querySelector('footer').getBoundingClientRect();
              return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight
                && d.scrollWidth <= d.clientWidth + 1;
            }""")
        page.set_viewport_size({"width": 1280, "height": 780})
        picker.get_by_role("button", name="generated.png").click()
        picker.get_by_role("button", name="參考圖片").click()
        picker.get_by_role("button", name="ref.png").click()
        if screenshots := os.getenv("STUDIO_BACKGROUND_SCREENSHOTS"):
            picker.screenshot(path=Path(screenshots) / "image-library.png")
        picker.get_by_role("button", name="使用選取圖片 · 1").click()
        expect(picker).to_have_count(0)
        expect(btn("ref.png")).to_have_attribute("aria-pressed", "true")
        btn("更換圖片").click()
        candidate = picker.get_by_role("button", name="generated.png")
        candidate.click()
        bounds = picker.bounding_box()
        page.mouse.click(bounds["x"] + 4, bounds["y"] + 4)
        expect(candidate).to_have_attribute("aria-pressed", "true")
        page.mouse.click(bounds["x"] - 8, bounds["y"] + bounds["height"] / 2)
        expect(picker).to_have_count(0)
        expect(btn("ref.png")).to_be_visible()
        btn("更換圖片").click()
        expect(picker.get_by_role("button", name="generated.png")).to_have_attribute("aria-pressed", "false")
        picker.get_by_role("button", name="取消", exact=True).click()
        upload.set_input_files(picture("silver"))
        expect(btn("silver.png")).to_have_attribute("aria-pressed", "true")
        expect(wallpaper).to_be_visible()
        expect(form.get_by_role("switch", name="跟隨背景取色")).to_be_checked()
        expect(form.get_by_role("switch", name="霧面半透明")).to_be_checked()
        btn("保留上方").click()
        expect(wallpaper).to_have_css("object-position", "50% 0%")
        upload.set_input_files({"name": "invalid.png", "mimeType": "image/png", "buffer": b"broken"})
        expect(form.get_by_role("alert")).to_be_visible()
        expect(btn("silver.png")).to_have_attribute("aria-pressed", "true")
        page.reload()
        expect(wallpaper).to_have_css("object-position", "50% 0%")
        editor(page)
        expect(form.get_by_role("switch", name="霧面半透明")).to_be_checked()
        btn("幻燈片").click()
        btn("加入圖片").click()
        picker.get_by_role("button", name="generated.png").click()
        picker.get_by_role("button", name="參考圖片").click()
        picker.get_by_role("searchbox").fill("folder")
        picker.get_by_role("button", name="ref.png").click()
        page.route("**/api/artworks/image?*", lambda r: r.fulfill(status=404))
        picker.get_by_role("button", name="使用選取圖片 · 2").click()
        expect(picker.get_by_role("alert")).to_be_visible()
        expect(form.locator(".bg-set__strip button")).to_have_count(0)
        page.unroute("**/api/artworks/image?*")
        picker.get_by_role("button", name="使用選取圖片 · 2").click()
        expect(form.locator(".bg-set__strip button").first).to_have_attribute("aria-label", "generated.png")
        expect(form.locator(".bg-set__strip button").last).to_have_attribute("aria-label", "ref.png")
        btn("移除").click()
        expect(form.locator(".bg-set__strip button")).to_have_count(1)
        btn("移除").click()
        expect(form.locator(".bg-set__strip button")).to_have_count(0)
        expect(upload).to_have_attribute("multiple", "")
        upload.set_input_files([picture("coral"), picture("teal")])
        expect(form.locator(".bg-set__strip button")).to_have_count(2)
        btn("後移").click()
        expect(form.locator(".bg-set__strip button").last).to_have_attribute("aria-label", "coral.png")
        btn("試播").click()
        expect(btn("teal.png")).to_have_attribute("aria-pressed", "true")
        btn("停止試播").click()
        btn("10 秒").click()
        btn("隨機").click()
        form.get_by_role("slider", name="背景淡化").fill("55")
        expect(page.locator("#app > .shell .lobby .bg-photo__wash")).to_have_css("opacity", "0.55")
        other = context.new_page()
        other.goto(LOBBY)
        other_form = editor(other)
        expect(other_form.get_by_role("switch", name="霧面半透明")).to_be_checked()
        other_form.get_by_role("switch", name="跟隨背景取色").click()
        expect(form.get_by_role("switch", name="跟隨背景取色")).not_to_be_checked()
        expect(form.get_by_role("switch", name="霧面半透明")).to_be_checked()
        expect(other_form.get_by_role("button", name="隨機")).to_have_attribute("aria-pressed", "true")
        expect(other_form.get_by_role("button", name="10 秒")).to_have_attribute("aria-pressed", "true")
        other_form.locator("input[type=file]").set_input_files(picture("ivory"))
        expect(btn("ivory.png")).to_be_visible()
        other.close()
        btn("ivory.png").click()
        btn("移除").click()
        expect(form.locator(".bg-set__strip button")).to_have_count(2)
        for width, height in ((2560, 1350), (847, 1348), (1024, 760), (680, 470), (390, 760), (320, 760)):
            page.set_viewport_size({"width": width, "height": height})
            appearance = page.get_by_role("tab", name="介面外觀")
            appearance.click()
            expect(form).to_be_hidden()
            for control in page.locator(".swatch,.seg__btn,.set .switch").all():
                control.scroll_into_view_if_needed()
                control.click(trial=True)
                # Hit-test both ends; a clipped control can still accept a center click.
                assert control.evaluate("""e => {
                  const b = e.getBoundingClientRect(), y = b.top + b.height / 2;
                  return [b.left + 7, b.right - 7].every(x => e.contains(document.elementFromPoint(x, y)));
                }""")
            appearance.focus()
            appearance.press("End")
            # 正式介面最後一頁是「工作站」群的 Civitai；目錄直排用上下鍵，窄視窗橫排時同樣接受
            last = page.get_by_role("tab", name="Civitai")
            expect(last).to_be_focused()
            last.press("ArrowUp")
            page.keyboard.press("ArrowUp")
            expect(page.get_by_role("tab", name="通知")).to_be_focused()
            expect(page.get_by_role("switch", name="Windows 通知", exact=True)).to_be_visible()
            page.get_by_role("tab", name="首頁背景").click()
            expect(page.get_by_role("tab", name="首頁背景")).to_be_focused()
            preview = form.locator(".bg-set__preview")
            preview.scroll_into_view_if_needed()
            expect(preview.locator(".bg-set__mini .bg-photo img")).to_be_visible()
            expect(form.locator(".bg-set__strip .bg-photo img")).to_have_count(2)
            page.wait_for_function("""() => {
              const img = document.querySelector('.bg-set__mini .bg-photo img');
              return img?.naturalWidth && getComputedStyle(img).opacity === '1';
            }""")
            assert preview.evaluate("""e => {
              const canvas = e.querySelector('.bg-set__canvas'), r = canvas.getBoundingClientRect();
              const cut = r.height * Math.tan(Math.PI / 18), y = r.top + r.height * .25;
              return cut > 4 && !canvas.contains(document.elementFromPoint(r.left + cut * .75 - 3, y))
                && canvas.contains(document.elementFromPoint(r.left + cut * .75 + 3, y));
            }""")
            assert preview.evaluate("""e => {
              const stage = e.querySelector('.bg-set__viewport').getBoundingClientRect();
              const rim = e.querySelector('.bg-set__canvas').getBoundingClientRect();
              const cut = rim.height * Math.tan(Math.PI / 18);
              const mini = e.querySelector('.lobby'), real = document.querySelector('#app > .shell .lobby');
              const view = real.getBoundingClientRect(), scale = stage.width / view.width;
              const selectors = ['.brand', '.lobby__title', '.card:first-child', '.card:last-child'];
              return Math.abs(stage.left + stage.right - rim.left - rim.right) < 1
                && stage.left >= rim.left + cut - 1 && stage.right <= rim.right - cut + 1
                && Math.abs(stage.height - view.height * scale) < 1 && selectors.every(s => {
                  const a = real.querySelector(s).getBoundingClientRect(), b = mini.querySelector(s).getBoundingClientRect();
                  return Math.abs(b.left - stage.left - (a.left - view.left) * scale) < 1
                    && Math.abs(b.top - stage.top - (a.top - view.top) * scale) < 1
                    && Math.abs(b.width - a.width * scale) < 1 && Math.abs(b.height - a.height * scale) < 1;
                });
            }""")
            if screenshots := os.getenv("STUDIO_BACKGROUND_SCREENSHOTS"):
                page.screenshot(path=Path(screenshots) / f"settings-{width}.png")
            btn("加入圖片").scroll_into_view_if_needed()
            btn("加入圖片").click(trial=True)
            for name in ("置中", "依清單", "5 分鐘", "試播"):
                control = btn(name)
                control.scroll_into_view_if_needed()
                control.click(trial=True)
                assert control.evaluate("""e => {
                  const r = e.getBoundingClientRect(), y = (r.top + r.bottom) / 2;
                  return [r.left + 7, r.right - 7].every(x => e.contains(document.elementFromPoint(x, y)));
                }"""), (width, name)
            assert form.evaluate("""e => {
              const p = e.closest('aside'), b = e.querySelector('.bg-set__actions button').getBoundingClientRect();
              const x = new DOMMatrix(getComputedStyle(p,'::before').transform).c;
              const card = document.querySelector('.lobby .card');
              const slope = new DOMMatrix(getComputedStyle(card).transform);
              return Math.abs(x - slope.c / slope.d) < 0.0001 && b.left >= 0 && b.right <= innerWidth && document.documentElement.scrollWidth === innerWidth;
            }""")
        page.set_viewport_size({"width": 1280, "height": 780})
        btn("單張圖片").click()
        expect(btn("silver.png")).to_be_visible()
        btn("預設").click()
        expect(wallpaper).to_have_count(0)
        btn("幻燈片").click()
        expect(wallpaper).to_be_visible()
        page.get_by_role("button", name="完成", exact=True).click()
        expect(form).to_be_hidden()
        eye = page.get_by_role("button", name="隱藏首頁介面", exact=False)
        restore = page.get_by_role("button", name="顯示首頁介面", exact=True)
        eye.click()
        expect(restore).to_be_focused()
        lobby = page.locator("#app > .shell .lobby")
        for selector in (".lobby__bar", ".lobby__intro", ".rail"):
            expect(lobby.locator(selector)).to_be_hidden()
        # 蓋層保留在畫面上供轉場淡入淡出，只看背景時以透明度 0 收起
        expect(lobby.locator(".bg-photo__veil")).to_have_css("opacity", "0")
        expect(page.locator(".gear:visible")).to_have_count(0)
        previous = wallpaper.get_attribute("src")
        page.clock.fast_forward(11000)
        expect(wallpaper).not_to_have_attribute("src", previous)
        page.keyboard.press("Escape")
        expect(eye).to_be_focused()
        expect(lobby.locator(".rail")).to_be_visible()
        eye.click()
        page.mouse.click(20,100)
        expect(eye).to_be_focused()
        eye.click()
        page.evaluate("location.hash = '#/characters'")
        expect(restore).to_have_count(0)
        expect(eye).to_have_count(0)
        expect(page.locator(".portal")).to_be_visible()
        previous = wallpaper.get_attribute("src")
        page.clock.fast_forward(11000)
        expect(wallpaper).to_have_attribute("src", previous)
        check_dialog_exits(browser)
        check_material_fade(browser)
        browser.close()
    print("Lobby background storage, playback, sync and drawer layout passed")


if __name__ == "__main__":
    main()
