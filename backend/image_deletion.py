"""Delete catalog entries transactionally and reclaim their owned files on disk."""

import json
from pathlib import Path
import re
import shutil


def queue_deletion(db, char, ids, trash_versions=None):
    if not isinstance(ids, list) or not ids or not all(
        isinstance(key, str) and re.fullmatch(r"[0-9a-f]{32}", key) for key in ids
    ):
        raise ValueError("請選取要刪除的圖片")
    keys = set(ids)
    rows = []
    for key in keys:
        row = db.execute("select kind,character,data from records where id=?", (key,)).fetchone()
        if row is None:  # A repeated request can follow a lost response.
            continue
        data = json.loads(row["data"])
        if trash_versions is not None and (row["character"] != char or not data.get("job")
                or data.get("cull") != "trash" or key not in trash_versions
                or data.get("cullVersion", "") != trash_versions[key]):
            continue
        if row["kind"] != "image" or row["character"] != char:
            raise ValueError("只能刪除目前角色的圖片")
        rows.append((key, data))

    keys = {key for key, _ in rows}

    producers = {d["job"] for _, d in rows if d.get("job")}
    for row in db.execute("select id,data from records where kind='job' and status in ('queued','running')"):
        job = json.loads(row["data"])
        if (row["id"] in producers or job.get("reference") in keys and job.get("mode") != "text"
                or job.get("task") == "tag" and keys.intersection(job.get("ids", []))):
            raise ValueError("所選圖片仍有任務正在使用，請等任務完成再刪除")

    files = []
    for key, data in rows:
        prefix = f"characters/{char}"
        group = data["source"].lower()
        ext = Path(data["path"]).suffix.lower()
        if (group not in {"official", "others", "synthetic", "corrected"} or ext not in {".jpg", ".png", ".webp", ".bmp"}
                or data["path"] != f"{prefix}/{group}/{key}{ext}"
                or data["thumb"] != f"{prefix}/thumbs/{key}.jpg"):
            raise ValueError("圖片檔案位置與素材記錄不符")
        files.extend([("workspace", data["path"]), ("workspace", data["thumb"])])
        job = data.get("job", "")
        name = data["name"]
        if (data["origin"] == "ComfyUI" and re.fullmatch(r"[0-9a-f]{32}", job)
                and re.fullmatch(job + r"_\d+_\.png", name)):
            files.append(("comfy", f"{char}/{name}"))

    db.executemany("insert or ignore into image_cleanup values(?,?)", files)
    for job in producers:
        row = db.execute("select data from records where kind='job' and id=? and character=?", (job, char)).fetchone()
        if row:
            data = json.loads(row["data"])
            if isinstance(data.get("result"), list):
                data["result"] = [key for key in data["result"] if key not in keys]
                db.execute("update records set data=? where id=?", (json.dumps(data, ensure_ascii=False), job))
    db.executemany("delete from records where id=? and character=? and kind='image'", ((k, char) for k, _ in rows))
    if trash_versions is not None:
        return {"deleted": len(rows), "skipped": sorted(set(ids) - keys)}
    return len(rows)


def queue_workflow_deletion(db, row):
    key, char = row["id"], row["character"]
    if not re.fullmatch(r"[0-9a-f]{32}", key) or char and not re.fullmatch(r"[0-9a-f]{32}", char):
        raise ValueError("無效的工作流識別碼")
    prefix = f"characters/{char}/" if char else ""
    path = f"{prefix}workflows/{key}.json"
    if row["data"].get("path") != path:
        raise ValueError("工作流檔案位置與版本不符")
    if db.execute("select 1 from records where kind='job' and status in ('queued','running') "
                  "and (json_extract(data,'$.workflowId')=? or json_extract(data,'$.workflowFile')=?)",
                  (key, path)).fetchone():
        raise ValueError("此工作流有任務正在使用，請等任務結束後再刪除")
    db.execute("insert or ignore into image_cleanup values('workspace',?)", (path,))
    db.execute("delete from records where id=? and kind='workflow'", (key,))


def queue_character_deletion(db, char):
    if not re.fullmatch(r"[0-9a-f]{32}", char):
        raise ValueError("角色識別碼無效")
    records = db.execute("select id,kind,status from records where character=?", (char,)).fetchall()
    owned = {row["id"] for row in records}
    jobs = [row for row in records if row["kind"] == "job"]
    for job in jobs:
        if job["status"] in ("queued", "running"):
            raise ValueError(f"任務 {job['id']} 仍在排隊或執行。請先停止任務，或等任務結束後再刪除角色。")
    # References in another project's records must remain usable.
    for row in db.execute("select id,kind,data from records where character!=?", (char,)):
        refs = set(re.findall(r"(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])", row["data"]))
        if owned & refs:
            raise ValueError(f"其他專案的 {row['kind']} 紀錄 {row['id']} 仍使用此角色資料，請先解除關聯。")
    paths = [("character_tree", f"characters/{char}"), ("output_tree", char)]
    for job in jobs:
        key = job["id"]
        if not re.fullmatch(r"[0-9a-f]{32}", key):
            raise ValueError("任務識別碼無效")
        paths.extend([("job_tree", f"jobs/{key}"), ("workspace", f"jobs/{key}.cancel")])
    db.executemany("insert or ignore into image_cleanup values(?,?)", paths)
    sessions = {}
    for row in db.execute("select id,data from desktop_meta where kind='sessions'").fetchall():
        data = json.loads(row["data"])
        session = data.get("session", {})
        if not any(key in row["data"] for key in owned):
            continue
        # Keep the conversation and other characters' results when a chat was reused.
        for recipe in [session.get("recipe", {}), *session.get("versions", [])]:
            if recipe.get("characterId") == char:
                recipe["characterId"] = None
        def uses_owned_image(slot):
            if not isinstance(slot, dict):
                return False
            return slot.get("artworkId") in owned or (slot.get("url") or "").split("?")[0].removeprefix("/files/") in owned

        slots = session.get("recipe", {}).get("images", {})
        for key, slot in slots.items():
            if uses_owned_image(slot):
                slots[key] = None
        for item in session.get("items", []):
            if "attach" in item:
                item["attach"] = [slot for slot in item["attach"] if not uses_owned_image(slot)]
        removed = set()
        for rnd in session.get("rounds", []):
            images = rnd.get("images", [])
            kept = [im for im in images if im.get("jobId") not in owned and im.get("id") not in owned]
            if images and not kept:
                removed.add(rnd["id"])
            rnd["images"] = kept
        session["rounds"] = [rnd for rnd in session.get("rounds", []) if rnd["id"] not in removed]
        session["items"] = [it for it in session.get("items", []) if it.get("round") not in removed]
        sessions[row["id"]] = session
        db.execute("update desktop_meta set data=? where kind='sessions' and id=?",
                   (json.dumps(data, ensure_ascii=False), row["id"]))
    db.execute("delete from records where character=?", (char,))
    return sessions


def purge_files(db, workspace, comfy_output):
    # A locked file or interrupted cleanup stays queued after the catalog commit.
    with db:
        db.execute("begin immediate")
        roots = {"workspace": workspace, "comfy": comfy_output, "character_tree": workspace,
                 "job_tree": workspace, "output_tree": comfy_output}
        tree_patterns = {"character_tree": r"characters/[0-9a-f]{32}", "job_tree": r"jobs/[0-9a-f]{32}",
                         "output_tree": r"[0-9a-f]{32}"}
        pending = 0
        for root, rel in db.execute("select root,path from image_cleanup").fetchall():
            base = roots[root]
            path = base / rel
            try:
                if not path.is_relative_to(base) or path.resolve() != path.absolute() or path.is_symlink():
                    raise OSError("檔案位置已變更")
                if root in tree_patterns:
                    if not re.fullmatch(tree_patterns[root], rel) or not path.resolve().is_relative_to(base.resolve()):
                        raise OSError("角色資料夾位置無效")
                    if path.exists():
                        shutil.rmtree(path)
                else:
                    # Existing installations can have stale entries from an earlier round trip.
                    live_image = root == "workspace" and db.execute(
                        "select 1 from records where id=? and kind='image' and "
                        "(json_extract(data,'$.path')=? or json_extract(data,'$.thumb')=?)",
                        (path.stem, rel, rel),
                    ).fetchone()
                    if not live_image:
                        path.unlink(missing_ok=True)
            except OSError:
                pending += 1
                continue
            db.execute("delete from image_cleanup where root=? and path=?", (root, rel))
    return pending
