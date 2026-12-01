"""依參考圖的 LoRA 雜湊或名稱查 Civitai 來源，並提供 Krea 2 檔案安裝。"""
import json
import os
from pathlib import Path
import re

import requests

from reference_resources import basename, plain
from lora_names import file_stem

API = "https://civitai.com/api/v1"
HEADERS = {"User-Agent": "AICharacterStudio/1.0"}
NOISE = re.compile(r"^(krea2?|k2|lora|v\d+(\.\d+)?|epoch|step|st\d+|c\d+|\d+|uma|style|final)$", re.I)


def _auth():
    token = os.environ.get("CIVITAI_API_TOKEN", "").strip()
    return {**HEADERS, "Authorization": f"Bearer {token}"} if token else HEADERS


def _get(path, *, allow_missing=False, **params):
    try:
        r = requests.get(API + path, params=params, headers=HEADERS, timeout=30)
    except requests.RequestException as exc:
        raise ValueError(f"無法連到 Civitai（{type(exc).__name__}）") from None
    if allow_missing and r.status_code == 404:
        return None
    if not r.ok:
        raise ValueError(f"Civitai 回應錯誤（{r.status_code}）")
    return r.json()


def _reference_lora(studio, art, name):
    row = studio.db.execute("select payload from desktop_art where id=?", (art,)).fetchone()
    data = json.loads(row[0]) if row else {}
    for lora in data.get("loras", []):
        if lora.get("name") == name:
            return lora
    raise ValueError("參考圖中找不到指定的 LoRA")


def _queries(name):
    stem = Path(plain(name)).stem
    words = [w for w in re.split(r"[_\-\s.]+", stem) if w and not NOISE.match(w)]
    # 參考圖的資料夾常是作品或分類名稱（如「鸣潮」），只有中文檔名時靠它找合集
    folders = [f for f in name.replace("\\", "/").split("/")[:-1] if f and not re.fullmatch(r"k2|loras?|krea2?", f, re.I)]
    seen, out = set(), []
    extra = [f"{stem} krea"] + [q for f in reversed(folders) for q in (f"{f} {stem}", f"{f} krea")]
    for q in (" ".join(words[:4]), " ".join(words[:2]), stem.replace("_", " "), stem, *extra):
        q = q.strip()
        if q and q.casefold() not in seen:
            seen.add(q.casefold())
            out.append(q)
    return out


def _is_krea(base):
    return "krea" in str(base or "").lower()


def _hash_matches(file, digest):
    hashes = file.get("hashes") or {}
    for kind, value in hashes.items():
        if isinstance(value, str):
            if value.casefold() == digest:
                return True
            if kind.upper() == "SHA256" and value.casefold().startswith(digest):
                return True
    return False


def _candidate(model, version, file, matched_by, installable):
    return dict(
        modelId=model.get("id"), modelName=str(model.get("name") or ""), versionId=version.get("id"),
        versionName=str(version.get("name") or ""), baseModel=str(version.get("baseModel") or ""),
        file=file.get("name"), sizeKB=file.get("sizeKB"), matchedBy=matched_by,
        installable=bool(installable and _is_krea(version.get("baseModel"))
                         and str(file.get("name") or "").lower().endswith(".safetensors")
                         and (file.get("hashes") or {}).get("SHA256")),
        page=f"https://civitai.com/models/{model.get('id')}?modelVersionId={version.get('id')}",
    )


def find(p, studio):
    name = p.get("name") or ""
    digest = _reference_lora(studio, p.get("art"), name).get("hash")
    if digest:
        version = _get("/model-versions/by-hash/" + digest.upper(), allow_missing=True)
        if version is not None:
            model = dict(version.get("model") or {}, id=version["modelId"])
            file = next((f for f in version.get("files", []) if _hash_matches(f, digest)), {})
            return [_candidate(model, version, file, "hash", bool(file))]

    target = file_stem(plain(name))
    found = {}
    for query in _queries(name):
        data = _get("/models", query=query, types="LORA", limit=20)
        for model in data.get("items") or []:
            for version in model.get("modelVersions") or []:
                file = next((f for f in version.get("files") or []
                             if file_stem(f.get("name") or "") == target), None)
                if file:
                    confirmed = not digest or _hash_matches(file, digest)
                    found[version["id"]] = _candidate(model, version, file, "name", confirmed)
                elif target == str(model.get("name") or "").strip().casefold():
                    found.setdefault(version["id"], _candidate(model, version, {}, "name", False))
        if found:
            break
    return list(found.values())[:5]


def install(p, studio):
    """下載使用者選定的 Civitai 版本；伺服器端重新核對檔名與基底，不信任前端傳來的連結。"""
    name = p.get("name") or ""
    digest = _reference_lora(studio, p.get("art"), name).get("hash")
    version_id = str(p.get("civitaiVersion") or "")
    if not version_id.isdigit():
        raise ValueError("請選擇 Civitai 版本")
    version = _get(f"/model-versions/{version_id}")
    if not _is_krea(version.get("baseModel")):
        raise ValueError("目前只支援下載 Krea 2 的 LoRA")
    files = version.get("files") or []
    if digest:
        file = next((f for f in files if _hash_matches(f, digest)), None)
        if not file:
            raise ValueError("這個 Civitai 版本的檔案與參考圖的 LoRA 雜湊不符")
    else:
        target = file_stem(plain(name))
        file = next((f for f in files if file_stem(f.get("name") or "") == target), None)
    if not file:
        raise ValueError("這個 Civitai 版本沒有同名的檔案")
    filename = basename(file["name"])
    expected = str((file.get("hashes") or {}).get("SHA256") or "").lower()
    if not filename.lower().endswith(".safetensors") or re.search(r'[<>:"/\\|?*\x00-\x1f]', filename) or not expected:
        raise ValueError("Civitai 檔案資訊不完整，無法核對")
    from reference_download import install_verified
    page = f"https://civitai.com/models/{version.get('modelId')}?modelVersionId={version_id}"
    link = file.get("downloadUrl") or f"https://civitai.com/api/download/models/{version_id}"
    result = install_verified(studio, filename, link, expected, headers=_auth(), page=page)
    return {**result, "page": page}
