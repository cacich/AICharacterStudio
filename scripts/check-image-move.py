"""Check moving training images between characters (desktop op moveImages) with a temporary workspace."""
import base64
import io
import json
import sys
from catalog_fixture import isolated_catalog
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import studio as s
from desktop_api import dispatch
from image_deletion import purge_files

with isolated_catalog(s) as tmp:

    def act(op, **args):
        with s.db:
            s.db.execute("begin immediate")
            return s.action(op, args)

    def desk(op, **args):
        return dispatch(dict(op=op, **args), s)

    def png(color):
        buf = io.BytesIO()
        Image.new("RGB", (40, 60), color).save(buf, "PNG")
        return base64.b64encode(buf.getvalue()).decode()

    a = act("character", game="QA", name="alpha", trigger="alpha_t")
    b = act("character", game="QA", name="beta", trigger="beta_t")
    one = act("import", character=a, name="one.png", bytes=png("red"), source="Official")
    two = act("import", character=a, name="two.png", bytes=png("blue"), source="Others", medium="drawn")
    act("review", character=a, ids=[one], caption="1girl，alpha_t\nalpha_tail", status="Approved", included=True)
    with s.db:
        row = s.get(a, "character")
        s.update(a, dict(row["data"], portraitId=one, portraitFocus={"x": 0.2, "y": 0.3}), row["status"])
    done_tag = act("enqueue", character=a, task="tag", ids=[one, two])
    with s.db:
        s.db.execute("update records set status='done' where id=?", (done_tag,))

    old = s.get(one, "image")["data"]
    moved = desk("moveImages", character=a, ids=[one], target=b)
    assert moved == [one], moved
    rec = s.get(one, "image")
    d = rec["data"]
    assert rec["character"] == b
    assert d["path"] == f"characters/{b}/official/{one}.png" and d["thumb"] == f"characters/{b}/thumbs/{one}.jpg", d
    assert s.inside(d["path"]).is_file() and s.inside(d["thumb"]).is_file()
    assert d["caption"] == "1girl，beta_t\nalpha_tail", d["caption"]
    assert d["included"] is False and rec["status"] == "Approved"
    assert s.inside(old["path"]).is_file(), "old file stays until the cleanup runs"
    assert purge_files(s.db, s.WORK, s.WORK / "comfy") == 0
    assert not s.inside(old["path"]).exists() and not s.inside(old["thumb"]).exists()
    char_a = s.get(a, "character")["data"]
    assert "portraitId" not in char_a and "portraitFocus" not in char_a, char_a
    assert s.get(done_tag, "job")["data"]["ids"] == [two]

    # change only the source folder within the same character
    desk("moveImages", character=a, ids=[two], target=a, source="Corrected")
    d2 = s.get(two, "image")["data"]
    assert d2["path"] == f"characters/{a}/corrected/{two}.png" and d2["source"] == "Corrected", d2
    assert d2["thumb"] == f"characters/{a}/thumbs/{two}.jpg"
    purge_files(s.db, s.WORK, s.WORK / "comfy")
    assert s.inside(d2["path"]).is_file() and s.inside(d2["thumb"]).is_file(), "thumb in place must survive"
    assert not s.inside(f"characters/{a}/others/{two}.png").exists()

    # moved images can still be deleted from their new character
    assert act("deleteImages", character=a, ids=[two]) == 1

    # Reuse a path before the previous cleanup has had a chance to run.
    desk("moveImages", character=b, ids=[one], target=a)
    desk("moveImages", character=a, ids=[one], target=b)
    current = s.get(one)["data"]
    assert not s.db.execute("select 1 from image_cleanup where path in (?,?)",
                            (current["path"], current["thumb"])).fetchone()
    with s.db:
        s.db.execute("insert into image_cleanup values('workspace',?)", (current["path"],))
    purge_files(s.db, s.WORK, s.WORK / "comfy")
    assert all(s.inside(current[field]).is_file() for field in ("path", "thumb"))

    # refusals
    busy = act("enqueue", character=b, task="tag", ids=[one])
    for bad, why in (
        (dict(character=b, ids=[one], target=a), "running tag job"),
        (dict(character=a, ids=[one], target=b), "image belongs to another character"),
        (dict(character=b, ids=[], target=a), "empty selection"),
        (dict(character=b, ids=[one], target="0" * 32), "missing target"),
        (dict(character=b, ids=[one], target=a, source="Nope"), "bad source"),
    ):
        try:
            desk("moveImages", **bad)
            raise SystemExit("expected failure: " + why)
        except ValueError as error:
            print("rejected", why + ":", error)
    assert s.get(one, "image")["character"] == b, "a refused move leaves the record alone"

    # moveOutputs：生成產出連同整個任務歸到其他角色
    general = act("character", game="Desktop", name="free", trigger="free_t", desktopGeneral=True)
    with s.db:
        s.db.execute("begin immediate")
        job = s.save("job", general, {"task": "generate", "prompt": "x", "result": []}, "done")
        outs = []
        for color in ("green", "yellow"):
            f = tmp / (color + ".png")
            Image.new("RGB", (40, 60), color).save(f)
            outs.append(s.image_record(general, f, color + ".png", "Synthetic", "", {"job": job, "parameters": {"prompt": "x"}, "cull": "keep"}))
        row = s.get(general, "character")
        s.update(general, dict(row["data"], portraitId=outs[0]), row["status"])
    olds = [s.get(k, "image")["data"]["path"] for k in outs]
    result = desk("moveOutputs", ids=[outs[0]], target=a)
    assert result["jobs"] == [job] and result["images"] == sorted(outs), result
    assert s.get(job, "job")["character"] == a
    for key, old in zip(outs, olds):
        rec = s.get(key, "image")
        assert rec["character"] == a and rec["data"]["path"] == f"characters/{a}/synthetic/{key}.png" and rec["data"]["cull"] == "keep", rec
        assert s.inside(rec["data"]["path"]).is_file()
    assert "portraitId" not in s.get(general, "character")["data"]
    assert purge_files(s.db, s.WORK, s.WORK / "comfy") == 0 and not any(s.inside(o).exists() for o in olds)
    for bad, why in (
        (dict(ids=[one], target=b), "not an output"),
        (dict(ids=[outs[0]], target=general), "general character"),
        (dict(ids=[], target=a), "empty"),
    ):
        try:
            desk("moveOutputs", **bad)
            raise SystemExit("expected failure: " + why)
        except ValueError as error:
            print("rejected", why + ":", error)
    desk("moveOutputs", ids=[outs[0]], target=b)
    desk("moveOutputs", ids=[outs[0]], target=a)
    purge_files(s.db, s.WORK, s.WORK / "comfy")
    for key in outs:
        data = s.get(key, "image", a)["data"]
        assert all(s.inside(data[field]).is_file() for field in ("path", "thumb"))
    with s.db:
        s.db.execute("begin immediate")
        running = s.save("job", a, {"task": "generate", "prompt": "y"}, "running")
        f = tmp / "run.png"
        Image.new("RGB", (40, 60), "purple").save(f)
        busy_out = s.image_record(a, f, "run.png", "Synthetic", "", {"job": running})
    try:
        desk("moveOutputs", ids=[busy_out], target=b)
        raise SystemExit("expected failure: running job")
    except ValueError as error:
        print("rejected running job:", error)
    print(json.dumps({"ok": True}))
