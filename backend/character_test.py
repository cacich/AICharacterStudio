"""試產對照：角色的原作圖、每一輪試產與 AI 比對結果。

資料存在 desktop_meta(kind='characterTest', id=<characterId>)：
  references  原作圖（該角色的圖片紀錄 id，最多四張）；沒設定過時用立繪
  rounds      每一輪試產：seed、三個任務、當時的提示詞與欄位、套用了哪些修改、AI 比對結果
AI 比對在交易外執行（助手要跑很久），開始與結束各寫一次，所以頁面離開或重新整理後結果仍會留下。
"""
import base64
import hashlib
import json
import secrets
import time
import uuid
from pathlib import Path

VIEWS = (
    dict(key="portrait", width=768, height=1024,
         prompt="upper body portrait, front view, facing the viewer, looking at viewer, neutral expression, simple white background, even studio lighting"),
    dict(key="front", width=832, height=1216,
         prompt="full body, standing straight, front view, arms relaxed at sides, simple white background, even studio lighting"),
    dict(key="angle", width=832, height=1216,
         prompt="full body, standing, three-quarter view, looking over the shoulder at the viewer, simple white background, even studio lighting"),
)
MAX_REFS = 4
MAX_ROUNDS = 12
MAX_CONCERNS = 8
# 比對開始後超過這段時間還沒有結果，視為中斷（例如程式被關掉）
STALE_SECONDS = 30 * 60
FIELDS = ("core", "negative", "hair", "eyes", "face", "body", "outfit", "items")
SOURCES = ("Official", "Others")
FAILED = ("failed", "cancelled", "stopped", "interrupted")


def _read(db, char):
    row = db.execute("select data from desktop_meta where kind='characterTest' and id=?", (char,)).fetchone()
    data = json.loads(row[0]) if row else {}
    if data and "rounds" not in data:
        # 舊格式只存最近一輪
        old = {k: data[k] for k in ("seed", "jobs", "views", "prompt", "negative", "at") if k in data}
        data = {"rounds": [dict(old, id=uuid.uuid4().hex[:8])] if old.get("jobs") else []}
    data.setdefault("rounds", [])
    return data


def _write(db, char, data):
    db.execute(
        "insert or replace into desktop_meta values('characterTest',?,?)",
        (char, json.dumps(data, ensure_ascii=False)),
    )


def _image(s, char, key):
    """該角色的圖片紀錄；不存在或不屬於這個角色時回傳 None"""
    if not isinstance(key, str):
        return None
    row = s.db.execute("select id,data from records where id=? and kind='image' and character=?", (key, char)).fetchone()
    return (row[0], json.loads(row[1])) if row else None


def _reference_ids(s, char, data):
    refs = data.get("references")
    if refs is None:
        portrait = s.get(char, "character")["data"].get("portraitId")
        refs = [portrait] if portrait else []
    return [key for key in refs if _image(s, char, key)][:MAX_REFS]


def reference_ids(s, char):
    """試產對照目前的原作圖；沒設定過時用立繪。"""
    return _reference_ids(s, char, _read(s.db, char))


def _round(data, key):
    return next((r for r in data["rounds"] if r.get("id") == key), None)


def state(s, char):
    data = _read(s.db, char)
    references = []
    for key in _reference_ids(s, char, data):
        _, d = _image(s, char, key)
        references.append(dict(id=key, name=d.get("name", ""), width=d.get("width", 0), height=d.get("height", 0),
                               source=d.get("source", ""), generated=bool(d.get("job"))))
    now = time.time()
    for r in data["rounds"]:
        busy = r.get("comparing")
        if busy and now - busy.get("at", 0) > STALE_SECONDS:
            r["comparing"] = None
            r["compareError"] = "比對沒有完成，請再試一次"
    return {"references": references, "rounds": data["rounds"]}


def _clean_fields(value):
    value = value if isinstance(value, dict) else {}
    return {k: str(value.get(k) or "")[:2400] for k in FIELDS}


def queue(s, char, p):
    """排入新的一輪：三個固定視角共用一個 seed。勾「換一組 seed」或第一輪才換 seed。"""
    character = s.get(char, "character")["data"]
    prompt = s.check_text(p.get("prompt"), "Prompt").rstrip(" ,.\n")
    negative = str(p.get("negative") or "")[:2000]
    fields = _clean_fields(p.get("fields"))
    data = _read(s.db, char)
    last = data["rounds"][-1] if data["rounds"] else None
    seed = last.get("seed") if last and not p.get("newSeed") else None
    if not isinstance(seed, int) or not 0 <= seed < 2 ** 53:
        seed = secrets.randbits(44)
    # 身材描述用表單目前的內容（含未儲存的修改），LoRA 仍用角色已儲存的組合
    profile = dict(character, body=fields["body"]) if p.get("fields") else character
    jobs = []
    for view in VIEWS:
        params = dict(character=char, task="generate", mode="text", baseModel="krea2-turbo", seed=seed,
                      width=view["width"], height=view["height"], steps=8, cfg=1,
                      prompt=prompt + ", " + view["prompt"], negative=negative, loras=[])
        s.apply_character_defaults(params, profile)
        jobs.append(s.action("enqueue", params, use_character_defaults=False))
    applied = p.get("applied") if isinstance(p.get("applied"), dict) else None
    if applied:
        _mark_applied(data, applied.get("round"), applied.get("issues"))
    changes = []
    for item in p.get("changes") if isinstance(p.get("changes"), list) else []:
        if isinstance(item, dict) and item.get("field") in FIELDS:
            changes.append({"field": item["field"], "text": str(item.get("text") or "")[:200]})
    data["rounds"].append(dict(
        id=uuid.uuid4().hex[:8], seed=seed, jobs=jobs, views=[v["key"] for v in VIEWS],
        prompt=prompt, negative=negative, fields=fields, changes=changes[:8],
        at=int(time.time() * 1000), compare=None, comparing=None, compareError=None, applied=[],
    ))
    data["rounds"] = data["rounds"][-MAX_ROUNDS:]
    _write(s.db, char, data)
    return state(s, char)


def _mark_applied(data, key, issues):
    r = _round(data, key)
    if not r or not isinstance(issues, list):
        return
    count = len((r.get("compare") or {}).get("issues") or [])
    r["applied"] = sorted({*r.get("applied", []), *(i for i in issues if isinstance(i, int) and 0 <= i < count)})


def mark_applied(s, char, p):
    data = _read(s.db, char)
    _mark_applied(data, p.get("round"), p.get("issues"))
    _write(s.db, char, data)
    return state(s, char)


def set_references(s, char, ids):
    if not isinstance(ids, list):
        raise ValueError("原作圖清單無效")
    keep = []
    for key in ids:
        if key not in keep and _image(s, char, key):
            keep.append(key)
    if len(keep) > MAX_REFS:
        raise ValueError(f"原作圖最多 {MAX_REFS} 張")
    data = _read(s.db, char)
    data["references"] = keep
    _write(s.db, char, data)
    return state(s, char)


def add_reference(s, char, p):
    """新的原作圖存成該角色的訓練素材（同一張圖已在素材裡就直接沿用），再加入比對。"""
    s.get(char, "character")
    source = p.get("source") if p.get("source") in SOURCES else "Official"
    raw = base64.b64decode(p.get("bytes") or "", validate=True)
    if not raw:
        raise ValueError("圖片是空的")
    checksum = hashlib.sha256(raw).hexdigest()
    hit = s.db.execute(
        "select id from records where kind='image' and character=? and json_extract(data,'$.sha256')=?",
        (char, checksum),
    ).fetchone()
    data = _read(s.db, char)
    refs = _reference_ids(s, char, data)
    if len(refs) >= MAX_REFS:
        raise ValueError(f"原作圖最多 {MAX_REFS} 張")
    if hit:
        key = hit[0]
    else:
        tmp = s.inside("incoming/" + uuid.uuid4().hex)
        tmp.parent.mkdir(exist_ok=True)
        try:
            tmp.write_bytes(raw)
            key = s.image_record(char, tmp, Path(str(p.get("name") or "original.png")).name, source, str(p.get("origin") or "")[:300])
        finally:
            tmp.unlink(missing_ok=True)
    if key not in refs:
        refs.append(key)
    data["references"] = refs
    _write(s.db, char, data)
    return {"id": key, "existing": bool(hit), "state": state(s, char)}


def _renders(s, r, labels):
    out = []
    for job, view in zip(r.get("jobs", []), r.get("views", [])):
        row = s.db.execute("select status,data from records where id=? and kind='job'", (job,)).fetchone()
        if not row or row[0] != "done":
            continue
        result = (json.loads(row[1]).get("result") or [None])[0]
        if result:
            out.append({"id": result, "label": str(labels.get(view) or view)[:40]})
    return out


def compare(p, s):
    """請助手比對這一輪：原作圖 + 這一輪完成的試產圖 + 使用者覺得不對的地方。在交易外執行。"""
    from desktop_assistant import character_compare

    db = s.db
    char = p.get("character")
    labels = p.get("labels") if isinstance(p.get("labels"), dict) else {}
    concerns = [str(c).strip()[:300] for c in (p.get("concerns") or []) if isinstance(c, str) and c.strip()][:MAX_CONCERNS]
    with db:
        db.execute("begin immediate")
        s.get(char, "character")
        data = _read(db, char)
        r = _round(data, p.get("round"))
        if not r:
            raise ValueError("找不到這一輪試產")
        busy = r.get("comparing")
        if busy and time.time() - busy.get("at", 0) < STALE_SECONDS:
            raise ValueError("這一輪正在比對中")
        references = [{"id": key} for key in _reference_ids(s, char, data)]
        renders = _renders(s, r, labels)
        if not references:
            raise ValueError("請先加入原作圖")
        if not renders:
            raise ValueError("這一輪還沒有完成的試產圖")
        r["comparing"] = {"at": time.time(), "concerns": concerns}
        r["compareError"] = None
        _write(db, char, data)
    current = r.get("fields") or (p.get("context") or {}).get("current") or {}
    assistant = p.get("assistant") or {}
    try:
        result = character_compare({
            "assistant": assistant, "references": references, "renders": renders, "concerns": concerns,
            "context": {"language": (p.get("context") or {}).get("language"), "current": current},
        }, s)
    except Exception as exc:
        with db:
            db.execute("begin immediate")
            data = _read(db, char)
            r = _round(data, p.get("round"))
            if r:
                r["comparing"] = None
                r["compareError"] = str(exc)[:400]
                _write(db, char, data)
        raise
    with db:
        db.execute("begin immediate")
        data = _read(db, char)
        r = _round(data, p.get("round"))
        if r:
            r["comparing"] = None
            r["compareError"] = None
            r["applied"] = []
            r["compare"] = dict(result, at=int(time.time() * 1000), references=[x["id"] for x in references],
                                assistant={"id": assistant.get("id", ""), "model": assistant.get("model", "")})
            _write(db, char, data)
    return state(s, char)


def dispatch(p, s):
    """交易內的動作：讀取、排入、原作圖、標記已套用"""
    char = p.get("character")
    s.get(char, "character")
    action = p.get("action")
    if action == "get":
        return state(s, char)
    if action == "queue":
        return queue(s, char, p)
    if action == "references":
        return set_references(s, char, p.get("ids"))
    if action == "addReference":
        return add_reference(s, char, p)
    if action == "applied":
        return mark_applied(s, char, p)
    raise ValueError("未知的試產動作")
