"""Verify catalog discovery, single-file import and generation slot reuse in isolation."""
import base64
import io
import json
from pathlib import Path
import sys
from catalog_fixture import isolated_catalog
from unittest.mock import patch
from types import SimpleNamespace

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
import studio as s
from desktop_api import dispatch


def check(work):
    pic = io.BytesIO()
    Image.new("RGB", (31, 48)).save(pic, format="PNG")
    raw = pic.getvalue()
    for kind in ("pose", "outfit"):
        request = dict(kind=kind)
        def op(operation, **args):
            return dispatch({**request, **args, "op": operation}, s)
        with patch("gallery_picker.download_original", side_effect=AssertionError("unexpected external request")):
            entries = op("referenceGallery")
            expected = json.loads((ROOT / "configs/reference-galleries" / ("pose.json" if kind=="pose" else "anime.json")).read_text("utf8"))
            assert len(entries) == len(expected["items"]) > 1000
            assert all(not item.get("file") for item in entries)
            first = entries[0]["key"]
            data = base64.b64encode(raw).decode()
            ident = op("referenceGalleryImport", key=first, bytes=data)
            assert op("referenceGalleryImport", key=first) == ident
            item = op("referenceGallery")[0]
            assert item["file"] == ident and (item["width"], item["height"]) == (31,48)
            assert dispatch(dict(op="slot",slot=kind,id=ident),s) == ident
            def gallery_version():
                return dispatch(dict(op="catalogVersions",files=True), SimpleNamespace(ROOT=work, WORK=work, db=s.db))["galleries"]
            initial_version = gallery_version()
            s.inside(s.get(ident)["data"]["path"]).unlink()
            assert gallery_version() != initial_version
            assert "file" not in op("referenceGallery")[0]
            assert op("referenceGalleryImport", key=first, bytes=data) == ident
            assert s.inside(s.get(ident)["data"]["path"]).read_bytes() == raw
        async def download(category, ident, url, destination, limit):
            assert category == kind and url == entries[1]["original"] and len(raw) <= limit
            destination.write_bytes(raw)
        with patch("gallery_picker.download_original", side_effect=download) as client:
            other = op("referenceGalleryImport", key=entries[1]["key"])
            assert other == ident
            client.assert_awaited_once()
        assert op("referenceGallery")[1]["file"] == ident

    folder = work / "reference-catalogs"
    folder.mkdir()
    (folder / "extra.json").write_text(json.dumps(dict(source="extra",label="Example",kind="pose",
        items=[dict(id="one",name="A seated pose",category="sitting")])), "utf8")
    assert any(i["key"]=="extra:one" for i in dispatch(dict(op="referenceGallery",kind="pose"),s))
    assert not any(i["key"]=="extra:one" for i in dispatch(dict(op="referenceGallery",kind="outfit"),s))


if __name__ == "__main__":
    with isolated_catalog(s) as work:
        check(work)
    print("Both catalogs, offline browsing, imports, slot reuse, file recovery, single-image fetch and custom source passed.")
