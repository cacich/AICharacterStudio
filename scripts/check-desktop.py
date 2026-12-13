"""Exercise desktop catalog mutations against a disposable workspace, including real image files."""

from pathlib import Path
import json
import sys
from catalog_fixture import isolated_catalog
from unittest import mock
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import studio as s
from desktop_api import dispatch, structure
from desktop_workflow import bind
from image_deletion import purge_files


def check(work):

    def op(key, **args):
        return dispatch(dict(op=key, **args), s)

    def action(key, **args):
        with s.db:
            return s.action(key, args)

    a, b = [
        action("character", game="QA", name=x, trigger=x) for x in ("alpha", "bravo")
    ]
    try:
        action("character", game="QA", name="dup", trigger="alpha")
    except ValueError:
        pass
    else:
        raise AssertionError("duplicate trigger")

    def pic(char, i):
        im = Image.new("RGB", (70, 70))
        im.putdata(
            [
                ((j * (11 + i) + j // 70 * 3) % 255, j % 127, j * i % 190)
                for j in range(4900)
            ]
        )
        f = work / (str(i) + ".png")
        im.save(f)
        with s.db:
            return s.image_record(char, f, f.name, "Others", "QA")

    x, y = pic(a, 1), pic(b, 9)
    for invalid in (y, "missing", b):
        try:
            action("character", id=a, portraitId=invalid)
        except s.CatalogConflict:
            pass
        else:
            raise AssertionError("accepted a missing or foreign portrait")
    action("character", id=a, portraitId=x)
    assert s.get(a)["data"]["portraitId"] == x
    for char, key in ((a, x), (b, y)):
        action(
            "review", character=char, ids=[key], status="Approved", caption="geometry"
        )
    snap = action(
        "snapshot",
        character=a,
        imageIds=[x, y],
        validationIds=[y],
        subject="Geometric light",
        kind="lighting",
        trigger="geolight",
        Others=3,
    )
    manifest = json.loads(s.inside(s.get(snap)["data"]["path"]).read_text("utf8"))
    assert {i["characterId"] for i in manifest["images"]} == {a, b} and all(
        i["repeats"] == 3 for i in manifest["images"]
    )
    # Output promotion must survive deleting the original, including its thumbnail.
    out = pic(a, 2)
    r = s.get(out)
    r["data"]["job"] = "1" * 32
    with s.db:
        s.update(out, r["data"], r["status"])
    # Single-image writes stay backward compatible. A stale tab cannot overwrite a newer choice.
    v = op("cull", id=out, state="keep", character=a, version="", returnVersion=True)
    for stale in (dict(character=a, version=""), dict(character=b, version=v)):
        try:
            op("cull", id=out, state="trash", **stale)
        except s.CatalogConflict:
            pass
        else:
            raise AssertionError("stale mark was accepted")
    valid = dict(id=out, character=a, version=v)
    invalid = dict(id=x, character=a, version="")
    missing = dict(id="f" * 32, character=a, version="")
    try:
        op("cullBatch", items=[valid, valid], state="trash")
    except ValueError:
        pass
    else:
        raise AssertionError("duplicate mark was accepted")
    assert s.get(out)["data"]["cullVersion"] == v
    result = op("cullBatch", items=[valid, invalid, missing], state="trash")
    assert [r["status"] for r in result] == ["saved", "invalid", "missing"]
    assert s.get(out)["data"]["cullVersion"] == result[0]["version"] != v
    assert op("cullBatch", items=[valid], state="new") == [{"id": out, "status": "conflict"}]
    assert s.get(out)["data"]["cull"] == "trash"
    assert op("cull", id=out, state="trash") == out
    copy = op("promote", id=out)
    assert op("promote", id=out) == copy
    # Promotion queues one WD14 job that fills the new asset's empty caption; repeating it does not queue another.
    tags = [json.loads(row["data"]) for row in s.db.execute("select data from records where kind='job' and character=?", (a,))
            if json.loads(row["data"]).get("task") == "tag" and copy in json.loads(row["data"]).get("ids", [])]
    assert len(tags) == 1 and tags[0]["fillEmpty"] is True and tags[0]["ids"] == [copy]
    # Upscale-only jobs: validated scale, output size from the source, owned by the source's character.
    src = pic(a, 4)
    with s.db:
        job = op("upscale", id=src, scale=2)
    queued = s.get(job)
    assert queued["character"] == a and queued["status"] == "queued"
    assert {k: queued["data"][k] for k in ("baseModel", "mode", "reference", "scale", "width", "height")} == {
        "baseModel": "upscale", "mode": "upscale", "reference": src, "scale": 2, "width": 140, "height": 140}
    for bad in (3, None):
        try:
            with s.db:
                op("upscale", id=src, scale=bad)
        except ValueError:
            pass
        else:
            raise AssertionError("invalid upscale scale accepted")
    # External refinement hand-off: context lists the character, refined result becomes a Corrected asset with auto caption.
    context = op("handoffContext", id=src)
    assert context["character"]["id"] == a and all(r["id"] != src for r in context["references"])
    import base64, io
    buffer = io.BytesIO()
    Image.new("RGB", (90, 60), (200, 120, 40)).save(buffer, "PNG")
    with s.db:
        refined = op("importRefined", id=src, bytes=base64.b64encode(buffer.getvalue()).decode(), name="refined.png", template="fix")
    data = s.get(refined)["data"]
    assert s.get(refined)["character"] == a and data["source"] == "Corrected" and data["refinedFrom"] == src
    assert any(json.loads(r[0]).get("ids") == [refined] and json.loads(r[0]).get("fillEmpty")
               for r in s.db.execute("select data from records where kind='job' and character=?", (a,)))
    action("deleteImages", character=a, ids=[out])
    purge_files(s.db, work, work / "comfy")
    assert (
        s.inside(s.get(copy)["data"]["path"]).is_file()
        and s.get(copy)["status"] == "Pending Review"
    )
    assert not s.inside(r["data"]["path"]).exists()
    doc = json.loads((s.ROOT / "workflows/text.api.json").read_text("utf8"))

    def samples(doc):
        return next(n["inputs"] for n in doc.values() if n["class_type"] == "KSampler")

    original = structure(doc)
    samples(doc)["seed"] = 22
    assert original["setting"] == structure(doc)["setting"]
    samples(doc)["steps"] += 1
    assert (
        original["fingerprint"] == structure(doc)["fingerprint"]
        and original["setting"] != structure(doc)["setting"]
    )
    key = op("workflowSave", json=json.dumps(doc), name="Flow", version="v1")
    op("workflowEdit", id=key, action="rename", name="New flow")
    op("workflowEdit", id=key, action="default")
    op("workflowEdit", id=key, action="note", note="A note")
    assert (
        op("flowList")[0]["data"]["default"] and s.get(key)["data"]["note"] == "A note"
    )
    # Deleting a group is all-or-nothing while a queued job still needs one version.
    v2 = op("workflowSave", json=json.dumps(doc), name="New flow", version="v2")
    path = s.inside(s.get(v2)["data"]["path"])
    with s.db:
        job = s.save("job", a, {"workflowId": v2}, "queued")
    try:
        op("workflowEdit", id=key, action="deleteGroup")
    except ValueError as e:
        assert "正在使用" in str(e)
    else:
        raise AssertionError("active workflow removed")
    assert path.is_file() and s.get(key) and s.get(v2)
    with s.db:
        s.update(job, {"workflowId": v2}, "done")
    op("workflowEdit", id=v2, action="delete")
    purge_files(s.db, work, work / "comfy")
    assert not path.exists() and s.inside(s.get(key)["data"]["path"]).is_file()
    group = [op("workflowSave", json=json.dumps(doc), name="Separate", version=v) for v in ("v1","v2")]
    paths = [s.inside(s.get(k)["data"]["path"]) for k in group]
    for _ in range(2):
        op("workflowEdit", id=group[0], action="deleteGroup")
    purge_files(s.db, work, work / "comfy")
    assert not any(p.exists() for p in paths) and s.get(key)


    # A disk/hash failure after mkdir leaves an inspectable folder. Cleanup cannot touch a valid snapshot.
    import zipfile
    archive = s.inside(s.get(snap)["data"]["archive"])
    with zipfile.ZipFile(archive) as z:
        assert ".build.json" not in z.namelist()
    src = s.inside(s.get(copy)["data"]["path"])
    with s.db:
        s.action("review", dict(character=a, ids=[copy], status="Approved", caption="fixture"))
    src.write_bytes(b"modified fixture")
    try:
        action("snapshot", character=a, imageIds=[copy], trigger="fixture")
    except ValueError as e:
        assert "雜湊" in str(e)
    else:
        raise AssertionError("hash mismatch accepted")
    interrupted, = op("snapshotDiagnostics", character=a)
    assert interrupted["copied"] == 0 and "雜湊" in interrupted["error"]
    for invalid in (snap, "../datasets"):
        try:
            op("cleanSnapshot", character=a, id=invalid)
        except ValueError:
            pass
        else:
            raise AssertionError("unsafe snapshot cleanup")
    for _ in range(2):
        op("cleanSnapshot", character=a, id=interrupted["id"])
    assert archive.is_file() and src.is_file() and not op("snapshotDiagnostics")
    # Simulate a process killed before its first progress write, as well as legacy folders.
    partial_dir = archive.parent.parent / ("a" * 32)
    partial_dir.mkdir()
    legacy, = op("snapshotDiagnostics")
    assert legacy["id"] == partial_dir.name and legacy["copied"] == 0
    op("cleanSnapshot", character=a, id=legacy["id"])
    assert not partial_dir.exists()

    # Recheck existence before search, even when a file was moved outside the UI.
    from types import SimpleNamespace
    from desktop_api import prune_reference_index
    fixture_root = work / "external_artworks"
    fixture_root.mkdir()
    (fixture_root / "kept.png").touch()
    with s.db:
        s.db.executemany("insert into desktop_art values(?,?,?)", [
            (k, "stamp", '{"positive":["fixture"]}') for k in ("kept.png","gone.png")
        ])
    service = SimpleNamespace(ROOT=work, db=s.db)
    assert dispatch({"op":"searchReferences", "q":"fixture"}, service) == ["kept.png"]
    (fixture_root / "kept.png").unlink()
    prune_reference_index(service)
    assert s.db.execute("select count(*) from desktop_art").fetchone()[0] == 0
    recipe = dict(
        prompt="blue geometric still life",
        negative="text",
        steps=4,
        cfg=4,
        sampler="er_sde",
        scheduler="simple",
        mode="text",
        width=256,
        height=256,
        seed=99,
        batch=1,
        output="studio/test",
        loras=[],
    )
    graph, _ = bind(doc, recipe, {n["class_type"]: {} for n in doc.values()})
    assert samples(graph)["seed"] == 99 and samples(graph)["steps"] == 4
    assert any(n["inputs"].get("text") == recipe["prompt"] for n in graph.values())
    patched, _ = bind(doc, {**recipe, "loras":[("fixture.safetensors", 0.75)]},
                      {k:{} for k in [*(n["class_type"] for n in doc.values()), "LoraLoader"]},
                      additional_loras=["fixture.safetensors"])
    assert any(n["inputs"].get("lora_name") == "fixture.safetensors"
               and n["inputs"]["strength_model"] == 0.75 for n in patched.values())
    jobs = op(
        "queueRound",
        character=a,
        items=[dict(prompt="geometry", seed=123, workflowId=key)],
    )
    assert s.get(jobs[0])["data"]["workflowHash"] == s.get(key)["data"]["sha256"]
    # Exercise the same imported flow via manual defaults, an older frozen card
    # with no source marker, and history replay after the character changes.
    native = dict(name="base.safetensors", strength=0.5, clipStrength=0)
    extra = dict(name="extra.safetensors", strength=2, clipStrength=0)
    flow = json.loads(json.dumps(doc))
    sampler = samples(flow)
    flow["100"] = dict(class_type="LoraLoaderModelOnly", inputs=dict(
        model=sampler["model"], lora_name=native["name"], strength_model=1))
    sampler["model"] = ["100", 0]
    flow["101"] = dict(class_type="KSampler", inputs=dict(sampler))
    flow_id = op("workflowSave", json=json.dumps(flow), name="LoRA stack", version="v1")
    character = s.get(a)
    profile = character["data"]
    profile["generationLoras"] = {"krea2-turbo":[extra]}
    with s.db:
        s.update(a, profile, character["status"])
    base = dict(baseModel="krea2-turbo", workflowId=flow_id, prompt="fixture", seed=99)
    # The fixture uses synthetic filenames. Installed models are checked separately by the worker.
    with mock.patch.object(s, "generation_references", return_value={}):
        manual, = op("queueRound", character=a, items=[dict(base, loras=[native])])
        frozen, = op("queueRound", character=a, items=[dict(base, frozenPlan=True, loras=[native, extra])])
        profile["generationLoras"] = {}
        with s.db:
            s.update(a, profile, character["status"])
        replay = action("retry", character=a, id=frozen)
    assert s.get(manual)["data"]["characterLoras"] == [extra["name"]]
    assert "characterLoras" not in s.get(frozen)["data"]
    schema = {n["class_type"]: {} for n in flow.values()}
    for job_id in (manual, frozen, replay):
        params = s.get(job_id)["data"]
        stack = [(i["name"], i["strength"], i["clipStrength"]) for i in params["loras"]]
        template = json.loads(s.inside(params["workflowFile"]).read_text("utf8"))
        bound, _ = bind(template, dict(recipe, loras=stack), schema, character_lora=params.get("characterLoras"))
        tails = {tuple(n["inputs"]["model"]) for n in bound.values() if n["class_type"] == "KSampler"}
        assert len(tails) == 1
        tail = bound[tails.pop()[0]]
        assert tail == dict(class_type="LoraLoaderModelOnly", inputs=dict(
            model=["100", 0], lora_name=extra["name"], strength_model=2))
        assert bound["100"]["inputs"]["lora_name"] == native["name"]
        assert template == flow
    # Removing a LoRA from a saved version stores a new version and leaves the original file untouched.
    stripped = s.get(op("workflowStripLoras", id=flow_id, version="v2", dropLoras=[native["name"]]))
    stripped_doc = json.loads(s.inside(stripped["data"]["path"]).read_text("utf8"))
    assert stripped["data"]["name"] == "LoRA stack" and "100" not in stripped_doc
    assert stripped_doc["101"]["inputs"]["model"] == flow["100"]["inputs"]["model"]
    assert json.loads(s.inside(s.get(flow_id)["data"]["path"]).read_text("utf8")) == flow
    # Group scenes from one work share that work's own roster cell, created once.
    work = op("workRecord", game="QA")
    assert op("workRecord", game="QA") == work and s.get(work)["data"]["desktopWork"] is True
    assert s.get(work)["data"]["name"] == "QA" and work not in (a, b)
    # Characters from different works share one "多人構圖" cell, separate from any single work's cell.
    mixed = op("workRecord", mixed=True)
    assert op("workRecord", mixed=True) == mixed and mixed != work
    assert s.get(mixed)["data"]["name"] == "多人構圖" and s.get(mixed)["data"]["desktopMixed"] is True
    assert op("workRecord", game="多人構圖") != mixed
    saved = s.get(op("workflowSave", json=json.dumps(flow), name="No LoRA", version="v1", dropLoras=[native["name"]]))
    assert "100" not in json.loads(s.inside(saved["data"]["path"]).read_text("utf8"))
    for kind, ident, patch in [
        ("sessions", "qa", {"session": {"versions": [1]}}),
        ("assistants", "all", {"items": []}),
        ("family", "test", {"name": "group"}),
        ("reference", "test.png", {"favorite": True}),
    ]:
        op("meta", kind=kind, id=ident, patch=patch)
        assert op("state")[kind][ident] == patch
    assert "sessionHashes" not in op("state")
    first = op("state", kinds=["sessions"], knownSessions={})
    assert set(first) == {"sessions", "sessionHashes"}
    assert "qa" in first["sessions"]
    assert not op("state", kinds=["sessions"], knownSessions=first["sessionHashes"])["sessions"]
    assert set(op("state", kinds=["reference", "reviewClaim"])) == {"reference"}
    op("meta", kind="sessions", id="qa", patch={"session": {"versions": [1, 2]}})
    second = op("state", kinds=["sessions"], knownSessions=first["sessionHashes"])
    assert second["sessions"] == {"qa": {"session": {"versions": [1, 2]}}}
    op("removeSession", id="qa")
    last = op("state", kinds=["sessions"], knownSessions=second["sessionHashes"])
    assert not last["sessions"] and "qa" not in last["sessionHashes"]
    f = next(v for v in op("loras") if v["base"] == "krea2-turbo")
    preview = op("preview", id=f["id"], character=a, prompt="still life", seed=123)
    assert len(preview["jobs"]) == 5 and {
        s.get(j)["data"]["seed"] for j in preview["jobs"]
    } == {123}
    return "Desktop catalog, image culling and copy, cross-character immutable snapshot, workflows, assistant settings, sessions, queue and five-strength preview passed."


if __name__ == "__main__":
    with isolated_catalog(s) as work:
        print(check(work))
