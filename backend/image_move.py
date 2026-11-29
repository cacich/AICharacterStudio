"""Move training images to another character, and optionally another source folder.

The new files are copied first and the old ones are queued in image_cleanup, so the
catalog and the disk only diverge if the copy succeeds and the commit fails (the new
copies are then orphaned, the old records keep working).
"""

import uuid
import json
from pathlib import Path
import re
import shutil

from prompt_tags import replace_trigger

GROUPS = ("Official", "Others", "Synthetic", "Corrected")


def _move_files(s, data, old_path, new_path, old_thumb, new_thumb, copied):
    for src, dest in ((old_path, new_path), (old_thumb, new_thumb)):
        s.db.execute("delete from image_cleanup where root='workspace' and path=?", (dest,))
        if src == dest:
            continue
        source, target = s.inside(src), s.inside(dest)
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            copied.append(target)
            shutil.copy2(source, target)
        s.db.execute("insert or ignore into image_cleanup values('workspace',?)", (src,))
    if s.digest(s.inside(new_path)) != data["sha256"]:
        raise ValueError("圖片檔案雜湊不符：" + data["name"])


def move_images(s, char, ids, target, source=None):
    db = s.db
    if not isinstance(ids, list) or not ids or not all(
        isinstance(key, str) and re.fullmatch(r"[0-9a-f]{32}", key) for key in ids
    ):
        raise ValueError("請選取要移動的圖片")
    if not isinstance(target, str) or not re.fullmatch(r"[0-9a-f]{32}", target):
        raise ValueError("請選擇要移到哪個角色")
    if source is not None and source not in GROUPS:
        raise ValueError("圖片來源無效")
    old_char = s.get(char, "character")
    new_char = s.get(target, "character")
    if target == char and source is None:
        return []

    keys = list(dict.fromkeys(ids))
    rows = [s.get(key, "image", char) for key in keys]
    for row in rows:
        if row["data"].get("job"):
            raise ValueError("生成產出要先加入訓練素材才能移動：" + row["data"].get("name", row["id"]))

    busy = set(keys)
    for row in db.execute("select data from records where kind='job' and status in ('queued','running')"):
        job = json.loads(row["data"])
        if job.get("reference") in busy or job.get("task") == "tag" and busy.intersection(job.get("ids", [])):
            raise ValueError("所選圖片仍有任務正在使用，請等任務完成再移動")

    old_trigger = old_char["data"].get("trigger", "")
    new_trigger = new_char["data"].get("trigger", "")
    copied = []
    try:
        for row in rows:
            key, data = row["id"], row["data"]
            group = source or data["source"]
            ext = Path(data["path"]).suffix.lower()
            old_path = f"characters/{char}/{data['source'].lower()}/{key}{ext}"
            old_thumb = f"characters/{char}/thumbs/{key}.jpg"
            if data["path"] != old_path or data["thumb"] != old_thumb or ext not in {".jpg", ".png", ".webp", ".bmp"}:
                raise ValueError("圖片檔案位置與素材記錄不符")
            new_path = f"characters/{target}/{group.lower()}/{key}{ext}"
            new_thumb = f"characters/{target}/thumbs/{key}.jpg"
            _move_files(s, data, old_path, new_path, old_thumb, new_thumb, copied)
            data.update(path=new_path, thumb=new_thumb, source=group, included=False)
            if group != "Others":
                data.pop("medium", None)  # 只有他人作品分手繪或 AI
            if target != char:
                data["caption"] = replace_trigger(data.get("caption", ""), old_trigger, new_trigger)
                if data.get("suggestedCaption"):
                    data["suggestedCaption"] = replace_trigger(data["suggestedCaption"], old_trigger, new_trigger)
            db.execute(
                "update records set character=?, data=? where id=? and kind='image'",
                (target, json.dumps(data, ensure_ascii=False), key),
            )
    except Exception:
        for path in copied:
            path.unlink(missing_ok=True)
        raise

    if target != char:
        # 舊角色的立繪若是被移走的圖，改回自動挑選
        portrait = old_char["data"]
        if portrait.get("portraitId") in busy:
            portrait.pop("portraitId", None)
            portrait.pop("portraitFocus", None)
            s.update(char, portrait, old_char["status"])
        # 已結束的標註任務不再記著移走的圖，之後刪除新角色時不會被舊紀錄擋住
        for row in db.execute(
            "select id,status,data from records where kind='job' and character=? and json_extract(data,'$.task')='tag'",
            (char,),
        ).fetchall():
            job = json.loads(row["data"])
            kept = [key for key in job.get("ids", []) if key not in busy]
            if len(kept) != len(job.get("ids", [])):
                job["ids"] = kept
                s.update(row["id"], job, row["status"])
    return keys


def move_outputs(s, ids, target):
    """把生成產出歸到其他角色：同一個生成任務的圖一起移動，任務紀錄也改歸新角色。

    生成參數、配方（jobs/<任務>/recipe.json）、挑片狀態與收藏都保留；圖片檔搬到新角色的資料夾，
    舊檔排入 image_cleanup。已加入訓練素材的副本留在原角色，不跟著移動。
    """
    db = s.db
    if not isinstance(ids, list) or not ids or not all(
        isinstance(key, str) and re.fullmatch(r"[0-9a-f]{32}", key) for key in ids
    ):
        raise ValueError("請選取要移動的圖片")
    if not isinstance(target, str) or not re.fullmatch(r"[0-9a-f]{32}", target):
        raise ValueError("請選擇要移到哪個角色")
    new_char = s.get(target, "character")
    if new_char["data"].get("desktopGeneral"):
        raise ValueError("請選擇實際的角色")

    jobs = []
    for key in dict.fromkeys(ids):
        row = s.get(key, "image")
        job = row["data"].get("job")
        if not job:
            raise ValueError("只有生成產出可以這樣移動：" + row["data"].get("name", key))
        if job not in jobs:
            jobs.append(job)
    job_rows = [s.get(job, "job") for job in jobs]
    for row in job_rows:
        if row["status"] in ("queued", "running"):
            raise ValueError("這批圖的生成任務還沒結束，請等完成再移動")
    images = [
        dict(r) | {"data": json.loads(r["data"])}
        for job in jobs
        for r in db.execute("select * from records where kind='image' and json_extract(data,'$.job')=?", (job,))
    ]
    moving = {row["id"] for row in images}
    for row in db.execute("select data from records where kind='job' and status in ('queued','running')"):
        job = json.loads(row["data"])
        if job.get("reference") in moving or job.get("task") == "tag" and moving.intersection(job.get("ids", [])):
            raise ValueError("所選圖片仍有任務正在使用，請等任務完成再移動")

    copied, sources = [], set()
    try:
        for row in images:
            key, char, data = row["id"], row["character"], row["data"]
            if char == target:
                continue
            sources.add(char)
            ext = Path(data["path"]).suffix.lower()
            group = data.get("source", "Synthetic")
            old_path = f"characters/{char}/{group.lower()}/{key}{ext}"
            old_thumb = f"characters/{char}/thumbs/{key}.jpg"
            if data["path"] != old_path or data.get("thumb") != old_thumb or ext not in {".jpg", ".png", ".webp", ".bmp"}:
                raise ValueError("圖片檔案位置與紀錄不符：" + data.get("name", key))
            new_path = f"characters/{target}/{group.lower()}/{key}{ext}"
            new_thumb = f"characters/{target}/thumbs/{key}.jpg"
            _move_files(s, data, old_path, new_path, old_thumb, new_thumb, copied)
            data.update(path=new_path, thumb=new_thumb, cullVersion=uuid.uuid4().hex)
            db.execute(
                "update records set character=?, data=? where id=? and kind='image'",
                (target, json.dumps(data, ensure_ascii=False), key),
            )
        for row in job_rows:
            if row["character"] != target:
                sources.add(row["character"])
                db.execute("update records set character=? where id=? and kind='job'", (target, row["id"]))
    except Exception:
        for path in copied:
            path.unlink(missing_ok=True)
        raise

    for char in sources:
        old = s.get(char, "character")
        if old["data"].get("portraitId") in moving:
            old["data"].pop("portraitId", None)
            old["data"].pop("portraitFocus", None)
            s.update(char, old["data"], old["status"])
        for row in db.execute(
            "select id,status,data from records where kind='job' and character=? and json_extract(data,'$.task')='tag'",
            (char,),
        ).fetchall():
            job = json.loads(row["data"])
            kept = [key for key in job.get("ids", []) if key not in moving]
            if len(kept) != len(job.get("ids", [])):
                job["ids"] = kept
                s.update(row["id"], job, row["status"])
    return {"jobs": jobs, "images": sorted(moving)}
