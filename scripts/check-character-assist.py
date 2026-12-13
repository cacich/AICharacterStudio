"""Check the character AI helpers (characterProfile, characterTest, characterCompare) with an in-memory catalog and a stubbed assistant."""
import json
import sys
from catalog_fixture import isolated_catalog
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import studio as s
import desktop_assistant as da
from desktop_api import dispatch

with isolated_catalog(s) as tmp:

    def op(key, **args):
        with s.db:
            return dispatch(dict(op=key, **args), s)

    with s.db:
        char = s.action("character", dict(game="QA", name="alpha", trigger="alpha_t", body="slim build"))
    empty = op("characterTest", character=char, action="get")
    assert empty == {"references": [], "rounds": []}, empty
    fields = {"core": "silver hair", "negative": "short hair", "body": "slim build", "outfit": "", "items": ""}
    state = op("characterTest", character=char, action="queue", prompt="alpha_t, silver hair, green eyes, ", negative="short hair", fields=fields)
    run = state["rounds"][-1]
    assert len(run["jobs"]) == 3 and run["views"] == ["portrait", "front", "angle"] and run["fields"]["body"] == "slim build", run
    jobs = [s.get(j, "job") for j in run["jobs"]]
    for job, (w, h) in zip(jobs, [(768, 1024), (832, 1216), (832, 1216)]):
        d = job["data"]
        assert job["status"] == "queued" and job["character"] == char
        assert d["baseModel"] == "krea2-turbo" and d["seed"] == run["seed"] and (d["width"], d["height"]) == (w, h)
        assert d["prompt"].startswith("alpha_t, silver hair, green eyes, ") and "simple white background" in d["prompt"]
        assert "slim build" in d["prompt"], "draft body description should be applied"
        assert d["negative"] == run["negative"] == ""
    print("prompt:", jobs[0]["data"]["prompt"][:120])
    # 表單裡改過的身材描述（未儲存）用在試產；第二輪沿用 seed
    second = op("characterTest", character=char, action="queue", prompt="alpha_t, silver hair", fields=dict(fields, body="tall athletic build"),
                changes=[{"field": "core", "text": "改髮色"}, {"field": "bogus", "text": "x"}])["rounds"][-1]
    assert second["seed"] == run["seed"] and second["changes"] == [{"field": "core", "text": "改髮色"}], second
    prompt2 = s.get(second["jobs"][0], "job")["data"]["prompt"]
    assert "tall athletic build" in prompt2 and "slim build" not in prompt2, prompt2
    third = op("characterTest", character=char, action="queue", prompt="alpha_t", newSeed=True)["rounds"][-1]
    assert len(op("characterTest", character=char, action="get")["rounds"]) == 3
    for bad in (dict(action="queue", prompt=""), dict(action="other", prompt="x")):
        try:
            op("characterTest", character=char, **bad)
            raise SystemExit("expected failure: " + json.dumps(bad))
        except ValueError as error:
            print("rejected:", error)
    assert op("characterTest", character=char, action="references", ids=["nope", 1])["references"] == []
    try:
        op("characterTest", character="missing", action="get")
        raise SystemExit("expected failure for missing character")
    except (ValueError, KeyError) as error:
        print("rejected missing character:", type(error).__name__)

    # 原作圖：存成訓練素材，同一張圖不重複建立
    import base64, io
    from PIL import Image

    def png(color):
        buf = io.BytesIO()
        Image.new("RGB", (30, 40), color).save(buf, "PNG")
        return base64.b64encode(buf.getvalue()).decode()
    added = op("characterTest", character=char, action="addReference", name="front.png", bytes=png("red"), source="Official")
    assert not added["existing"] and [r["id"] for r in added["state"]["references"]] == [added["id"]]
    asset = s.get(added["id"], "image", char)
    assert asset["data"]["source"] == "Official" and asset["data"]["path"].startswith(f"characters/{char}/official/"), asset
    again = op("characterTest", character=char, action="addReference", name="dup.png", bytes=png("red"), source="Others")
    assert again["existing"] and again["id"] == added["id"] and len(again["state"]["references"]) == 1
    count = s.db.execute("select count(*) from records where kind='image'").fetchone()[0]
    assert count == 1, count
    others = [op("characterTest", character=char, action="addReference", name=f"{c}.png", bytes=png(c), source="Others")["id"] for c in ("blue", "green", "white")]
    assert s.get(others[0], "image", char)["data"]["source"] == "Others"
    try:
        op("characterTest", character=char, action="addReference", name="x.png", bytes=png("black"))
        raise SystemExit("expected failure for fifth reference")
    except ValueError as error:
        print("rejected:", error)
    kept = op("characterTest", character=char, action="references", ids=[others[0], added["id"], others[0]])
    assert [r["id"] for r in kept["references"]] == [others[0], added["id"]], kept["references"]

    # compare: stub the provider and image reader
    captured = {}
    def fake_run(cfg, selected, effort, text, imgs, s_):
        captured.update(text=text, n=len(imgs))
        return json.dumps({"score": 72.6, "summary": "髮色接近，耳飾位置錯了。", "issues": [
            {"field": "items", "problem": "耳飾只出現在右耳", "suggestion": "雙耳各一個青色方塊耳飾"},
            {"field": "unknown", "problem": "x", "suggestion": "y"},
            {"field": "core", "problem": "", "suggestion": "ignored"},
        ]}, ensure_ascii=False)
    da.run_provider = fake_run
    da.pictures = lambda p, s_: [b"x"] * len(p["images"])
    cfg = {"id": "claude", "via": "cli"}
    result = op("characterCompare", assistant=cfg, references=[{"id": "r"}], renders=[{"id": "a", "label": "正面半身"}, {"id": "b", "label": "正面全身"}],
                context={"language": "zh-TW", "current": {"items": "耳飾"}})
    assert result["score"] == 72 and len(result["issues"]) == 1 and result["issues"][0]["field"] == "items", result
    assert captured["n"] == 3 and '"referenceCount":1' in captured["text"]
    for bad in (dict(references=[], renders=[{"id": "a"}]), dict(references=[{"id": "r"}], renders=[])):
        try:
            op("characterCompare", assistant=cfg, **bad)
            raise SystemExit("expected failure")
        except ValueError as error:
            print("rejected:", error)

    # characterTestCompare：用這一輪完成的圖與使用者提出的疑點比對，結果存進這一輪
    da.pictures = lambda p, s_: [b"x"] * len(p["images"])
    try:
        dispatch(dict(op="characterTestCompare", character=char, round=third["id"], assistant=cfg), s)
        raise SystemExit("expected failure without finished renders")
    except ValueError as error:
        print("rejected:", error)
    with s.db:
        for job, color in zip(third["jobs"], ("gray", "navy", "olive")):
            file = tmp / "render.png"
            Image.new("RGB", (30, 40), color).save(file)
            render = s.image_record(char, file, "render.png", "Synthetic", "")
            row = s.get(job, "job")
            s.update(job, dict(row["data"], result=[render]), "done")

    def judge(cfg_, selected, effort, text, imgs, s_):
        captured.update(text=text, n=len(imgs))
        return json.dumps({"score": 81, "summary": "大致吻合。", "issues": [
            {"field": "core", "problem": "瀏海遮住左眼", "change": "改為露出雙眼", "suggestion": "silver hair, both eyes visible", "concerns": [0, 5, "x"]},
        ], "concerns": [{"verdict": "confirmed", "finding": "左眼被遮住"}, {"verdict": "nope"}]}, ensure_ascii=False)
    da.run_provider = judge
    done = dispatch(dict(op="characterTestCompare", character=char, round=third["id"], assistant=cfg, labels={"portrait": "正面半身"},
                         concerns=["瀏海不該遮眼", "  ", "髮夾太高"], context={"language": "zh-TW"}), s)
    r = next(x for x in done["rounds"] if x["id"] == third["id"])
    c = r["compare"]
    assert c["score"] == 81 and c["issues"][0]["change"] == "改為露出雙眼" and c["issues"][0]["concerns"] == [0], c
    assert [x["verdict"] for x in c["concerns"]] == ["confirmed", "unknown"] and c["concerns"][1]["text"] == "髮夾太高", c["concerns"]
    assert captured["n"] == 2 + 3 and '"userConcerns":["瀏海不該遮眼","髮夾太高"]' in captured["text"] and "正面半身" in captured["text"], captured["text"][-300:]
    assert r["comparing"] is None and r["compareError"] is None and c["references"] == [others[0], added["id"]]
    applied = op("characterTest", character=char, action="applied", round=third["id"], issues=[0, 7])
    assert next(x for x in applied["rounds"] if x["id"] == third["id"])["applied"] == [0]
    # 再排一輪時一併標記上一輪套用了哪些建議
    nxt = op("characterTest", character=char, action="queue", prompt="alpha_t, both eyes visible", applied={"round": third["id"], "issues": [0]})
    assert nxt["rounds"][-1]["compare"] is None and len(nxt["rounds"]) == 4

    def broken(*a):
        raise ValueError("助手沒有回應")
    da.run_provider = broken
    try:
        dispatch(dict(op="characterTestCompare", character=char, round=third["id"], assistant=cfg), s)
        raise SystemExit("expected failure from assistant")
    except ValueError as error:
        print("rejected:", error)
    r = next(x for x in op("characterTest", character=char, action="get")["rounds"] if x["id"] == third["id"])
    assert r["compareError"] == "助手沒有回應" and r["comparing"] is None and r["compare"]["score"] == 81, r

# ---------- characterProfile ----------
captured = {}


def fake_run(cfg, selected, effort, text, imgs, s):
    captured["text"] = text
    captured["imgs"] = imgs
    return "Here you go:\n" + json.dumps({
        "trigger": "Test Long-Hair!",
        "tags": ["主角", "  ", "女性", "x" * 40, 3],
        "core": "test_char, long silver hair, green eyes",
        "negative": "short hair, brown eyes",
        "appearance": {"hair": "銀色長髮", "eyes": "綠色瞳孔", "unknown": "ignored", "mood": 5},
        "note": "依兩張圖整理",
    }, ensure_ascii=False)


da.run_provider = fake_run
da.pictures = lambda p, s: [b"img"] * len(p["images"])
cfg = {"id": "codex", "via": "cli", "target": "codex"}
result = da.character_profile({"assistant": cfg, "images": [{"id": "a"}, {"id": "b"}],
                               "context": {"game": "幾何小鎮", "name": "測試角色", "language": "zh-TW", "current": {"hair": ""}}}, None)
print(json.dumps(result, ensure_ascii=False, indent=1))
assert result["trigger"] == "test_long_hair", result["trigger"]
assert result["tags"] == ["主角", "女性", "x" * 20]
assert result["appearance"]["hair"] == "銀色長髮" and result["appearance"]["mood"] == "" and "unknown" not in result["appearance"]
assert set(result["appearance"]) == set(da.PROFILE_KEYS)
assert len(captured["imgs"]) == 2 and '"language":"zh-TW"' in captured["text"] and "測試角色" in captured["text"]

for bad in ([], [{"id": str(i)} for i in range(7)]):
    try:
        da.character_profile({"assistant": cfg, "images": bad}, None)
        raise SystemExit("expected failure for image count")
    except ValueError as error:
        print("rejected:", error)

da.run_provider = lambda *a: json.dumps({"note": "看不清楚"})
try:
    da.character_profile({"assistant": cfg, "images": [{"id": "a"}]}, None)
    raise SystemExit("expected failure for empty reply")
except ValueError as error:
    print("rejected:", error)

da.run_provider = fake_run
try:
    da.character_profile({"assistant": {"id": "other"}, "images": [{"id": "a"}]}, None)
    raise SystemExit("expected failure for unknown assistant")
except ValueError as error:
    print("rejected:", error)

print("Passed: character profile, test render queue and comparison")
