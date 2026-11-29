"""刪除 LoRA 一覽裡的權重：檔案移到 Windows 資源回收筒（可還原），並清掉工作室裡的登錄與自訂資料。

還在排隊／執行的任務、或角色預設 LoRA 組合仍在使用時拒絕；自己訓練的 LoRA 不從這裡刪。
"""
import ctypes
import json
import sys
from ctypes import wintypes

from lora_names import path_key


def _recycle(path, undo=True):
    """以 SHFileOperationW 移到資源回收筒；失敗時丟出錯誤，不做永久刪除（undo=False 只供測試）"""
    if sys.platform != "win32":
        raise ValueError("只有 Windows 能移到資源回收筒")

    class SHFILEOPSTRUCTW(ctypes.Structure):
        _fields_ = [
            ("hwnd", wintypes.HWND), ("wFunc", wintypes.UINT), ("pFrom", wintypes.LPCWSTR), ("pTo", wintypes.LPCWSTR),
            ("fFlags", ctypes.c_ushort), ("fAnyOperationsAborted", wintypes.BOOL), ("hNameMappings", ctypes.c_void_p),
            ("lpszProgressTitle", wintypes.LPCWSTR),
        ]

    FO_DELETE, FOF_SILENT, FOF_NOCONFIRMATION, FOF_ALLOWUNDO, FOF_NOERRORUI = 3, 0x4, 0x10, 0x40, 0x400
    flags = FOF_SILENT | FOF_NOCONFIRMATION | FOF_NOERRORUI | (FOF_ALLOWUNDO if undo else 0)
    op = SHFILEOPSTRUCTW(None, FO_DELETE, str(path) + "\0", None, flags, False, None, None)
    result = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
    if result or op.fAnyOperationsAborted or path.exists():
        raise ValueError(f"無法移到資源回收筒（代碼 {result}），檔案可能正被使用")


def delete(p, s):
    from desktop_api import managed

    name = str(p.get("id") or "")
    folder = (s.ROOT / "shared_models/loras").resolve()
    file = managed(folder, name)
    name = file.relative_to(folder).as_posix()
    if file.suffix.lower() != ".safetensors" or not file.is_file():
        raise ValueError("找不到這個 LoRA 檔案")
    db = s.db
    key = path_key(name)
    db.create_function("lora_path_key", 1, path_key, deterministic=True)

    def matches(item, base):
        if not isinstance(item, dict) or not isinstance(item.get("name"), str):
            return False
        ref = item["name"]
        if path_key(ref) == key:
            return True
        if not base and key.startswith("k2/") and path_key(ref) == key[3:]:
            return True  # Older jobs omitted the model ID.
        return base == "krea2-turbo" and path_key(s.krea_lora_name(ref)) == key

    with db:
        db.execute("begin immediate")
        if db.execute("select 1 from records where kind='model' and lora_path_key(json_extract(data,'$.registered'))=?", (key,)).fetchone():
            raise ValueError("這是自己訓練的 LoRA，請從訓練紀錄管理，不從這裡刪除")
        for row in db.execute("select data from records where kind='job' and status in ('queued','running')"):
            job = json.loads(row[0])
            if any(matches(item, job.get("baseModel")) for item in job.get("loras") or []):
                raise ValueError("還有排隊或執行中的任務使用這個 LoRA，請等任務結束再刪除")
        users = []
        for row in db.execute("select data from records where kind='character'"):
            data = json.loads(row[0])
            presets = data.get("generationLoras") or {}
            for base, items in presets.items() if isinstance(presets, dict) else ():
                for item in items if isinstance(items, list) else [items]:
                    if matches(item, base):
                        users.append(data.get("name") or "")
        if users:
            raise ValueError("角色的預設 LoRA 組合仍在使用：" + "、".join(sorted(set(users))) + "，請先從角色設定移除")
        _recycle(file)

        db.execute("delete from downloaded_k2 where lora_path_key(name)=?", (key,))
        db.execute("delete from desktop_meta where kind='lora' and lora_path_key(id)=?", (key,))
        db.execute("delete from records where kind='lora' and lora_path_key(json_extract(data,'$.registered'))=?", (key,))
        db.execute("delete from desktop_hash where lora_path_key(path)=?", (key,))
    for installed in list(s.KREA_LORAS):
        if path_key(installed) == key:
            del s.KREA_LORAS[installed]
    return True
