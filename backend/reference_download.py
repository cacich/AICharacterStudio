"""Install a selected Krea 2 LoRA from the workstation's indexed sources."""

import hashlib
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.parse import urlsplit

import requests
from safetensors import safe_open

import download_tasks
from lora_names import basename, path_key
from reference_resources import k2_match, k2_sources


def install(p, studio):
    record = studio.db.execute("select payload from desktop_art where id=?", (p["art"],)).fetchone()
    data = json.loads(record[0]) if record else {}
    name = p["name"]
    lora = next((v for v in data.get("loras", []) if v.get("name") == name), None)
    if not lora:
        raise ValueError("參考圖中找不到指定的 LoRA")
    embedded = data.get("resourceSources", {}).get("lora", {}).get(name)
    entry = k2_match(k2_sources(studio.ROOT), name, embedded, lora.get("hash"))
    if not entry or (entry.get("candidate") and not p.get("acceptCandidate")):
        raise ValueError("請選取有對應來源的 K2 LoRA，並確認近似來源")
    expected, link, size = entry.get("sha256"), entry["url"], None
    try:
        if not expected:
            pointer = link.replace("/resolve/", "/raw/", 1)
            with requests.get(pointer, stream=True, timeout=(15, 45)) as res:
                res.raise_for_status()
                info = res.raw.read(512).decode("ascii")
            match = re.fullmatch(r"version https://git-lfs.github.com/spec/v1\s+oid sha256:([0-9a-f]{64})\s+size (\d+)\s*", info)
            if not match:
                raise ValueError("來源沒有可核對的檔案雜湊")
            expected, size = match[1], int(match[2])

    except requests.RequestException as exc:
        raise ValueError("無法取得來源的檔案雜湊") from exc
    return install_verified(studio, entry["name"], link, expected, size=size, task=task_info(p, "lora"))


def task_info(p, resource):
    """下載進度紀錄要顯示的來源：哪張參考圖、清單上的哪個名稱。"""
    return dict(resource=resource, art=str(p.get("art") or ""), name=str(p.get("name") or ""))


class CivitaiAuthorizationRequired(PermissionError):
    pass


def _catalog_source(studio, key, sha, info, register_anima):
    db = studio.db
    row = db.execute("select data from desktop_meta where kind='lora' and id=?", (key,)).fetchone()
    existing = json.loads(row[0]) if row else {}
    fields = {k: info[k] for k in ("name", "author", "source", "type", "triggers", "tags", "note") if info.get(k)}
    fields.update(base=info["base"] or info["baseRaw"], license=info["licenseText"])
    fields.update(existing)
    fields.update(organized=True, hash=sha, sourceVersion=info["version"])
    fields["sourceAliases"] = sorted(set(existing.get("sourceAliases", [])) | {basename(info["alias"])})
    db.execute("insert or replace into desktop_meta values('lora',?,?)", (key, json.dumps(fields)))
    if register_anima and not db.execute(
        "select 1 from records where kind in ('model','lora') and lower(json_extract(data,'$.registered'))=lower(?)",
        (key,),
    ).fetchone():
        studio.save("lora", "", dict(registered=key, architecture="Anima", version=info["version"],
                                      category=info.get("type") or "Style", source=info["source"],
                                      license=fields["license"], sha256=sha))


def _register_k2(studio, key, filename, expected, link, aliases):
    studio.db.create_function("lora_path_key", 1, path_key, deterministic=True)
    matches = studio.db.execute(
        "select name,profile from downloaded_k2 where lora_path_key(name)=? order by name=?",
        (path_key(key), key),
    ).fetchall()
    profile = dict(architecture="Krea 2", strength=1, clipStrength=1)
    known_aliases = []
    for old_key, raw in matches:
        existing = json.loads(raw)
        if (existing.get("sha256") or "").lower() == expected:
            profile.update(existing)
            known_aliases.extend(existing.get("aliases") or [])
        if old_key != key:
            studio.db.execute("delete from downloaded_k2 where name=?", (old_key,))
    profile.update(path="loras/" + key, url=link, sha256=expected)
    if aliases is not None or known_aliases:
        names = {n.casefold(): n for n in [*known_aliases, *(aliases or [])]}
        names.pop(filename.casefold(), None)
        profile["aliases"] = list(names.values())
    studio.db.execute("insert or replace into downloaded_k2 values(?,?)", (key,json.dumps(profile)))


def _content_length(res):
    try:
        value = int((getattr(res, "headers", None) or {}).get("Content-Length") or 0)
    except (TypeError, ValueError):
        return None
    return value or None


def _display_source(link, page):
    """進度紀錄只記來源網頁或主機名稱；下載網址可能帶簽章參數，不寫進資料庫。"""
    return page or urlsplit(link).hostname or ""


@contextmanager
def verified_weight(studio, folder, filename, link, expected, headers, size=None, task=None, page=None):
    """下載並核對權重；task（resource、art、name）有值時，真正下載的期間在 records 留一筆進度。

    同名檔案已在本機、只需要核對雜湊時不建立進度紀錄。
    """
    if (not filename.lower().endswith(".safetensors") or re.search(r'[<>:"/\\|?*\x00-\x1f]', filename)
            or Path(filename).is_reserved() or folder.resolve() != folder):
        raise ValueError("權重下載位置無效")
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / filename
    if target.resolve() != target:
        raise ValueError("下載檔案位置已變更")

    def stamp(path):
        stat = path.stat()
        return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns

    partial = None
    verified_stamp = None
    progress = None

    def drop_partial():
        if partial:
            partial.unlink(missing_ok=True)

    try:
        if target.exists():
            verified_stamp = stamp(target)
            if studio.digest(target) != expected:
                raise ValueError("已有同名但內容不同的權重檔")
        else:
            if task:
                progress = download_tasks.start(
                    studio, resource=task["resource"], art=task["art"], name=task["name"], file=filename,
                    target=download_tasks._relative(studio, target) or str(target),
                    source=_display_source(link, page), total=size)
            with requests.get(link, headers=headers, stream=True, timeout=(20, 90)) as res:
                if headers and res.status_code in (401,403):
                    raise CivitaiAuthorizationRequired()
                res.raise_for_status()
                if headers and "text/html" in getattr(res, "headers", {}).get("Content-Type", ""):
                    raise CivitaiAuthorizationRequired()
                if progress:
                    progress.expect(_content_length(res))
                sha = hashlib.sha256()
                with tempfile.NamedTemporaryFile(dir=folder, suffix=".partial", delete=False) as stream:
                    partial = Path(stream.name)
                    if progress:
                        progress.attach(partial)
                    for chunk in res.iter_content(1024 * 1024):
                        stream.write(chunk)
                        sha.update(chunk)
                        if size is not None and stream.tell() > size:
                            raise ValueError("下載檔案大小與來源不符")
                        if progress:
                            progress.advance(stream.tell())
                    if progress:
                        progress.advance(stream.tell(), force=True)
                    if (size is not None and stream.tell() != size) or sha.hexdigest() != expected:
                        raise ValueError("檔案驗證失敗，請重試")

        def publish():
            if verified_stamp is not None and (not target.is_file() or stamp(target) != verified_stamp):
                raise ValueError("已驗證的權重檔已變更，請重試")
            if partial:
                try:
                    os.link(partial, target)
                except FileExistsError:
                    if studio.digest(target) != expected:
                        raise ValueError("已有同名但內容不同的權重檔")

        yield target, partial or target, publish
        # 登錄完成（呼叫端的交易已提交）才算下載完成
        drop_partial()
        if progress:
            progress.done()
    except CivitaiAuthorizationRequired:
        if progress:
            progress.discard()
        raise
    except download_tasks.DownloadCancelled:
        drop_partial()
        progress.cancelled()
        raise
    except requests.RequestException as exc:
        code = exc.response.status_code if exc.response is not None else type(exc).__name__
        message = f"無法從來源下載（{code}），可重試或開啟來源頁"
        drop_partial()
        if progress and progress.cancel_requested():
            # 取消時正卡在等資料，逾時後才走到這裡：仍算使用者取消
            progress.cancelled()
            raise download_tasks.DownloadCancelled() from None
        if progress:
            progress.fail(message)
        raise ValueError(message) from None
    except BaseException as exc:
        drop_partial()
        if progress:
            progress.fail(download_tasks.failure_message(exc))
        raise
    finally:
        if progress:
            progress.close()
        drop_partial()


def install_catalog_model(p, studio):
    from reference_resources import catalog_entries, catalog_model, model_downloads, model_hash
    row = studio.db.execute("select payload from desktop_art where id=?", (p["art"],)).fetchone()
    data = json.loads(row[0]) if row else {}
    name = p["name"]
    if name not in data.get("models", []):
        raise ValueError("參考圖中找不到指定的模型")
    source = data.get("resourceSources", {}).get("model", {}).get(name)
    entry = catalog_model(model_downloads(catalog_entries(studio.ROOT)), name, source, model_hash(data, name))
    if not entry:
        raise ValueError("找不到可驗證的模型下載來源")
    dest = studio.ROOT / "shared_models" / entry["path"]
    expected = entry["sha256"].lower()
    with verified_weight(studio, dest.parent, dest.name, entry["url"], expected, None, task=task_info(p, "model"),
                         page=entry["url"].replace("/resolve/", "/blob/", 1)) as (target, content, publish):
        with safe_open(str(content), framework="np") as tensors:
            if not tensors.keys():
                raise ValueError("來源檔案沒有模型權重")
        publish()
        return dict(path=str(target), sha256=expected)


def install_checkpoint(studio, filename, link, expected, headers, alias, page, hashes, *, alternate_for=None, task=None, info=None):
    """alternate_for：雜湊和參考圖記錄不同的發布檔，是替參考圖上的哪個模型名稱下載的。
    記在登錄上，參考資源才能把它顯示成「已安裝發布檔」，不會一直顯示未安裝。
    info：Civitai 的 base（baseModel）與 name（模型與版本名稱），記在登錄上，圖片生成用來顯示名稱與判斷家族；
    家族（family、variant）在這裡由檔頭與 base 一起判斷後記下。"""
    root = studio.ROOT / "shared_models/checkpoints"
    folder = root / "Civitai" / expected
    with verified_weight(studio, folder, filename, link, expected, headers, task=task, page=page) as (target, content, publish):
        with safe_open(str(content), framework="np") as tensors:
            if not tensors.keys():
                raise ValueError("來源檔案沒有模型權重")
        with studio.db:
            studio.db.execute("begin immediate")
            key = target.relative_to(root).as_posix()
            row = studio.db.execute("select data from desktop_meta where kind='civitaiCheckpoint' and id=?", (key,)).fetchone()
            existing = json.loads(row[0]) if row else {}
            aliases = existing.get("aliases", [])
            if alias and alias not in aliases:
                aliases.append(alias)
            record = dict(file=key, aliases=sorted(aliases), sha256=expected, page=page,
                          hashes=[v.lower() for v in hashes.values() if isinstance(v, str)])
            linked = set(existing.get("alternateFor", [])) | ({alternate_for} if alternate_for else set())
            if linked:
                record["alternateFor"] = sorted(linked)
            for field in ("base", "name"):
                value = str((info or {}).get(field) or existing.get(field) or "").strip()
                if value:
                    record[field] = value
            from model_families import describe_checkpoint
            # 檔頭看內容本身（還沒發布到正式檔名前的暫存檔），沒有記錄的家族也能判斷
            described = describe_checkpoint(studio.db, studio.ROOT, key, Path(content), record)
            record.update(family=described["family"], variant=described["variant"])
            studio.db.execute("insert or replace into desktop_meta values('civitaiCheckpoint',?,?)", (key, json.dumps(record)))
            publish()
        return dict(path=str(target), sha256=expected, page=page)


def install_verified(studio, filename, link, expected, *, size=None, headers=None, page=None, info=None, task=None):
    root = (studio.ROOT / "shared_models/loras").resolve(strict=True)
    base = info["base"] if info else "Krea 2"
    if base == "Anima":
        folder = root
    elif base == "Krea 2":
        folder = root / "K2"
    else:
        folder = root / "Civitai" / expected
    with verified_weight(studio, folder, filename, link, expected, headers, size, task=task, page=page) as (target, content, publish):
        with safe_open(str(content), framework="np") as tensors:
            if not tensors.keys():
                raise ValueError("來源檔案沒有模型權重")
            register_anima = base == "Anima" and studio.ordinary_anima_lora(tensors)

        aliases = [basename(info["alias"])] if info else []
        if not page:
            from lora_aliases import civitai_names
            aliases = civitai_names(expected)
        with studio.db:
            studio.db.execute("begin immediate")
            key = target.relative_to(root).as_posix()
            if info:
                _catalog_source(studio, key, expected, info, register_anima)
            if base == "Krea 2":
                _register_k2(studio, key, filename, expected, page or link, aliases)
            publish()
        return dict(path=str(target), sha256=expected, catalogOnly=base != "Krea 2" and not register_anima)
