"""Build the offline text indexes. Reads HTML and JSON only, never image URLs."""
import argparse
import ctypes
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCES = [
    ("pose", "AI Pose Gallery", "https://ai-pose-gallery.pages.dev/",
     "https://raw.githubusercontent.com/anhao/ai-pose-gallery-zh/main/data/pose-zh.json"),
    ("anime", "AI Costume Anime Gallery", "https://ai-costume-anime-gallery.pages.dev/",
     "https://raw.githubusercontent.com/Deeyu/ai-costume-gallery-zh/main/costume-anime/data/costume-zh.json"),
]


def traditional(value):
    if not value:
        return ""
    buffer = ctypes.create_unicode_buffer(len(value) * 2 + 1)
    if not ctypes.windll.kernel32.LCMapStringEx("zh-TW", 0x04000000, value, len(value), buffer, len(buffer), None, None, 0):
        raise ValueError("無法轉換繁體中文")
    return buffer.value


def build(key, label, site, translation, local):
    if local:
        def read(suffix):
            return json.loads((local / f"studio-{key}-{suffix}.json").read_text("utf-8-sig"))
        official, chinese = read("official"), read("meta")
    else:
        with urlopen(site, timeout=35) as response:
            html = response.read().decode()
        official, _ = json.JSONDecoder().raw_decode(html.split("const D=", 1)[1].lstrip())
        with urlopen(translation, timeout=35) as response:
            chinese = json.load(response)
    lookup = {entry["id"]: entry for entry in chinese}
    items = []
    for original in official:
        ident = original["id"]
        entry = lookup.get(ident, {})
        pose = key == "pose"
        tags = entry.get("关键词") or []
        title = (entry.get("姿势名称") or original["ポーズ名"]) if pose else ("、".join(tags) or original["キーワード"])
        items.append(dict(id=ident, name=traditional(title), category=traditional(entry.get("分类") or original.get("分類") or original.get("カテゴリ")),
                          family=traditional(entry.get("体系") or original.get("系統")), angle=traditional(entry.get("角度") or original.get("アングル")),
                          group=ident.rsplit("_", 1)[0] if pose else ident, keywords=original.get("キーワード", ""),
                          aliases=" ".join(filter(None, [entry.get("检索"), original.get("ポーズ名"), original.get("分類"), original.get("アングル"), original.get("カテゴリ")])),
                          original=site + original["原寸"]))
    if not items or len({item["id"] for item in items}) != len(items):
        raise ValueError("目錄為空或包含重複 ID")
    folder = ROOT / "configs/reference-galleries"
    folder.mkdir(exist_ok=True)
    dest = folder / f"{key}.json"
    manifest = dict(source=key, label=label, kind="pose" if key == "pose" else "outfit", website=site, translation=translation, items=items)
    temp = dest.with_suffix(".tmp")
    temp.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    temp.replace(dest)
    print(key, len(items))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--local", type=Path, help="Directory containing saved studio-{pose,anime}-{official,meta}.json")
    args = parser.parse_args()
    for source in SOURCES:
        build(*source, args.local)
