"""Install a selected Krea 2 LoRA from the workstation's indexed sources."""

import hashlib
import json
import os
from pathlib import Path
import re
import tempfile

import requests
from safetensors import safe_open

from lora_names import path_key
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
    return install_verified(studio, entry["name"], link, expected, size=size)


def install_verified(studio, filename, link, expected, *, size=None, headers=None, page=None):
    root = (studio.ROOT / "shared_models/loras").resolve(strict=True)
    folder = root / "K2"
    if (not filename.lower().endswith(".safetensors") or re.search(r'[<>:"/\\|?*\x00-\x1f]', filename)
            or Path(filename).is_reserved() or folder.resolve() != folder):
        raise ValueError("K2 下載位置無效")
    folder.mkdir(exist_ok=True)
    target = folder / filename
    if target.resolve() != target:
        raise ValueError("下載檔案位置已變更")

    def stamp(path):
        stat = path.stat()
        return stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns

    partial = None
    verified_stamp = None
    try:
        if target.exists():
            verified_stamp = stamp(target)
            if studio.digest(target) != expected:
                raise ValueError("K2 已有同名但內容不同的檔案")
        else:
            with requests.get(link, headers=headers, stream=True, timeout=(20, 90)) as res:
                if headers and res.status_code in (401,403):
                    raise ValueError("下載需要 Civitai 授權，請確認 CIVITAI_API_TOKEN")
                res.raise_for_status()
                sha = hashlib.sha256()
                with tempfile.NamedTemporaryFile(dir=folder, suffix=".partial", delete=False) as stream:
                    partial = Path(stream.name)
                    for chunk in res.iter_content(1024 * 1024):
                        stream.write(chunk)
                        sha.update(chunk)
                        if size is not None and stream.tell() > size:
                            raise ValueError("下載檔案大小與來源不符")
                    if (size is not None and stream.tell() != size) or sha.hexdigest() != expected:
                        raise ValueError("檔案驗證失敗，請重試")
        with safe_open(str(partial or target), framework="np") as tensors:
            if not tensors.keys():
                raise ValueError("來源檔案沒有模型權重")

        aliases = []
        if not page:
            from lora_aliases import civitai_names
            aliases = civitai_names(expected)
        with studio.db:
            studio.db.execute("begin immediate")
            if verified_stamp is not None and (not target.is_file() or stamp(target) != verified_stamp):
                raise ValueError("已驗證的權重檔已變更，請重試")
            if partial:
                try:
                    os.link(partial, target)
                except FileExistsError:
                    if studio.digest(target) != expected:
                        raise ValueError("K2 已有同名但內容不同的檔案")
            key = "K2/" + target.resolve(strict=True).name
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
            profile.update(path="loras/" + key, url=page or link, sha256=expected)
            if aliases is not None or known_aliases:
                names = {n.casefold(): n for n in [*known_aliases, *(aliases or [])]}
                names.pop(filename.casefold(), None)
                profile["aliases"] = list(names.values())
            studio.db.execute("insert or replace into downloaded_k2 values(?,?)", (key,json.dumps(profile)))
        return dict(path=str(target), sha256=expected)
    except requests.RequestException as exc:
        code = exc.response.status_code if exc.response is not None else type(exc).__name__
        raise ValueError(f"無法從來源下載（{code}），可重試或開啟來源頁") from None
    finally:
        if partial:
            partial.unlink(missing_ok=True)
