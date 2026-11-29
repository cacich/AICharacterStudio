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
    owned = [work / data["path"], work / data["thumb"], comfy / char / name]
    snapshot = work / "characters" / char / "datasets/saved/train/copy.png"
    keep = [snapshot, comfy / char / f"{job}_00002_.png", root / "import-source.png"]
    for path in owned + keep:
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(b"fixture")
    def record(id_, kind, owner, details, status):
        db.execute("insert into records values(?,?,?,?,0,?)", (id_, kind, owner, json.dumps(details), status))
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
        assert queue_deletion(db, char, [key, key]) == 1
    assert json.loads(db.execute("select data from records where id=?", (job,)).fetchone()[0])["result"] == [sibling]
    unlink = Path.unlink
    def locked(path, **kwargs):
        if path == owned[0]:
            raise PermissionError("locked")
        return unlink(path, **kwargs)
    with patch.object(Path, "unlink", locked):
        assert purge_files(db, work, comfy) == 1
    assert owned[0].exists()
    with db:
        assert queue_deletion(db, char, [key]) == 0
    assert purge_files(db, work, comfy) == 0
    assert all(not p.exists() for p in owned)
    assert all(p.read_bytes() == b"fixture" for p in keep)
    db.close()


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        check(Path(tmp))
    print("Image deletion, cross-project isolation, job dependencies, immutable copies and cleanup retry passed.")
