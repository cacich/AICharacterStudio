"""Image-owned history. All writes run under the caller's catalog write transaction."""

import json
import re


_JOB = re.compile(r"[0-9a-f]{32}")
_DONE = ("done", "completed")


def _encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _image_owners(db):
    owners = {}
    for image, job in db.execute(
        "select id,json_extract(data,'$.job') from records where kind='image' and json_extract(data,'$.job') is not null"
    ):
        owners.setdefault(job, []).append(image)
    return owners


def empty_generation_jobs(db):
    """Only completed, explicitly empty result lists with no images anywhere qualify."""
    owners = _image_owners(db)
    return {key for key, raw in db.execute(
        "select id,data from records where kind='job' and status in ('done','completed')"
    ) if _JOB.fullmatch(key) and key not in owners and
        (data := json.loads(raw)).get("task") == "generate" and data.get("result") == []}


def _prune_slots(document, companion, removed):
    jobs = document.get("jobs")
    if not isinstance(jobs, list) or not removed.intersection(jobs):
        return False
    keep = [i for i, job in enumerate(jobs) if job not in removed]
    document["jobs"] = [jobs[i] for i in keep]
    if companion and isinstance(document.get(companion), list):
        values = document[companion]
        document[companion] = [values[i] for i in keep if i < len(values)]
    return True


def _prune_session(db, key, session, images, jobs):
    changed = False
    gone = set()
    for rnd in session.get("rounds", []):
        previous = rnd.get("images", [])
        kept = []
        for image in previous:
            producer = image.get("jobId")
            if producer in jobs or image.get("id") in jobs:
                continue
            if image.get("id") in images:
                if not producer:
                    continue
                # The first output was removed. The surviving batch will supply its new cover.
                image.update(id=producer, art=0, done=False, progress=0, kept=False)
                changed = True
            kept.append(image)
        if len(kept) == len(previous):
            continue
        changed = True
        if kept:
            rnd["images"] = kept
        else:
            gone.add(rnd["id"])
    if gone:
        session["rounds"] = [rnd for rnd in session["rounds"] if rnd["id"] not in gone]
        session["items"] = [item for item in session.get("items", [])
                            if item.get("kind") != "round" or item.get("round") not in gone]
        db.executemany("delete from desktop_meta where kind='reviewClaim' and id=?",
                       ((f"{key}/{number}",) for number in gone))

    def removed_slot(slot):
        if not isinstance(slot, dict):
            return False
        url = slot.get("url") or ""
        return slot.get("artworkId") in images or (
            isinstance(url, str) and url.startswith("/files/") and url[7:].split("?")[0] in images
        )

    if images:
        recipes = [session.get("recipe") or {}]
        recipes.extend((version.get("plan") or {}).get("recipe") or {} for version in session.get("versions", []))
        for recipe in recipes:
            for name, slot in (recipe.get("images") or {}).items():
                if removed_slot(slot):
                    recipe["images"][name] = None
                    changed = True
        for item in session.get("items", []):
            if any(removed_slot(slot) for slot in item.get("attach") or []):
                item["attach"] = [slot for slot in item["attach"] if not removed_slot(slot)]
                changed = True
    return changed


def _prune_test(data, images, jobs):
    changed = False
    if images.intersection(data.get("references") or []):
        data["references"] = [key for key in data["references"] if key not in images]
        changed = True
    if "rounds" not in data:
        # The first format stored its only round directly on the document.
        if _prune_slots(data, "views", jobs):
            if not data["jobs"]:
                for field in ("seed", "jobs", "views", "prompt", "negative", "at"):
                    data.pop(field, None)
                data["rounds"] = []
            return True
        return changed
    rounds = []
    for rnd in data["rounds"]:
        if _prune_slots(rnd, "views", jobs):
            changed = True
            if not rnd["jobs"]:
                continue
        comparison = rnd.get("compare") or {}
        if images.intersection(comparison.get("references") or []):
            comparison["references"] = [key for key in comparison["references"] if key not in images]
            changed = True
        rounds.append(rnd)
    if changed:
        data["rounds"] = rounds
    return changed


def _prune_metadata(db, images, jobs):
    documents = db.execute(
        "select kind,id,data from desktop_meta where kind in ('sessions','characterTest','roundReceipt','lora')"
    ).fetchall()
    for kind, key, raw in documents:
        data = json.loads(raw)
        if kind == "sessions":
            changed = _prune_session(db, key, data.get("session") or {}, images, jobs)
        elif kind == "characterTest":
            changed = _prune_test(data, images, jobs)
        elif kind == "roundReceipt":
            # Keep the submission digest even when no jobs remain. A delayed retry must not
            # resubmit a round the user has already deleted.
            changed = _prune_slots(data, None, jobs)
        else:
            changed = False
            if data.get("cover") in images:
                data.pop("cover")
                changed = True
            preview = data.get("preview") or {}
            if _prune_slots(preview, "strengths", jobs):
                changed = True
                if not preview["jobs"]:
                    data.pop("preview")
        if changed:
            db.execute("update desktop_meta set data=? where kind=? and id=?", (_encode(data), kind, key))


def remove_history(db, images, jobs):
    """Remove only validated job IDs. Queue their canonical paths for post-commit cleanup."""
    if not db.in_transaction:
        raise RuntimeError("清理歷史需要資料庫寫入交易")
    for key in jobs:
        if not _JOB.fullmatch(key):
            raise ValueError("任務識別碼無效")
        deleted = db.execute(
            "delete from records where kind='job' and id=? and status in ('done','completed') "
            "and json_extract(data,'$.task') in ('generate','tag')", (key,)
        )
        if deleted.rowcount != 1:
            raise ValueError("任務狀態已變更")
    paths = ((root, path) for key in jobs for root, path in (
        ("job_tree", f"jobs/{key}"), ("workspace", f"jobs/{key}.cancel")
    ))
    db.executemany("insert or ignore into image_cleanup values(?,?)", paths)
    if jobs or images:
        _prune_metadata(db, images, jobs)


def detach_images(db, char, extensions, producers):
    """Images have already been removed within the transaction. Keep all surviving outputs."""
    images = set(extensions)
    if not images:
        return
    removed = set()
    owners = _image_owners(db) if producers else {}
    for key in producers:
        row = db.execute("select status,data from records where kind='job' and id=? and character=?",
                         (key, char)).fetchone()
        if not row:
            continue
        status, raw = row
        data = json.loads(raw)
        if data.get("task") != "generate":
            continue
        remaining = [image for image in data.get("result") or [] if image not in images]
        remaining = list(dict.fromkeys([*remaining, *owners.get(key, [])]))
        if not remaining and status in _DONE:
            removed.add(key)
        elif data.get("result") != remaining:
            data["result"] = remaining
            db.execute("update records set data=? where id=?", (_encode(data), key))
    # A tagger's results and input copies can still belong to the original character after a move.
    for key, status, raw in db.execute(
        "select id,status,data from records where kind='job' and json_extract(data,'$.task')='tag'"
    ).fetchall():
        data = json.loads(raw)
        affected = set()
        for field in ("ids", "result"):
            ids = data.get(field)
            if isinstance(ids, list) and images.intersection(ids):
                affected.update(images.intersection(ids))
                data[field] = [image for image in ids if image not in images]
        if not affected:
            continue
        if status not in _DONE:
            if status in ("queued", "running"):
                raise ValueError("所選圖片仍有任務正在使用，請等任務完成再刪除")
        elif not data.get("ids") and not data.get("result"):
            removed.add(key)
            continue
        # Keep the other images, their captions and the shared log when only part of a batch goes.
        if _JOB.fullmatch(key):
            db.executemany("insert or ignore into image_cleanup values('workspace',?)", (
                (f"jobs/{key}/tag-input/{image}{ext}",)
                for image in affected for ext in (extensions[image], ".txt")
            ))
        db.execute("update records set data=? where id=?", (_encode(data), key))
    remove_history(db, images, removed)
