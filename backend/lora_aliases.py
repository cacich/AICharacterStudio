"""Krea 2 權重的別名：本機檔名和原作者發布的檔名常不同（瀏覽器下載會把中文檔名編碼、使用者會改名）。

用檔案的 SHA-256 向 Civitai 查原始檔名，存進 downloaded_k2 的 profile.aliases；
參考圖比對已安裝檔案、帶入生成時都會一併比對別名。
"""
import json

from lora_names import basename
import requests

HEADERS = {"User-Agent": "AICharacterStudio/1.0"}


def civitai_names(sha256):
    """回傳 Civitai 上這個雜湊對應版本的 .safetensors 檔名；查不到或連線失敗回傳 None"""
    if not sha256:
        return None
    try:
        r = requests.get(f"https://civitai.com/api/v1/model-versions/by-hash/{sha256}", headers=HEADERS, timeout=20)
    except requests.RequestException:
        return None
    if r.status_code == 404:
        return []
    if not r.ok:
        return None
    return [f["name"] for f in r.json().get("files") or [] if str(f.get("name", "")).lower().endswith(".safetensors")]


def fill(db, name, profile):
    """查到別名就寫回 downloaded_k2；回傳更新後的 profile。已查過（含查無結果）就不再查。"""
    if "aliases" in profile:
        return profile
    names = civitai_names(profile.get("sha256"))
    if names is None:
        return profile
    own = basename(name).casefold()
    profile = dict(profile, aliases=[n for n in names if n.casefold() != own])
    db.execute("update downloaded_k2 set profile=? where name=?", (json.dumps(profile), name))
    return profile


def alias_map(db):
    """{別名（小寫）: 本機相對路徑}，給參考圖比對已安裝檔案用"""

    out = {}
    for name, raw in db.execute("select id,data from desktop_meta where kind='lora' and json_type(data,'$.sourceAliases')='array'"):
        for alias in json.loads(raw)["sourceAliases"]:
            out.setdefault(alias.casefold(), name)
    for name, raw in db.execute("select name, profile from downloaded_k2"):
        for alias in json.loads(raw).get("aliases") or []:
            out.setdefault(alias.casefold(), name)
    return out
