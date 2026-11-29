import json
from pathlib import Path
import socket
import subprocess
import sys
import time
import urllib.request
import psutil

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / "runtime/studio-process.json"
EXE = ROOT / "runtime/studio.exe"
URL = "http://127.0.0.1:8190"


def running():
    if STATE.exists():
        rec = json.loads(STATE.read_text())
        try:
            p = psutil.Process(rec["pid"])
            if p.create_time() == rec["created"] and Path(p.exe()) == EXE:
                return p
        except psutil.NoSuchProcess:
            pass


def start():
    p = running()
    if not p:
        with socket.socket() as s:
            s.bind(("127.0.0.1", 8190))
        with (ROOT / "runtime/studio.log").open("ab") as log:
            proc = subprocess.Popen(
                [str(EXE), str(ROOT)],
                stdin=subprocess.DEVNULL,
                stdout=log,
                stderr=subprocess.STDOUT,
                cwd=ROOT,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
        p = psutil.Process(proc.pid)
        STATE.write_text(json.dumps({"pid": p.pid, "created": p.create_time()}))
    for _ in range(30):
        try:
            with urllib.request.urlopen(URL + "/api/status", timeout=2) as r:
                if json.load(r)["service"] == "AICharacterStudio":
                    return
        except OSError:
            time.sleep(0.5)
    raise RuntimeError("Studio failed to start; see runtime/studio.log")


def stop():
    p = running()
    if p:
        import sqlite3

        with sqlite3.connect(ROOT / "workspace/database/studio.sqlite") as db:
            if db.execute(
                "select count(*) from records where kind='job' and status in ('queued','running')"
            ).fetchone()[0]:
                raise RuntimeError("請先完成或取消工作站佇列")
        p.terminate()
        p.wait(10)
        STATE.unlink(missing_ok=True)


if __name__ == "__main__":
    {"start": start, "stop": stop}[sys.argv[1]]()
