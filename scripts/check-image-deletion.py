"""Exercise storage reclamation and retry behavior with a disposable image catalog."""

import json
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from image_deletion import purge_files, queue_deletion


def check(root):
    work, comfy = root / "workspace", root / "output"
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    from catalog_schema import ensure_schema
    # Pre-migration installations can already contain a pending file and user records.
    db.execute("create table records(id text primary key,kind text,character text,data text,created real,status text)")
    db.execute("create table image_cleanup(root text,path text, primary key(root,path))")
    db.execute("insert into records values('legacy','character','legacy','{}',0,'')")
    db.execute("insert into image_cleanup values('workspace','legacy.file')")
    db.commit()
    ensure_schema(db)
    # Version 3 created this cache lazily. Both installed states must upgrade cleanly.
    db.execute("drop table desktop_hash")
    db.execute("pragma user_version=3")
    ensure_schema(db)
    assert db.execute("pragma user_version").fetchone()[0] == 4
    with db:
        db.execute("insert into desktop_hash values('fixture',1,2,'kept')")
        db.execute("pragma user_version=3")
    ensure_schema(db)
    ensure_schema(db)
    assert db.execute("select digest from desktop_hash where path='fixture'").fetchone()[0] == "kept"
    assert db.execute("select count(*) from records where id='legacy'").fetchone()[0] == 1
    assert db.execute("select path from image_cleanup").fetchone()[0] == "legacy.file"
    assert db.execute("pragma integrity_check").fetchone()[0] == "ok"
    char, other, key, sibling, job, active = [f"{n:032x}" for n in range(1, 7)]
    name = f"{job}_00001_.png"
    data = {"source": "Synthetic", "origin": "ComfyUI", "name": name, "job": job,
            "path": f"characters/{char}/synthetic/{key}.png", "thumb": f"characters/{char}/thumbs/{key}.jpg"}
    display = root / "runtime/cache/display"
    owned = [work / data["path"], work / data["thumb"], comfy / char / name,
             display / f"{key}_{'a' * 40}.jpg", display / f"{key}_{'b' * 40}.jpg"]
    snapshot = work / "characters" / char / "datasets/saved/train/copy.png"
    keep = [snapshot, comfy / char / f"{job}_00002_.png", root / "import-source.png",
            display / f"{sibling}_{'a' * 40}.jpg", display / f"{key}_manual.jpg"]
    for path in owned + keep:
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(b"fixture")
    def record(id_, kind, owner, details, status):
        db.execute("insert into records values(?,?,?,?,0,?)", (id_, kind, owner, json.dumps(details), status))
    record(char, "character", char, {"name": "Fixture", "portraitId": key, "portraitFocus": {"x": 0.5, "y": 0.5}}, "")
    record(other, "character", other, {"name": "Other", "portraitId": sibling}, "")
    record(key, "image", char, data, "Approved")
    record(sibling, "image", other, {}, "Pending Review")
    record(job, "job", char, {"task": "generate", "result": [key, sibling]}, "done")
    record(active, "job", other, {"task": "generate", "mode": "reference", "reference": key}, "running")
    db.commit()
    def reject(ids):
        try:
            with db:
                queue_deletion(db, char, ids)
        except ValueError:
            return
        raise AssertionError("invalid request accepted")
    reject([key, sibling])
    reject([key])
    assert all(p.exists() for p in owned)
    db.execute("update records set status='done' where id=?", (active,))
    with db:
        assert queue_deletion(db, char, [key], {key: "changed"})["deleted"] == 0
    def character(owner):
        return json.loads(db.execute("select data from records where id=?", (owner,)).fetchone()[0])
    assert character(char)["portraitId"] == key
    with db:
        assert queue_deletion(db, char, [key, key], workspace=work) == 1
    assert character(char) == {"name": "Fixture"} and character(other)["portraitId"] == sibling
    assert json.loads(db.execute("select data from records where id=?", (job,)).fetchone()[0])["result"] == [sibling]
    unlink = Path.unlink
    def locked(path, **kwargs):
        if path in (owned[0], owned[-1]):
            raise PermissionError("locked")
        return unlink(path, **kwargs)
    with patch.object(Path, "unlink", locked):
        assert purge_files(db, work, comfy) == 2
    assert owned[0].exists() and owned[-1].exists()
    with db:
        assert queue_deletion(db, char, [key]) == 0
    assert purge_files(db, work, comfy) == 0
    assert all(not p.exists() for p in owned)
    assert all(p.read_bytes() == b"fixture" for p in keep)

    # When a batch changed owners, the output path in its recipe still names the
    # original character. Only that exact path with the original digest may be reclaimed.
    import hashlib
    copies = work.parent / "runtime/comfyui/output/studio"
    original = copies / other / name
    original.parent.mkdir(parents=True)
    original.write_bytes(b"fixture")
    recipe = f"jobs/{job}/recipe.json"
    (work / recipe).parent.mkdir(parents=True)
    for prefix, checksum, remove in (
        (f"studio/{other}/{job}", "different", False),
        (f"studio/{other}/{active}", hashlib.sha256(b"fixture").hexdigest(), False),
        (f"studio/{other}/{job}", hashlib.sha256(b"fixture").hexdigest(), True),
    ):
        (work / recipe).write_text(json.dumps({"recipe": {"output": prefix}}))
        with db:
            record(key, "image", char, dict(data, recipePath=recipe, sha256=checksum), "Approved")
            assert queue_deletion(db, char, [key], workspace=work) == 1
        assert purge_files(db, work, copies) == 0
        assert original.exists() != remove
    db.close()


def check_history(root):
    import runpy
    from catalog_schema import ensure_schema
    from desktop_api import dispatch
    from types import SimpleNamespace
    cleaner = runpy.run_path(str(Path(__file__).with_name("clean-image-history.py")))
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    ensure_schema(db)
    work = (root / "fixture").resolve()
    char, a, b, job, another, tag, old, train, cancelled, missing, failed, retained = [f"{i:032x}" for i in range(30, 42)]

    def record(key, kind, data, status="done"):
        db.execute("insert into records values(?,?,?,?,0,?)", (key, kind, char, json.dumps(data), status))

    def put(kind, key, data):
        db.execute("insert into desktop_meta values(?,?,?)", (kind, key, json.dumps(data)))

    def read(key, kind=None):
        row = (db.execute("select data from desktop_meta where id=? and kind=?", (key, kind)) if kind else
               db.execute("select data from records where id=?", (key,))).fetchone()
        return json.loads(row[0]) if row else None

    record(char, "character", {"name": "fixture"})
    for key in (a, b):
        path = f"characters/{char}/synthetic/{key}.png"
        thumb = f"characters/{char}/thumbs/{key}.jpg"
        record(key, "image", dict(job=job, source="Synthetic", origin="ComfyUI", name="fixture", path=path,
                                  thumb=thumb, cull="trash", cullVersion="v1"))
        for name in (path, thumb):
            file = work / name
            file.parent.mkdir(exist_ok=True, parents=True)
            file.write_bytes(b"fixture")
    record(job, "job", dict(task="generate", result=[a]))  # an incomplete result list must still retain b
    record(another, "job", dict(task="generate", result=[], reference=b), "failed")
    record(tag, "job", dict(task="tag", ids=[a, b], result=[a, b]))
    for key in (job, tag, old, train):
        path = work / "jobs" / key
        path.mkdir(parents=True)
        (path / "recipe.json").write_text("{}")
    inputs = work / "jobs" / tag / "tag-input"
    inputs.mkdir()
    for image in (a, b):
        for ext in (".png", ".txt"):
            (inputs / (image + ext)).write_bytes(b"fixture")
    token = "fixture"
    import hashlib
    items = [dict(seed=99)]
    digest = hashlib.sha256(json.dumps(["chat", char, items], sort_keys=True).encode()).hexdigest()
    put("roundReceipt", token, {"jobs": [job], "digest": digest, "session": "chat"})
    put("sessions", "chat", {"session": {
        "recipe": {"images": {"source": {"url": "/files/" + a}, "style": {"url": "/files/" + retained}}},
        "rounds": [{"id": 1, "images": [{"id": job, "jobId": job}]},
                   {"id": 2, "images": [{"id": job, "jobId": job}, {"id": another, "jobId": another}]}],
        "items": [{"id": 1, "kind": "user", "text": "fixture", "attach": [{"url": "/files/" + b}]},
                  {"id": 2, "kind": "round", "round": 1}, {"id": 3, "kind": "round", "round": 2}],
    }})
    put("reviewClaim", "chat/1", {"until": 1})
    put("characterTest", char, {"references": [a, retained], "rounds": [
        {"jobs": [job, another], "views": ["full", "portrait"]}, {"jobs": [job], "views": ["full"]}]})
    put("lora", "fixture", {"cover": a, "preview": {"jobs": [job, another], "strengths": [0, 1]}})
    db.commit()
    with db:
        assert queue_deletion(db, char, [a, b], {a: "v1", b: "stale"}) == {"deleted": 1, "skipped": [b]}
    assert read(job)["result"] == [b] and read(tag)["ids"] == [b] and read(tag)["result"] == [b]
    assert "cover" not in read("fixture", "lora")
    assert len(read("chat", "sessions")["session"]["rounds"]) == 2
    assert purge_files(db, work, root) == 0 and (work / "jobs" / job).exists()
    assert {file.name for file in inputs.iterdir()} == {b + ".txt", b + ".png"}
    try:
        with db:
            queue_deletion(db, char, [b])
            assert not read(job)
            raise RuntimeError("rollback")
    except RuntimeError as error:
        assert str(error) == "rollback"
    assert read(b) and read(job) and read(tag) and read("chat/1", "reviewClaim")
    with db:
        assert queue_deletion(db, char, [b]) == 1
    assert read(b) is None and read(job) is None and read(tag) is None and read(another)
    assert read("fixture", "lora")["preview"] == {"jobs": [another], "strengths": [1]}
    assert read(char, "characterTest") == {"references": [retained], "rounds": [{"jobs": [another], "views": ["portrait"]}]}
    chat = read("chat", "sessions")["session"]
    assert [r["id"] for r in chat["rounds"]] == [2] and len(chat["rounds"][0]["images"]) == 1
    assert [i["id"] for i in chat["items"]] == [1, 3] and chat["items"][0]["attach"] == []
    assert chat["items"][0]["text"] == "fixture" and chat["recipe"]["images"]["source"] is None
    assert chat["recipe"]["images"]["style"]["url"] == "/files/" + retained
    assert not read("chat/1", "reviewClaim")
    assert not read(token, "roundReceipt")["jobs"]
    assert dispatch(dict(op="queueRound", session="chat", character=char, items=items, submissionId=token),
                    SimpleNamespace(db=db)) == []
    with patch("image_deletion.shutil.rmtree", side_effect=PermissionError("file in use")):
        assert purge_files(db, work, root) == 2
    assert purge_files(db, work, root) == 0
    assert not any((work / "jobs" / key).exists() for key in (job, tag))

    # Only an explicit empty result without a surviving producer link qualifies for historical cleanup.
    record(old, "job", dict(task="generate", result=[]))
    record(train, "job", dict(task="train", result=[]))
    record(cancelled, "job", dict(task="generate", result=[]), "cancelled")
    record(missing, "job", dict(task="generate"))
    record(failed, "job", dict(task="generate", result=[]), "failed")
    record(retained, "job", dict(task="generate", result=[]))
    record("kept", "image", dict(job=retained))
    db.execute("insert into image_cleanup values('workspace','unrelated.file')")
    db.commit()
    clean = cleaner["clean"]
    audit = clean(db, work)
    assert audit["candidates"] == 1 and read(old)
    for count, digest in [(2, audit["digest"]), (1, "stale")]:
        try:
            clean(db, work, apply=True, count=count, digest=digest)
        except ValueError:
            pass
        else:
            raise AssertionError("stale audit accepted")
        assert read(old)
    result = clean(db, work, apply=True, count=1, digest=audit["digest"])
    assert result["deleted"] == 1 and result["pending"] == 0 and not read(old)
    assert not (work / "jobs" / old).exists() and (work / "jobs" / train / "recipe.json").exists()
    assert all(read(key) for key in (train, cancelled, missing, failed, retained))
    assert db.execute("select path from image_cleanup").fetchone()[0] == "unrelated.file"
    assert clean(db, work)["candidates"] == 0
    db.close()


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        check(Path(tmp).resolve())
        check_history(Path(tmp).resolve())
    print("Image deletion, partial batches, linked history, retries, protected data and legacy cleanup passed.")
