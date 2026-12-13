"""Audit historical generation jobs left behind by pre-cascade image deletion.

Default mode is read-only. Apply requires the same candidate count and digest under
the write lock. No image, training, failed or cancelled job qualifies.
"""
from argparse import ArgumentParser
from collections import Counter
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from image_deletion import purge_files
from image_history import empty_generation_jobs, remove_history


def fingerprint(jobs):
    return hashlib.sha256("\n".join(sorted(jobs)).encode()).hexdigest()


def protected_state(db, jobs):
    # Compare all unrelated records and the text, settings, and plans of every conversation.
    digest = hashlib.sha256()
    for record in db.execute("select * from records order by id"):
        if record["id"] not in jobs:
            digest.update(json.dumps(tuple(record)).encode())
    for key, raw in db.execute("select id,data from desktop_meta where kind='sessions' order by id"):
        session = json.loads(raw).get("session", {})
        session.pop("rounds", None)
        session["items"] = [item for item in session.get("items", []) if item.get("kind") != "round"]
        digest.update(json.dumps([key, session], sort_keys=True).encode())
    return digest.digest()


def inventory(workspace, jobs):
    total = Counter()
    parent = workspace / "jobs"
    if parent.resolve() != parent.absolute() or not parent.resolve().is_relative_to(workspace.resolve()):
        raise ValueError("任務目錄位置已變更")
    for key in jobs:
        directory = parent / key
        if directory.resolve() != directory.absolute() or not directory.resolve().is_relative_to(parent):
            raise ValueError("任務資料夾位置已變更")
        if not directory.exists():
            continue
        total["folders"] += 1
        for file in directory.iterdir():
            if not file.is_file() or file.resolve() != file.absolute() or file.is_symlink():
                raise ValueError("任務目錄中有無法確認的項目")
            if file.name not in ("recipe.json", "preview.jpg", "console.log"):
                raise ValueError("任務目錄中有非標準檔案")
            total["bytes"] += file.stat().st_size
            total["files"] += 1
    return dict(total)


def clean(db, workspace, *, apply=False, count=None, digest=None):
    db.row_factory = sqlite3.Row
    with db:
        db.execute("begin immediate" if apply else "begin")
        if db.execute("pragma quick_check").fetchone()[0] != "ok":
            raise ValueError("資料庫檢查未通過")
        jobs = empty_generation_jobs(db)
        summary = dict(candidates=len(jobs), digest=fingerprint(jobs), **inventory(workspace, jobs))
        if not apply:
            return summary
        if not jobs or count != len(jobs) or digest != summary["digest"]:
            raise ValueError("待清理的任務已變更，請先重新盤點")
        if db.execute("select 1 from records where kind='job' and status in ('queued','running')").fetchone():
            raise ValueError("請等目前的排程完成後再清理舊歷史")
        before = protected_state(db, jobs)
        remove_history(db, set(), jobs)
        if empty_generation_jobs(db) or protected_state(db, set()) != before:
            raise ValueError("任務或對話核對失敗，已取消這次清理")
        if db.execute("pragma quick_check").fetchone()[0] != "ok":
            raise ValueError("資料庫檢查失敗，已取消這次清理")
    # Limit lock duration and leave other operations' cleanup entries alone.
    ordered = sorted(jobs)
    pending = 0
    for start in range(0, len(ordered), 64):
        pending += purge_files(db, workspace, ROOT / "runtime/comfyui/output/studio",
                               only_jobs=set(ordered[start:start+64]))
    return dict(summary, deleted=len(jobs), pending=pending)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--count", type=int)
    parser.add_argument("--digest")
    args = parser.parse_args()
    workspace = ROOT / "workspace"
    database = workspace / "database/studio.sqlite"
    if workspace.resolve() != workspace.absolute() or database.resolve() != database.absolute():
        raise ValueError("資料庫或工作區位置已變更")
    mode = "rw" if args.apply else "ro"
    with closing(sqlite3.connect(database.as_uri() + "?mode=" + mode, uri=True, timeout=15)) as db:
        print(json.dumps(clean(db, workspace, **vars(args))))
