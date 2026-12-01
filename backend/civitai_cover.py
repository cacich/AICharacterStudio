"""匯入 Civitai 模型首頁的第一張靜態預覽圖，沿用 LoRA 的封面圖片紀錄。"""
from pathlib import Path
import sqlite3
import tempfile
from urllib.parse import urlsplit

from PIL import Image
import requests


def _first_image(model, version):
    versions = model.get("modelVersions") or [version]
    images = versions[0].get("images") or []
    if not images:
        images = version.get("images") or []
    return next((image["url"] for image in images if isinstance(image, dict)
                 and image.get("type", "image") == "image" and isinstance(image.get("url"), str)), None)


def install(studio, result, model, version, page):
    key = Path(result["path"]).relative_to(studio.ROOT / "shared_models/loras").as_posix()
    eligible = """select 1 from desktop_meta where kind='lora' and id=?
                  and json_extract(data,'$.hash')=? and json_type(data,'$.cover') is null"""
    params = (key, result["sha256"])
    try:
        if not studio.db.execute(eligible, params).fetchone():
            return "existing"
        url = _first_image(model, version)
        if not url:
            return "unavailable"
        location = urlsplit(url)
        if location.scheme != "https" or location.netloc != "image.civitai.com":
            return "unavailable"
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "preview"
            # The image CDN uses a public preview URL; account credentials stay on the API host.
            with requests.get(url, stream=True, timeout=(5, 10), allow_redirects=False) as response:
                if response.status_code != 200:
                    return "unavailable"
                with file.open("wb") as output:
                    for chunk in response.iter_content(65536):
                        if output.tell() + len(chunk) > 16 * 1024 * 1024:
                            return "unavailable"
                        output.write(chunk)
            with studio.db:
                studio.db.execute("begin immediate")
                if not studio.db.execute(eligible, params).fetchone():
                    return "existing"
                cover = studio.save_reference(file, "lora-covers", model.get("name") or key, page)
                studio.db.execute("""update desktop_meta set data=json_set(data,'$.cover',?)
                                     where kind='lora' and id=?""", (cover, key))
            return "saved"
    except (requests.RequestException, OSError, ValueError, Image.DecompressionBombError,
            sqlite3.Error, SyntaxError, EOFError):
        # Cover errors must not undo a successfully verified and installed weight.
        return "unavailable"
