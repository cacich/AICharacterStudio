"""ComfyUI 模型記憶體：查看用量、立即釋放，以及閒置自動釋放的設定。

閒置計時與自動釋放在 model_memory.go，這裡只負責設定值與手動操作。
"""

import json

import requests

COMFY = "http://127.0.0.1:8189"
# 0 表示不自動釋放（ComfyUI 本身的預設行為：模型留著，下一張比較快）
IDLE_CHOICES = (0, 5, 15, 30, 60)


def read_setting(db):
    row = db.execute("select data from desktop_meta where kind='studio' and id='modelMemory'").fetchone()
    data = json.loads(row[0]) if row else {}
    minutes = data.get("idleUnloadMinutes", 0)
    return {"idleUnloadMinutes": minutes if minutes in IDLE_CHOICES else 0}


def save_setting(db, minutes):
    if not isinstance(minutes, int) or isinstance(minutes, bool) or minutes not in IDLE_CHOICES:
        raise ValueError("不支援的閒置時間")
    with db:
        db.execute("insert or replace into desktop_meta values('studio','modelMemory',?)",
                   (json.dumps({"idleUnloadMinutes": minutes}),))
    return read_setting(db)


def comfy_process_memory(root):
    """ComfyUI 行程（含 venv 啟動器帶出的子行程）佔用的記憶體，單位 byte；沒在跑時回傳 None。"""
    import psutil

    try:
        record = json.loads((root / "runtime" / "comfy-process.json").read_text())
        p = psutil.Process(record["pid"])
        if p.create_time() != record["created"]:
            return None
        procs = [p, *p.children(recursive=True)]
        return {
            # 實際在 RAM 裡的部分，與 Windows 工作管理員的「記憶體」欄一致
            "workingSet": sum(q.memory_info().rss for q in procs),
            # 行程向系統要走的總量，含已被壓縮或移到分頁檔的部分
            "committed": sum(q.memory_info().private for q in procs),
        }
    except (OSError, ValueError, KeyError, psutil.Error):
        return None


def status(root, db):
    out = {**read_setting(db), "running": False, "process": comfy_process_memory(root)}
    try:
        stats = requests.get(COMFY + "/system_stats", timeout=3).json()
        device = (stats.get("devices") or [{}])[0]
        out.update(running=True, vramTotal=device.get("vram_total"), vramFree=device.get("vram_free"),
                   ramTotal=stats.get("system", {}).get("ram_total"), ramFree=stats.get("system", {}).get("ram_free"))
    except (requests.RequestException, ValueError, AttributeError):
        pass
    return out


def free_models():
    """請 ComfyUI 卸下所有模型；正在生成時會等這張跑完才卸下。"""
    try:
        requests.post(COMFY + "/free", json={"unload_models": True, "free_memory": True}, timeout=10).raise_for_status()
    except requests.RequestException as error:
        raise ValueError("ComfyUI 沒有回應，無法釋放模型記憶體") from error
    return True
