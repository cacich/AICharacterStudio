"""模型家族：LoRA 能不能掛在某個模型上，看兩邊的架構家族（SD 1.5、SDXL、Anima…）。

家族的資料（Civitai 的基底名稱、檔頭判斷規則、已下載 checkpoint 的預設值與提示詞寫法）在
configs/model-families.json，前端的 desktop/ui/src/shared/modelFamilies.ts 讀同一份。

檔案屬於哪個家族由 safetensors 的檔頭判斷：前 8 個位元組是檔頭長度，接著是 JSON；只讀檔頭，不載入張量。
結果依路徑、大小、修改時間記在資料庫（model_family），檔案沒變就不再讀。

原則：判斷不出來（家族未知、檔頭讀不到）時一律放行，交給實際執行決定，不因為缺少資訊先擋下。
"""
import json
from pathlib import Path, PureWindowsPath
import re
import sqlite3

from model_config import model_config

UNKNOWN = "unknown"
CHECKPOINT_SUFFIXES = (".safetensors", ".sft")
HEADER_LIMIT = 100 * 1024 * 1024
CONTEXT_KEY = re.compile(r"attn2[._]to_k(?:\.lora_down|\.lora_A|_lora\.down|\.lora\.down)?\.weight$")


def table(root):
    """家族資料；工作區只複製了部分設定檔（例如測試或舊的安裝）時，用程式旁邊那一份。"""
    if not (Path(root) / "configs/model-families.json").is_file():
        root = Path(__file__).resolve().parents[1]
    return model_config(Path(root), "model-families.json")


def label(root, family):
    data = table(root)["families"]
    return data.get(family, {}).get("label") or family or data[UNKNOWN]["label"]


def variant_label(root, family, variant):
    found = table(root)["families"].get(family or "", {}).get("variants", {}).get(variant or "")
    return found["label"] if found else label(root, family)


def known(root, family):
    return bool(family) and family != UNKNOWN and family in table(root)["families"]


def compatible(root, model_family, lora_family):
    """兩個家族能不能一起用：架構相同，或任一邊不知道。"""
    return not known(root, model_family) or not known(root, lora_family) or model_family == lora_family


def family_of_base(root, text):
    """Civitai 的 baseModel（或 LoRA 目錄記的基底）對應到的 (家族, 變體)；認不出時是 (unknown, None)。"""
    value = str(text or "").strip().casefold()
    if not value:
        return UNKNOWN, None
    families = table(root)["families"]
    for key, family in families.items():
        for name, variant in (family.get("variants") or {}).items():
            if any(item.casefold() == value for item in variant.get("civitai") or ()):
                return key, name
        if any(item.casefold() == value for item in family.get("civitai") or ()):
            return key, None
    for key, family in families.items():
        if any(value.startswith(prefix) for prefix in family.get("civitaiPrefix") or ()):
            return key, None
    return UNKNOWN, None


def read_header(path):
    """回傳 (metadata, {張量名稱: 檔頭資訊})；不是 safetensors 或讀不到時回傳 None。"""
    try:
        with open(path, "rb") as f:
            raw = f.read(8)
            if len(raw) < 8:
                return None
            size = int.from_bytes(raw, "little")
            if size < 2 or size > HEADER_LIMIT:
                return None
            data = f.read(size)
        header = json.loads(data)
    except (OSError, ValueError, UnicodeDecodeError):
        return None
    if not isinstance(header, dict):
        return None
    meta = header.pop("__metadata__", None)
    return (meta if isinstance(meta, dict) else {}), header


def _context_dim(tensors):
    for key, info in tensors.items():
        if CONTEXT_KEY.search(key) and isinstance(info, dict):
            shape = info.get("shape")
            if isinstance(shape, list) and len(shape) == 2 and all(isinstance(n, int) for n in shape):
                return shape[1]
    return None


def _matches(rule, keys, context):
    if rule.get("any") and not any(re.search(p, k) for p in rule["any"] for k in keys):
        return False
    if any(not any(re.search(p, k) for k in keys) for p in rule.get("all") or ()):
        return False
    if any(re.search(p, k) for p in rule.get("none") or () for k in keys):
        return False
    if "contextDim" in rule:
        if context is None:
            return not rule.get("contextRequired")
        return context == rule["contextDim"]
    return True


def detect(root, header, kind):
    """kind 是 checkpoint 或 lora；回傳 (家族, 有沒有 v_pred 標記)。"""
    if header is None:
        return UNKNOWN, False
    meta, tensors = header
    data = table(root)
    families = data["families"]
    keys = list(tensors)
    for key in data.get("detectOrder") or families:
        rules = (families.get(key) or {}).get("detect") or {}
        for field, values in (rules.get("metadata") or {}).items():
            value = str(meta.get(field) or "").strip().casefold()
            if value and any(value.startswith(v.casefold()) for v in values):
                return key, "v_pred" in tensors
    context = _context_dim(tensors) if kind == "lora" else None
    for key in data.get("detectOrder") or families:
        rules = (families.get(key) or {}).get("detect") or {}
        if any(_matches(rule, keys, context) for rule in rules.get(kind) or ()):
            return key, "v_pred" in tensors
    return UNKNOWN, "v_pred" in tensors


def _ensure_cache(db):
    if not db.execute("select 1 from sqlite_master where type='table' and name='model_family'").fetchone():
        db.execute("create table if not exists model_family(path text primary key, size integer, mtime integer, family text, vpred integer)")


def file_family(db, root, path, kind, key=None):
    """檔案的 (家族, v_pred)；依路徑、大小、修改時間快取，檔案沒變就不再讀檔頭。
    快取只是加速，寫不進去（例如資料庫正忙）時照樣回傳結果。"""
    path = Path(path)
    try:
        stat = path.stat()
    except OSError:
        return UNKNOWN, False
    key = key or str(path)
    if kind == "checkpoint":
        key = "v2/" + key  # Recheck files indexed before Krea 2 tensor detection.
    try:
        _ensure_cache(db)
        row = db.execute("select family,vpred from model_family where path=? and size=? and mtime=?",
                         (key, stat.st_size, stat.st_mtime_ns)).fetchone()
    except sqlite3.Error:
        row = None
    if row:
        return row[0], bool(row[1])
    family, vpred = detect(root, read_header(path), kind)
    try:
        own = not db.in_transaction
        db.execute("insert or replace into model_family values(?,?,?,?,?)", (key, stat.st_size, stat.st_mtime_ns, family, int(vpred)))
        if own:
            db.commit()
    except sqlite3.Error:
        pass
    return family, vpred


def lora_family(db, root, name):
    """shared_models/loras 底下這個 LoRA 的家族；檔案不在或讀不出來時是 unknown。"""
    base = (Path(root) / "shared_models/loras").resolve()
    try:
        path = (base / str(name or "")).resolve()
    except OSError:
        return UNKNOWN
    if not path.is_relative_to(base) or not path.is_file():
        return UNKNOWN
    return file_family(db, root, path, "lora", "loras/" + path.relative_to(base).as_posix())[0]


def _variant_of(root, family, record, key, vpred):
    """變體（同架構但提示詞與建議設定不同，例如 Illustrious、Pony）：先看 Civitai 記錄的基底，再看檔名與名稱裡的關鍵字。"""
    data = table(root)["families"].get(family) or {}
    variants = data.get("variants") or {}
    if not variants:
        return None
    base_family, base_variant = family_of_base(root, (record or {}).get("base"))
    variant = base_variant if base_family == family and base_variant in variants else None
    if not variant:
        words = " ".join([Path(key).stem, str((record or {}).get("name") or ""), *((record or {}).get("aliases") or [])]).casefold()
        variant = next((name for name, item in variants.items()
                        if any(word.casefold() in words for word in item.get("keywords") or ())), None)
    variant = variant or data.get("defaultVariant")
    if vpred:
        variant = (data.get("vpredVariants") or {}).get(variant, variant)
    return variant


def checkpoint_root(root):
    return Path(root) / "shared_models/checkpoints"


def checkpoint_path(root, key):
    """把 checkpoint 參數（shared_models/checkpoints 底下的相對路徑）轉成檔案；超出這個資料夾或檔案不在時說明原因。"""
    if not isinstance(key, str) or not key.strip():
        raise ValueError("請選擇要使用的模型檔（checkpoint）。")
    windows = PureWindowsPath(key)
    if windows.drive or windows.is_absolute() or ".." in windows.parts or key.startswith(("/", "\\")):
        raise ValueError("模型檔的位置無效，只能使用 shared_models/checkpoints 裡的檔案。")
    base = checkpoint_root(root).resolve()
    path = (base / key).resolve()
    if not path.is_relative_to(base) or path.suffix.lower() not in CHECKPOINT_SUFFIXES:
        raise ValueError("模型檔的位置無效，只能使用 shared_models/checkpoints 裡的 safetensors 檔案。")
    if not path.is_file():
        raise ValueError(f"找不到模型檔 shared_models/checkpoints/{key}，可能已被移除。請重新選擇模型。")
    return path


def _records(db):
    try:
        return {key: json.loads(raw) for key, raw in db.execute("select id,data from desktop_meta where kind='civitaiCheckpoint'")}
    except sqlite3.Error:
        return {}


def describe_checkpoint(db, root, key, path=None, record=None, records=None):
    """一個 checkpoint 的家族、變體與顯示名稱。檔頭判斷的架構為準；檔頭看不出來時才用 Civitai 記錄的基底。"""
    path = Path(path) if path else checkpoint_path(root, key)
    if record is None:
        record = (records if records is not None else _records(db)).get(key)
    family, vpred = file_family(db, root, path, "checkpoint", "checkpoints/" + key)
    if not known(root, family):
        family = family_of_base(root, (record or {}).get("base"))[0]
    variant = _variant_of(root, family, record, key, vpred)
    try:
        size = path.stat().st_size
    except OSError:
        size = 0
    return dict(id=key, name=str((record or {}).get("name") or Path(key).stem), file=Path(key).name, family=family,
                variant=variant, size=size, civitai=bool(record), page=(record or {}).get("page") or "",
                path=str(path.resolve()), base=(record or {}).get("base") or "", sha256=(record or {}).get("sha256") or "")


def checkpoint_files(db, root):
    """可以拿來生成的 checkpoint：shared_models/checkpoints 底下的 safetensors。
    參考資源下載時記下的 Civitai 紀錄還沒有家族時，順手補上（之後列出就不必再判斷）。呼叫端負責交易。"""
    base = checkpoint_root(root)
    if not base.is_dir():
        return []
    records = _records(db)
    out = []
    resolved_base = base.resolve()
    for path in sorted(base.rglob("*")):
        if path.suffix.lower() not in CHECKPOINT_SUFFIXES or not path.is_file():
            continue
        if not path.resolve().is_relative_to(resolved_base):
            continue
        key = path.relative_to(base).as_posix()
        record = records.get(key)
        item = describe_checkpoint(db, root, key, path, record)
        if record is not None and (record.get("family") != item["family"] or record.get("variant") != item["variant"]):
            record.update(family=item["family"], variant=item["variant"])
            db.execute("update desktop_meta set data=? where kind='civitaiCheckpoint' and id=?", (json.dumps(record), key))
        out.append(item)
    return out


def checkpoint_settings(root, family, variant):
    """這個家族與變體的預設採樣值、尺寸與 CLIP 跳過層數（和前端、排程檢查同一份）。"""
    from generation_check import checkpoint_profile
    return checkpoint_profile({"family": family, "variant": variant}, table(root))


def prompt_style(root, family, variant):
    """給助手看的提示詞寫法：變體（或它沿用的變體）有就用，否則用家族的，都沒有時用未知家族的通則。"""
    families = table(root)["families"]
    data = families.get(family or "") or {}
    variants = data.get("variants") or {}
    found = variants.get(variant or "") or {}
    style = found.get("promptStyle") or (variants.get(found.get("like") or "") or {}).get("promptStyle")
    return style or data.get("promptStyle") or families[UNKNOWN]["promptStyle"]
