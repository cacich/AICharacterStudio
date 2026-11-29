"""Open the local production build in headless Edge and exercise its main views."""

from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page(viewport={"width": 1400, "height": 900})
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto("http://127.0.0.1:8190")
    page.wait_for_selector("h1")
    for label in [
        "角色專案",
        "圖片生成",
        "圖片審核",
        "資料集",
        "LoRA 訓練",
        "版本比較",
        "模型與工作流",
        "任務紀錄",
    ]:
        page.get_by_role("link", name=label, exact=True).click()
        page.get_by_role("heading", level=1, name=label).wait_for()
        page.wait_for_timeout(120)
    page.get_by_role("link", name="圖片審核", exact=True).click()
    page.locator(".gallery img").first.wait_for()
    page.locator(".gallery img").first.click()
    page.locator(".overlay img").wait_for()
    page.locator(".overlay").get_by_role("button", name="關閉", exact=True).click()
    page.screenshot(path=root / "workspace/validation/studio-gallery.png")
    page.get_by_role("link",name="版本比較",exact=True).click()
    page.locator(".matrix img").first.wait_for()
    page.locator(".matrix").screenshot(path=root/"workspace/validation/benchmark-matrix.png")
    browser.close()
    if errors:
        raise RuntimeError(errors)
    print("Eight routes, gallery preview and close passed.")
