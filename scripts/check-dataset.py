"""Regression checks using a disposable catalog and original geometric fixtures."""

import json
from contextlib import ExitStack, closing
import shutil
import sqlite3
from unittest.mock import patch
import sys
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import studio


def rejected(fn, match):
    try:
        fn()
    except ValueError as e:
        assert match in str(e), str(e)
        return
    raise AssertionError("Expected rejection: " + match)


with tempfile.TemporaryDirectory() as temp, ExitStack() as resources:
    studio.WORK = Path(temp)
    database = Path(temp) / "catalog.sqlite"
    resources.enter_context(closing(studio.initialize(database)))
    char = studio.action(
        "character", {"name": "A", "game": "fixture", "trigger": "testbot"}
    )
    other = studio.action("character", {"name": "B", "game": "second", "trigger": "b"})
    f = Path(temp) / "original.png"
    img = Image.new("RGB", (256, 256), "teal")
    ImageDraw.Draw(img).rectangle((60, 50, 180, 160), fill="yellow")
    img.save(f)
    first = studio.image_record(char, f, "original.png", "Official", "test drawing")
    original = studio.get(first)["data"]
    duplicate = studio.image_record(char, f, "copy.png", "Synthetic", "test")
    rejected(lambda: studio.get(first, "image", other), "找不到")
    rejected(lambda: studio.snapshot(char, {}), "人工核准")
    studio.action(
        "review",
        {
            "character": char,
            "ids": [first, duplicate],
            "status": "Approved",
            "caption": "teal background，TESTBOT\nyellow square",
            "included": True,
        },
    )
    rejected(lambda: studio.snapshot(char, {}), "重複圖片")
    studio.action(
        "review", {"character": char, "ids": [duplicate], "status": "Rejected"}
    )
    img.putpixel((0, 0), (5, 10, 15))
    img.save(f)
    near = studio.image_record(
        char, f, "variant.png", "Corrected", "QA", {"lineage": original["lineage"]}
    )
    studio.action(
        "review",
        {
            "character": char,
            "ids": [near],
            "status": "Approved",
            "caption": "yellow square",
            "validation": True,
            "included": True,
        },
    )
    rejected(lambda: studio.snapshot(char, {}), "近似圖")
    studio.action(
        "review", {"character": char, "ids": [near], "status": "Needs Correction"}
    )
    snap = studio.snapshot(char, {})
    rec = studio.get(snap)["data"]
    path = studio.inside(rec["path"])
    assert json.loads(path.read_text("utf8"))["images"][0]["caption"] == "testbot, teal background, yellow square"
    old = path.read_bytes()
    studio.action(
        "review", {"character": char, "ids": [first], "caption": "revised later"}
    )
    assert path.read_bytes() == old and studio.digest(path) == rec["sha256"]
    assert studio.digest(studio.inside(original["path"])) == original["sha256"]
    studio.db.commit()
    copyfile = shutil.copyfile
    def copy_during_build(source, target):
        from desktop_api import dispatch
        with closing(sqlite3.connect(database, timeout=0)) as observer:
            observer.execute("begin immediate")
            observer.rollback()
        folder = target.parents[2]
        assert studio.snapshot_build_active(folder)
        assert not dispatch({"op": "snapshotDiagnostics", "character": char}, studio)
        rejected(lambda: dispatch({"op": "cleanSnapshot", "character": char, "id": folder.name}, studio), "仍在建立")
        return copyfile(source, target)

    with patch.object(shutil, "copyfile", side_effect=copy_during_build), studio.db:
        studio.db.execute("begin immediate")
        second = studio.snapshot(char, {}, release_write_lock=True)
    assert studio.get(second)["kind"] == "snapshot"
    print(
        "Project isolation, manual review, duplicate/leakage rejection, immutable snapshot and original preservation passed."
    )
