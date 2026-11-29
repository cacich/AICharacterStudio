"""Local pose and outfit catalogs, shared by both generation interfaces."""
import asyncio
import base64
import json
import re
from pathlib import Path
from tempfile import NamedTemporaryFile

ORIGINALS = {
    "pose": ("pose", "https://ai-pose-gallery.pages.dev/img/"),
    "anime": ("outfit", "https://ai-costume-anime-gallery.pages.dev/png/"),
}
LIMIT = 59 * 1024 * 1024


def catalog(s, kind):
    entries = {}
    by_origin = {}
    for folder in (s.ROOT / "configs/reference-galleries", s.WORK / "reference-catalogs"):
        for path in sorted(folder.glob("*.json")):
            manifest = json.loads(path.read_text("utf-8-sig"))
            if manifest["kind"] != kind:
                continue
            for item in manifest["items"]:
                key = manifest["source"] + ":" + item["id"]
                if key in entries:
                    raise ValueError("圖庫索引有重複編號：" + key)
                entries[key] = {**item, "key": key, "library": manifest["label"]}
                if item.get("original"):
                    by_origin[item["original"]] = key

    for ident, raw in s.db.execute(
        "select id,data from records where kind='reference' and json_extract(data,'$.source')=? order by created", (kind,)
    ):
        data = json.loads(raw)
        if not s.inside(data["path"]).is_file():
            continue
        keys = [k for k in data.get("galleryKeys", []) if k in entries]
        legacy = by_origin.get(data.get("origin"))
        if legacy:
            keys.append(legacy)
        if not keys:
            key = "local:" + ident
            entries[key] = dict(key=key, id=ident, name=data["name"], library=data.get("gallerySource") or "本機匯入",
                                category=data.get("galleryCategory", ""), keywords=data.get("keywords", ""))
            keys = [key]
        for key in keys:
            entries[key].update(file=ident, width=data["width"], height=data["height"])
    return entries


def import_one(s, p, kind, entries):
    key = p.get("key")
    item = entries.get(key)
    if key and not item:
        raise ValueError("找不到圖庫項目")
    if item and item.get("file"):
        return item["file"]
    with NamedTemporaryFile(dir=s.WORK, delete=False) as tmp:
        path = Path(tmp.name)
    try:
        if p.get("bytes"):
            data = base64.b64decode(p["bytes"], validate=True)
            if len(data) > LIMIT:
                raise ValueError("參考圖上限為 59 MB")
            path.write_bytes(data)
        else:
            source, _, ident = (key or "").partition(":")
            if not item or source not in ORIGINALS or ORIGINALS[source][0] != kind or not re.fullmatch(r"[\w-]+", ident, re.ASCII):
                raise ValueError("請匯入本機圖片")
            url = ORIGINALS[source][1] + ident + ".png"
            if item.get("original") != url:
                raise ValueError("此素材請從本機匯入")
            from gallery_picker import download_original
            asyncio.run(download_original(kind, ident, url, path, LIMIT))

        with s.db:
            s.db.execute("begin immediate")
            # Another selection may have finished while this file was being read.
            if key:
                saved = s.db.execute("select id,data from records where kind='reference' and json_extract(data,'$.source')=? "
                                     "and exists(select 1 from json_each(records.data,'$.galleryKeys') where value=?)", (kind, key))
                for ident, raw in saved:
                    if s.inside(json.loads(raw)["path"]).is_file():
                        return ident
            name = item["name"] if item else str(p.get("name") or "本機參考")[:240]
            ident = s.save_reference(path, kind, name, (item or {}).get("original", ""), (item or {}).get("keywords", ""))
            record = s.get(ident)
            data = record["data"]
            if key:
                data["galleryKeys"] = sorted(set([*data.get("galleryKeys", []), key]))
            else:
                data.update(gallerySource=str(p.get("library") or "本機匯入")[:120],
                            galleryCategory=str(p.get("category") or "")[:120], keywords=str(p.get("keywords") or "")[:2000])
            s.update(ident, data, record["status"])
            return ident
    finally:
        path.unlink(missing_ok=True)


def dispatch(p, s):
    kind = p.get("kind")
    if kind not in ("pose", "outfit"):
        raise ValueError("未知的圖庫類型")
    entries = catalog(s, kind)
    if p["op"] == "referenceGalleryImport":
        return import_one(s, p, kind, entries)
    return list(entries.values())
