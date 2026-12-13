"""Lightweight invalidation tokens shared by the desktop and web interfaces."""
import hashlib
import os
from pathlib import Path


class CatalogConflict(ValueError):
    """A stale client tried to overwrite another edit."""


def file_version(paths):
    digest = hashlib.sha256()
    for path in sorted(paths):
        try:
            stat = path.stat()
        except FileNotFoundError:
            continue
        digest.update(os.fsencode(path))
        digest.update(f"|{stat.st_mtime_ns}|{stat.st_size}\n".encode())
    return digest.hexdigest()


def media_files(root, extensions):
    for directory, folders, files in os.walk(root):
        for name in folders.copy():
            folder = Path(directory) / name
            try:
                skip = folder.is_symlink() or getattr(folder.lstat(), "st_file_attributes", 0) & 1024
            except FileNotFoundError:
                skip = True
            if skip:
                folders.remove(name)
        yield from (Path(directory) / name for name in files if Path(name).suffix.lower() in extensions)


def versions(studio, with_files):
    db = studio.db
    result = dict(db.execute("select domain, version from catalog_revision"))
    if with_files:
        result["artFiles"] = file_version(media_files(studio.ROOT / "external_artworks", {".jpg", ".jpeg", ".png", ".webp"}))
        result["loraFiles"] = file_version([
            *media_files(studio.ROOT / "shared_models/loras", {".safetensors"}),
            *media_files(studio.ROOT / "shared_models/checkpoints", {".safetensors", ".sft"}),
        ])
        gallery_paths = [*(studio.ROOT / "configs/reference-galleries").glob("*.json"),
                         *(studio.WORK / "reference-catalogs").glob("*.json")]
        for kind in ("pose", "outfit"):
            gallery_paths.extend(media_files(studio.WORK / "references" / kind, {".jpg", ".jpeg", ".png", ".webp", ".bmp"}))
        result["galleries"] = file_version(gallery_paths)
        folders = studio.WORK / "characters"
        result["diagnostics"] = file_version([*folders.glob("*/datasets/*"), *folders.glob("*/datasets/*/.build.json")])
    return result


_MISSING = object()


def merge_changes(base, desired, current, field=""):
    """Three-way merge independent fields and ID-keyed list edits under the write transaction."""
    if desired == base:
        return current
    if current == base or current == desired:
        return desired
    if field == "updatedAt" and type(desired) in (int, float) and type(current) in (int, float):
        return max(desired, current)
    if all(isinstance(value, dict) for value in (base, desired, current)):
        result = dict(current)
        for key in base.keys() | desired.keys():
            merged = merge_changes(base.get(key, _MISSING), desired.get(key, _MISSING),
                                   current.get(key, _MISSING), key)
            if merged is _MISSING:
                result.pop(key, None)
            else:
                result[key] = merged
        return result
    if all(isinstance(value, list) for value in (base, desired, current)):
        def keyed(items):
            if any(not isinstance(item, dict) or "id" not in item for item in items):
                return None
            by_id = {item.get("jobId") or item["id"]: item for item in items}
            return by_id if len(by_id) == len(items) else None
        maps = [keyed(items) for items in (base, desired, current)]
        if all(mapping is not None for mapping in maps):
            merged = merge_changes(*maps)
            return [merged[k] for k in dict.fromkeys([*maps[2], *maps[1]]) if k in merged]
    raise CatalogConflict("此欄位已由其他分頁修改，請核對最新內容：" + str(field))
