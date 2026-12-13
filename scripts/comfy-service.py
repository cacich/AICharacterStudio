"""Manage only the local ComfyUI instance owned by this workstation."""

import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import urllib.request
import psutil
from gpu_lock import local_lock

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / "runtime/comfy-process.json"
URL = "http://127.0.0.1:8189"
MAIN = ROOT / "runtime/comfyui/main.py"


def request(route):
    with urllib.request.urlopen(URL + route, timeout=4) as resp:
        return json.load(resp)


def process():
    if STATE.exists():
        record = json.loads(STATE.read_text())
        try:
            p = psutil.Process(record["pid"])
            if p.create_time() == record["created"] and str(MAIN) in p.cmdline():
                return p
        except psutil.NoSuchProcess:
            pass


def start():
    p = process()
    if not p:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 8189))
        args = [
            sys.executable,
            "-u",
            str(MAIN),
            "--listen",
            "127.0.0.1",
            "--port",
            "8189",
            "--offline",
            "--disable-auto-launch",
            "--disable-all-custom-nodes",
            "--whitelist-custom-nodes",
            "AnimaRef",
            "ComfyUI-KJNodes",
            "ComfyUI_UltimateSDUpscale",
            "--disabled-nodes-config",
            str(ROOT / "configs/disabled-guidance.json"),
            "--extra-model-paths-config",
            str(ROOT / "configs/paths.yaml"),
        ]
        env = dict(
            os.environ,
            HF_HUB_OFFLINE="1",
            HF_HUB_DISABLE_TELEMETRY="1",
            PYTHONUTF8="1",
            PYTHONIOENCODING="utf-8",
        )
        with (ROOT / "runtime/comfy-server.log").open("ab") as log:
            child = subprocess.Popen(
                args,
                stdout=log,
                stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL,
                creationflags=subprocess.CREATE_NO_WINDOW,
                cwd=MAIN.parent,
                env=env,
            )
        # The Windows venv launcher may create a second Python process.
        p = psutil.Process(child.pid)
        STATE.write_text(json.dumps({"pid": p.pid, "created": p.create_time()}))
    for _ in range(150):
        try:
            request("/system_stats")
            print(URL)
            return
        except OSError:
            if not p.is_running():
                break
            time.sleep(1)
    raise RuntimeError("ComfyUI did not become ready. See runtime/comfy-server.log")


def stop():
    p = process()
    if not p:
        return
    try:
        q = request("/queue")
        if q["queue_running"] or q["queue_pending"]:
            raise RuntimeError(
                "ComfyUI has active work. Finish or cancel it before stopping."
            )
    except OSError:
        pass
    for child in reversed(p.children(recursive=True)):
        try:
            child.terminate()
            child.wait(10)
        except psutil.NoSuchProcess:
            pass
    try:
        p.terminate()
        p.wait(10)
    except psutil.NoSuchProcess:
        pass
    STATE.unlink(missing_ok=True)


if __name__ == "__main__":
    if sys.argv[1] == "start":
        with local_lock("training-gpu"), local_lock("comfy-lifecycle", wait=45):
            start()
    elif sys.argv[1] == "stop":
        with local_lock("comfy-lifecycle", wait=45):
            stop()
    else:
        raise ValueError("Unknown service action")
