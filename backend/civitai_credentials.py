"""Civitai 個人金鑰只存於目前 Windows 使用者的本機設定目錄。"""
import ctypes
from ctypes import wintypes
import os
from pathlib import Path
import tempfile


def credential_path():
    directory = Path(os.environ["LOCALAPPDATA"])
    path = directory / "AICharacterStudio" / "Credentials" / "civitai.bin"
    if not directory.is_absolute() or path.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Civitai 金鑰須存放在專案外的 Windows 本機應用程式資料夾")
    return path


def validate(token):
    if not isinstance(token, str):
        raise ValueError("Civitai API Key 格式無效")
    token = token.strip()
    if not (0 < len(token) <= 4096 and token.isascii() and token.isprintable() and " " not in token):
        raise ValueError("Civitai API Key 格式無效")
    return token


class _Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.c_void_p)]


def _crypt(data, *, protect):
    crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
    transform = crypt32.CryptProtectData if protect else crypt32.CryptUnprotectData
    blob_ptr = ctypes.POINTER(_Blob)
    transform.argtypes = [blob_ptr, ctypes.c_void_p, blob_ptr, ctypes.c_void_p, ctypes.c_void_p,
                          wintypes.DWORD, blob_ptr]
    transform.restype = wintypes.BOOL
    free = ctypes.WinDLL("kernel32").LocalFree
    free.argtypes = [ctypes.c_void_p]
    free.restype = ctypes.c_void_p
    buffer = ctypes.create_string_buffer(data)
    source = _Blob(len(data), ctypes.cast(buffer, ctypes.c_void_p))
    result = _Blob()
    # CRYPTPROTECT_UI_FORBIDDEN, with default CurrentUser scope.
    if not transform(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(result)):
        raise ValueError("Windows 無法處理 Civitai API Key，請在設定中重新儲存")
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.memset(result.data, 0, result.size)
        free(result.data)


def api_key():
    if not os.environ.get("LOCALAPPDATA"):
        return os.environ.get("CIVITAI_API_TOKEN", "").strip()
    try:
        data = credential_path().read_bytes()
    except FileNotFoundError:
        return os.environ.get("CIVITAI_API_TOKEN", "").strip()
    return _crypt(data, protect=False).decode("ascii")


def settings(p):
    path = credential_path()
    action = p.get("action", "get")
    if action == "set":
        encrypted = _crypt(validate(p.get("apiKey")).encode("ascii"), protect=True)
        path.parent.mkdir(parents=True, exist_ok=True)
        stream = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
        temporary = Path(stream.name)
        try:
            with stream:
                stream.write(encrypted)
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)
    elif action == "clear":
        path.unlink(missing_ok=True)
    elif action != "get":
        raise ValueError("未知的 Civitai 金鑰設定操作")
    if path.is_file():
        return {"source": "saved"}
    return {"source": "environment" if os.environ.get("CIVITAI_API_TOKEN", "").strip() else "none"}
