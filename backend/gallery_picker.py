"""Let the user choose one original in the publisher's gallery in an isolated Edge window."""

import asyncio
from pathlib import Path
import re
import shutil
from urllib.parse import urlsplit

from playwright.async_api import async_playwright, Error as BrowserError, TimeoutError as BrowserTimeout

GALLERIES = {
    "outfit": "https://ai-costume-anime-gallery.pages.dev",
    "pose": "https://ai-pose-gallery.pages.dev",
}


async def download_original(category, ident, expected_url, destination, limit):
    """Use the publisher's single-item download control for the selected catalog entry."""
    stage = "連線至原站"
    try:
        async with async_playwright() as engine:
            browser = await engine.chromium.launch(channel="msedge", headless=True, timeout=15000)
            try:
                async with asyncio.timeout(60):
                    page = await browser.new_page(accept_downloads=True)
                    page.set_default_timeout(12000)
                    # The headless picker only needs the controls, not the surrounding thumbnails.
                    await page.route("**/thumbs/**", lambda route: route.abort())
                    response = await page.goto(GALLERIES[category], wait_until="domcontentloaded", timeout=25000)
                    if not response or not response.ok:
                        raise ValueError(f"原站頁面無法開啟（HTTP {response.status if response else '無回應'}）")
                    stage = f"尋找原站項目 {ident}"
                    await page.locator("#q").fill(ident)
                    image = f'img[src*="/{ident}."]'
                    if category == "pose":
                        target = page.locator(f".strip button:has({image}), .ph:has({image})").first
                    else:
                        target = page.locator(f".card:has({image})").first
                    await target.click()
                    link = page.locator("#mdl[download]")
                    if await link.evaluate("a => a.href") != expected_url:
                        raise ValueError(f"原站下載連結與所選編號 {ident} 不符")
                    stage = f"下載 {ident}"
                    async with page.expect_download() as event:
                        await link.click()
                    download = await event.value
                    if download.url != expected_url:
                        raise ValueError("原站回傳的檔案網址與所選圖片不符")
                    if failure := await download.failure():
                        raise ValueError(f"原站下載失敗（{failure}）")
                    path = await download.path()
                    if not path or not path.stat().st_size:
                        raise ValueError("原站回傳空檔案")
                    if path.stat().st_size > limit:
                        raise ValueError("參考圖上限為 59 MB")
                    shutil.copyfile(path, destination)
            finally:
                await browser.close()
    except (BrowserTimeout, TimeoutError) as exc:
        raise ValueError(f"{stage}逾時，請重試或從本機加入圖片") from exc
    except BrowserError as exc:
        raise ValueError(f"{stage}失敗（{str(exc).splitlines()[0]}）") from exc


async def choose(page, category, store):
    origin = GALLERIES[category]
    loop = asyncio.get_running_loop()
    selection = loop.create_future()

    def finish(value=None):
        if not selection.done():
            selection.set_result(value)

    page.on("close", lambda _: finish())
    page.on("download", finish)
    await page.goto(origin, wait_until="domcontentloaded", timeout=45000)
    link = page.locator("#mdl[download]")
    await link.wait_for(state="attached", timeout=7000)
    await link.evaluate("(el) => { el.textContent = '選用這張圖 · 帶回角色工作室'; }")
    download = await asyncio.wait_for(selection, timeout=1800)
    if not download:
        return None
    url = urlsplit(download.url)
    if (url.scheme != "https" or url.netloc != urlsplit(origin).netloc
            or not re.fullmatch(r"/(?:png|img)/[\w.-]+\.png", url.path, re.ASCII)):
        raise ValueError("請從原站單張預覽選用 PNG")
    path = await download.path()
    if not path or path.stat().st_size > 60 * 1024 * 1024:
        raise ValueError("無法取得單張原圖或圖片超過 60 MB")
    name = Path(url.path).stem
    # Read only the selected item's published description, when available.
    info = await page.evaluate("""id => {
        const d = typeof D === 'undefined' ? null : D.find(item => item.id === id);
        return {title: [d?.ポーズ名, d?.アングル].filter(Boolean).join(' · '),
                keywords: d?.キーワード || ''};
    }""", name)
    return store(path, category, info["title"] or name, download.url, info["keywords"])


async def open_gallery(category, store):
    async with async_playwright() as engine:
        browser = await engine.chromium.launch(channel="msedge", headless=False)
        try:
            context = await browser.new_context(accept_downloads=True, no_viewport=True)
            page = await context.new_page()
            return await choose(page, category, store)
        finally:
            await browser.close()


def pick(category, store):
    if category not in GALLERIES:
        raise ValueError("未知的圖庫")

    return asyncio.run(open_gallery(category, store))
