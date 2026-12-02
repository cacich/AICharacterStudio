"""從參考圖解析 Civitai LoRA 來源，驗證下載並匯入 LoRA 一覽。"""
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

import requests

from reference_resources import basename, model_hash, plain
from lora_names import file_stem
import civitai_credentials

API = "https://civitai.com/api/v1"
HEADERS = {"User-Agent": "AICharacterStudio/1.0"}
NOISE = re.compile(r"^(krea2?|k2|lora|v\d+(\.\d+)?|epoch|step|st\d+|c\d+|\d+|uma|style|final)$", re.I)


def _auth(token=None):
    token = token or civitai_credentials.api_key()
    return {**HEADERS, "Authorization": f"Bearer {civitai_credentials.validate(token)}"} if token else HEADERS


def _get(path, *, allow_missing=False, headers=None, **params):
    try:
        r = requests.get(API + path, params=params, headers=headers or HEADERS, timeout=30)
    except requests.RequestException as exc:
        raise ValueError(f"無法連到 Civitai（{type(exc).__name__}）") from None
    if allow_missing and r.status_code == 404:
        return None
    if headers and r.status_code in (401, 403):
        raise PermissionError("Civitai 授權不足")
    if not r.ok:
        raise ValueError(f"Civitai 回應錯誤（{r.status_code}）")
    return r.json()


def _reference_lora(studio, art, name):
    row = studio.db.execute("select payload from desktop_art where id=?", (art,)).fetchone()
    data = json.loads(row[0]) if row else {}
    for lora in data.get("loras", []):
        if lora.get("name") == name:
            source = data.get("resourceSources", {}).get("lora", {}).get(name, "")
            match = re.search(r"(?:modelVersionId=|/download/models/)([0-9]+)", source)
            return dict(lora, versionId=match[1] if match else None)
    raise ValueError("參考圖中找不到指定的 LoRA")


def _reference_model(studio, art, name):
    row = studio.db.execute("select payload from desktop_art where id=?", (art,)).fetchone()
    data = json.loads(row[0]) if row else {}
    if name not in data.get("models", []):
        raise ValueError("參考圖中找不到指定的模型")
    source = data.get("resourceSources", {}).get("model", {}).get(name, "")
    match = re.search(r"(?:modelVersionId=|/download/models/)([0-9]+)", source)
    return dict(hash=model_hash(data, name), versionId=match[1] if match else None)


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
        installable=bool(installable
                         and str(file.get("name") or "").lower().endswith(".safetensors")
                         and re.fullmatch(r"[0-9a-fA-F]{64}", (file.get("hashes") or {}).get("SHA256") or "")),
        page=f"https://civitai.com/models/{model.get('id')}?modelVersionId={version.get('id')}",
    )


def find(p, studio):
    try:
        candidates = _find(p, studio, _auth(p.get("apiKey")))
        for candidate in candidates:
            sha = candidate.get("alternateSha256")
            if sha:
                root = studio.ROOT / "shared_models/checkpoints"
                key = (Path("Civitai") / sha / basename(candidate["file"])).as_posix()
                if (root / key).is_file() and studio.db.execute(
                    "select 1 from desktop_meta where kind='civitaiCheckpoint' and id=?", (key,)
                ).fetchone():
                    candidate["installedPath"] = str(root / key)
                    _link_alternate(studio, key, p.get("name") or "")
        return candidates
    except PermissionError:
        return {"authRequired": True}


def _link_alternate(studio, key, name):
    """補上發布檔和參考圖模型名稱的關聯。

    較早下載的發布檔登錄裡沒有 alternateFor，參考資源會一直顯示未安裝；展開模型列查詢來源時
    認出已安裝的發布檔，就在這裡補記一次，不必重新下載。查詢操作本身不開交易，這裡自己開短交易。
    """
    if not name:
        return
    with studio.db:
        studio.db.execute("begin immediate")
        row = studio.db.execute("select data from desktop_meta where kind='civitaiCheckpoint' and id=?", (key,)).fetchone()
        if not row:
            return
        record = json.loads(row[0])
        linked = set(record.get("alternateFor") or [])
        if name in linked:
            return
        record["alternateFor"] = sorted(linked | {name})
        studio.db.execute("update desktop_meta set data=? where kind='civitaiCheckpoint' and id=?", (json.dumps(record), key))


def _find(p, studio, headers):
    name = p.get("name") or ""
    checkpoint = p.get("op") == "findCivitaiModel"
    reference = (_reference_model if checkpoint else _reference_lora)(studio, p.get("art"), name)
    digest = reference.get("hash")
    if digest:
        version = _get("/model-versions/by-hash/" + digest.upper(), allow_missing=True, headers=headers)
        if version is not None and (not checkpoint or (version.get("model") or {}).get("type") == "Checkpoint"):
            model = dict(version.get("model") or {}, id=version["modelId"])
            file = next((f for f in _files(version, checkpoint) if _hash_matches(f, digest)), {})
            if file or not checkpoint:
                return [_candidate(model, version, file, "hash", bool(file))]

    if reference.get("versionId"):
        version = _get("/model-versions/" + reference["versionId"], allow_missing=True, headers=headers)
        if version is not None and (not checkpoint or (version.get("model") or {}).get("type") == "Checkpoint"):
            file = _version_file(version, name, digest, True, checkpoint)
            model = dict(version.get("model") or {}, id=version["modelId"])
            if checkpoint and digest and not file:
                return [_alternate_candidate(model, version, reference, name, "version")]
            return [_candidate(model, version, file or {}, "version", bool(file))]

    target = file_stem(plain(name))
    found = {}
    if checkpoint:
        title = basename(name).removesuffix(".safetensors").split("_")[0]
        queries = dict.fromkeys([file_stem(name), re.sub(r"(?<=[a-z])(?=[A-Z])", " ", title)])
    else:
        queries = _queries(name)
    for query in queries:
        data = _get("/models", query=query, types="Checkpoint" if checkpoint else "LORA", limit=20, headers=headers)
        for model in data.get("items") or []:
            if checkpoint and model.get("type") != "Checkpoint":
                continue
            for version in model.get("modelVersions") or []:
                files = _files(version, checkpoint)
                if checkpoint and digest:
                    match = next((f for f in files if _hash_matches(f, digest)), None)
                    if match:
                        found[version["id"]] = _candidate(model, version, match, "hash", True)
                        continue
                file = next((f for f in files
                             if file_stem(f.get("name") or "") == target), None)
                if file:
                    confirmed = not digest or _hash_matches(file, digest)
                    found[version["id"]] = _candidate(model, version, file, "name", confirmed)
                    if checkpoint and not confirmed:
                        found[version["id"]] = _alternate_candidate(model, version, reference, name, "name")
                elif checkpoint and _compact(name) == _compact(str(model.get("name") or "") + str(version.get("name") or "")):
                    found[version["id"]] = _alternate_candidate(model, version, reference, name, "name")
                elif target == str(model.get("name") or "").strip().casefold():
                    found.setdefault(version["id"], _candidate(model, version, {}, "name", False))
        if found and (not checkpoint or not digest or any(row["installable"] for row in found.values())):
            break
    return sorted(found.values(), key=lambda row: not row["installable"])[:5]


def _compact(name):
    return re.sub(r"[\W_]+", "", file_stem(name))


def _alternate_candidate(model, version, reference, name, matched_by):
    # An explicit version or a combined model/version title can identify a renamed primary file.
    same_version = (str(version["id"]) == reference.get("versionId")
                    or _compact(name) == _compact(str(model.get("name") or "") + str(version.get("name") or "")))
    file = _version_file(version, name, None, same_version, True) or {}
    candidate = _candidate(model, version, file, matched_by, False)
    sha = (file.get("hashes") or {}).get("SHA256") or ""
    if reference.get("hash") and re.fullmatch("[0-9a-fA-F]{64}", sha) and not _hash_matches(file, reference["hash"]):
        candidate.update(hashMismatch=True, alternateSha256=sha.lower())
    return candidate


def _files(version, checkpoint):
    return [f for f in version.get("files") or [] if not checkpoint or f.get("type") == "Model"]


def _version_file(version, name, digest, embedded, checkpoint=False):
    files = [f for f in _files(version, checkpoint) if str(f.get("name") or "").lower().endswith(".safetensors")]
    if digest:
        return next((f for f in files if _hash_matches(f, digest)), None)
    target = file_stem(plain(name))
    matched = next((f for f in files if file_stem(f["name"]) == target), None)
    if embedded and not matched:
        return next((f for f in files if f.get("primary")), files[0] if len(files) == 1 else None)
    return matched


def install(p, studio):
    """下載使用者選定的 Civitai 版本；伺服器端重新核對檔名與基底，不信任前端傳來的連結。"""
    name = p.get("name") or ""
    checkpoint = p.get("op") == "installReferenceModel"
    reference = (_reference_model if checkpoint else _reference_lora)(studio, p.get("art"), name)
    digest = reference.get("hash")
    version_id = str(p.get("civitaiVersion") or "")
    if not version_id.isdigit():
        raise ValueError("請選擇 Civitai 版本")
    headers = _auth(p.get("apiKey"))
    try:
        version = _get(f"/model-versions/{version_id}", headers=headers)
        model = _get(f"/models/{int(version['modelId'])}", headers=headers)
    except PermissionError:
        return {"authRequired": True}
    if checkpoint and model.get("type") != "Checkpoint":
        raise ValueError("這個 Civitai 版本不是 checkpoint 模型")
    if not checkpoint and str(model.get("type", "")).lower() not in ("lora", "locon", "lycoris"):
        raise ValueError("這個 Civitai 版本不是 LoRA 權重")
    file = _version_file(version, name, digest, reference.get("versionId") == version_id, checkpoint)
    alternate = p.get("alternateSha256")
    if alternate is not None:
        if not checkpoint or not digest or file:
            raise ValueError("候選模型已變更，請重新查詢")
        candidate = _alternate_candidate(model, version, reference, name, "name")
        if not candidate.get("alternateSha256") or candidate["alternateSha256"] != alternate:
            raise ValueError("候選模型已變更，請重新查詢")
        file = next(f for f in _files(version, True) if f.get("name") == candidate["file"]
                    and str((f.get("hashes") or {}).get("SHA256")).lower() == alternate)
    if digest and not file:
        raise ValueError("這個 Civitai 版本的檔案與參考圖的權重雜湊不符")
    if not file:
        raise ValueError("這個 Civitai 版本沒有同名的檔案")
    filename = basename(file["name"])
    expected = str((file.get("hashes") or {}).get("SHA256") or "").lower()
    if not filename.lower().endswith(".safetensors") or re.search(r'[<>:"/\\|?*\x00-\x1f]', filename) or not re.fullmatch(r"[0-9a-f]{64}", expected):
        raise ValueError("Civitai 檔案資訊不完整，無法核對")
    from reference_download import CivitaiAuthorizationRequired, install_verified
    page = f"https://civitai.com/models/{version.get('modelId')}?modelVersionId={version_id}"
    link = file.get("downloadUrl") or f"https://civitai.com/api/download/models/{version_id}"
    location = urlsplit(link)
    if location.scheme != "https" or location.netloc != "civitai.com" or location.path != f"/api/download/models/{version_id}":
        raise ValueError("Civitai 回傳的下載網址無效")
    from reference_download import task_info
    task = task_info(p, "model" if checkpoint else "lora")
    if checkpoint:
        from reference_download import install_checkpoint
        try:
            # 基底（baseModel）與名稱記在登錄上：圖片生成用它判斷模型家族、顯示模型名稱
            title = " ".join(part for part in (str(model.get("name") or "").strip(), str(version.get("name") or "").strip()) if part)
            return install_checkpoint(studio, filename, link, expected, headers, None if alternate else name, page, file["hashes"],
                                      alternate_for=name if alternate else None, task=task,
                                      info=dict(base=str(version.get("baseModel") or ""), name=title))
        except CivitaiAuthorizationRequired:
            return {"authRequired": True}
    from lora_source import civitai_info
    info = civitai_info(model, dict(version, id=int(version_id)), version["modelId"])
    usage = model.get("allowCommercialUse")
    terms = []
    if isinstance(usage, list):
        terms.append("Commercial use: " + (", ".join(map(str, usage)) or "none"))
    for field, label in (("allowDerivatives", "Derivatives"), ("allowNoCredit", "Use without attribution"),
                         ("allowDifferentLicense", "Different license")):
        if isinstance(model.get(field), bool):
            terms.append(label + ": " + ("yes" if model[field] else "no"))
    info["licenseText"] = " · ".join(terms) or page
    info["alias"] = name
    try:
        result = install_verified(studio, filename, link, expected, headers=headers, page=page, info=info, task=task)
    except CivitaiAuthorizationRequired:
        return {"authRequired": True}
    from civitai_cover import install as install_cover
    return {**result, "page": page, "coverStatus": install_cover(studio, result, model, version, page)}
