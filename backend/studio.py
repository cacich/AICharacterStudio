"""Local catalog, image review, snapshot and job operations used by the HTTP service."""

from catalog_sync import CatalogConflict
from prompt_tags import with_trigger
from model_config import model_config
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import sys
import time
import uuid
import zipfile
from PIL import Image, ImageOps
from image_deletion import queue_deletion, purge_files

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "workspace"
KREA_LORAS = {}
DB = WORK / "database/studio.sqlite"
db: sqlite3.Connection


def initialize(database=None):
    global db
    from catalog_schema import ensure_schema
    if database is None:
        DB.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB if database is None else database, timeout=20)
    db.row_factory = sqlite3.Row
    db.execute("pragma journal_mode=WAL")
    ensure_schema(db)
    KREA_LORAS.clear()
    KREA_LORAS.update({
        m["path"].removeprefix("loras/"): m
        for m in model_config(ROOT, "krea-loras.json")
    })
    for installed in db.execute("select name,profile from downloaded_k2"):
        KREA_LORAS.setdefault(installed["name"], json.loads(installed["profile"]))
    return db


def save(kind, character, data, status="", key=None):
    key = key or uuid.uuid4().hex
    db.execute(
        "insert into records values(?,?,?,?,?,?)",
        (
            key,
            kind,
            character,
            json.dumps(data, ensure_ascii=False),
            time.time(),
            status,
        ),
    )
    return key


def get(key, kind=None, char=None):
    row = db.execute("select * from records where id=?", (key,)).fetchone()
    if not row or kind and row["kind"] != kind or char and row["character"] != char:
        raise ValueError("找不到指定的專案項目")
    return dict(row) | {"data": json.loads(row["data"])}


def need(key, kind, what, char=None):
    """和 get() 相同，但查不到時說明查的是什麼；what 是完整的一句話。"""
    try:
        return get(key, kind, char)
    except ValueError:
        raise ValueError(what) from None


def workflow_image_slots(doc):
    """一份工作流有幾個圖片輸入節點。worker 綁定時會把這次的圖依序填進這些 LoadImage 節點。"""
    if isinstance(doc.get("nodes"), list):
        return sum(1 for node in doc["nodes"] if isinstance(node, dict) and node.get("type") == "LoadImage")
    return sum(1 for node in doc.values() if isinstance(node, dict) and node.get("class_type") == "LoadImage")


def anima_weights():
    """Anima 可載入的權重：模型清單、官方 LoRA，以及登錄在資料庫裡的自製與下載 LoRA。"""
    manifests = model_config(ROOT, "models.json") + model_config(ROOT, "official-loras.json")
    registered = {Path(m["path"]).name: m for m in manifests}
    for row in db.execute("select data from records where kind in ('model','lora')"):
        m = json.loads(row[0])
        registered[m["registered"]] = {"path": "loras/" + m["registered"], "sha256": m["sha256"], "architecture": "Anima"}
    return manifests, registered


def anima_lora(name, registered):
    """回傳這個 LoRA 的登錄資料；不是 Anima 可用的一般 LoRA 時說明原因。"""
    reference = model_config(ROOT, "anima-base-v1.json")["reference"]["file"]
    item = registered.get(name)
    if item and item["architecture"] == "Anima" and item["path"].startswith("loras/") and name != reference:
        return item
    if krea_lora_name(name or ""):
        raise ValueError(f"「{name}」屬於 Krea 2，目前選用 Anima。請更換模型或停用此 LoRA。")
    if name == reference:
        raise ValueError(f"「{name}」是參考圖模式專用 LoRA，請從一般 LoRA 清單移除。")
    # 檔案已下載、但屬於別的基礎模型（例如 SD 1.5）：說明原因，否則會被當成沒裝好
    row = db.execute("select data from desktop_meta where kind='lora' and id=?", (name or "",)).fetchone()
    base = (json.loads(row[0]).get("base") or "") if row else ""
    label = Path(name or "").stem or name
    if base and base != "Anima":
        raise ValueError(f"「{label}」是 {base} 的 LoRA，Anima 無法載入。請停用它，或改用 Anima 的 LoRA。")
    raise ValueError(f"Anima 已安裝的 LoRA 清單中找不到「{label}」。請先安裝，或停用它。")


def update(key, data, status):
    db.execute(
        "update records set data=?,status=? where id=?",
        (json.dumps(data, ensure_ascii=False), status, key),
    )


def inside(relative):
    path = (WORK / relative).resolve()
    if not path.is_relative_to(WORK.resolve()):
        raise ValueError("路徑超出工作區")
    return path


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def check_text(value, label):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("請填寫" + label)
    return value.strip()


def validate_outfit_presets(presets):
    if not isinstance(presets, dict) or not isinstance(presets.get("options"), list):
        raise ValueError("角色造型清單格式錯誤")
    ids = set()
    for option in presets["options"]:
        if not isinstance(option, dict):
            raise ValueError("角色造型格式錯誤")
        key = check_text(option.get("id"), "造型 ID")
        check_text(option.get("name"), "造型名稱")
        check_text(option.get("prompt"), "造型提示詞")
        if key in ids or key != option["id"]:
            raise ValueError("造型 ID 無效或重複")
        ids.add(key)
    selected = presets.get("selected")
    if not isinstance(selected, str) or (selected and selected not in ids):
        raise ValueError("找不到目前選擇的造型")


def image_record(char, file, name, group, origin, more=None, *, kind="image"):
    with Image.open(file) as im:
        if (
            im.format not in {"JPEG", "PNG", "WEBP", "BMP"}
            or im.width * im.height > 50000000
        ):
            raise ValueError("僅接受 50 MP 以內的 PNG、JPEG、WEBP、BMP")
        im.verify()
    key = uuid.uuid4().hex
    with Image.open(file) as im:
        ext = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp", "BMP": ".bmp"}[im.format]
        preview = ImageOps.exif_transpose(im).convert("RGB")
        width, height = preview.size
        gray = preview.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
        pixels = list(gray.getdata())
        dhash = sum(
            (pixels[y * 9 + x] > pixels[y * 9 + x + 1]) << (y * 8 + x)
            for y in range(8)
            for x in range(8)
        )
        preview.thumbnail((400, 400))
        folder = f"characters/{char}" if kind == "image" else "references"
        thumb = inside(f"{folder}/thumbs/{key}.jpg")
        thumb.parent.mkdir(parents=True, exist_ok=True)
        preview.save(thumb, quality=85)
    dest = inside(f"{folder}/{group.lower()}/{key}{ext}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(file, dest)
    data = {
        "name": name,
        "source": group,
        "origin": origin,
        "path": dest.relative_to(WORK).as_posix(),
        "thumb": thumb.relative_to(WORK).as_posix(),
        "sha256": digest(dest),
        "dhash": f"{dhash:016x}",
        "width": width,
        "height": height,
        "lineage": [key],
        "tags": "",
        "rating": 0,
        "favorite": False,
        "included": False,
        "validation": False,
        "caption": "",
        "review": {},
    }
    data.update(more or {})
    save(
        kind,
        char,
        data,
        "Official" if group == "Official" else "Pending Review",
        key,
    )
    return key


def save_reference(file, category, name, origin="", keywords=""):
    if category not in ("pose", "outfit", "lora-covers"):
        raise ValueError("未知的參考素材類型")
    checksum = digest(file)
    existing = db.execute(
        "select id,data from records where kind='reference' and json_extract(data,'$.source')=? "
        "and json_extract(data,'$.sha256')=?", (category, checksum)
    ).fetchone()
    if existing:
        data = json.loads(existing["data"])
        # Restore a previously imported reference under the same ID if its file was moved.
        dest, thumb = inside(data["path"]), inside(data["thumb"])
        if not dest.is_file() or not thumb.is_file():
            with Image.open(file) as im:
                preview = ImageOps.exif_transpose(im).convert("RGB")
                preview.thumbnail((400, 400))
            for target in (dest, thumb):
                if target.is_file():
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                temporary = target.with_name(uuid.uuid4().hex + ".tmp")
                try:
                    if target == dest:
                        shutil.copyfile(file, temporary)
                    else:
                        preview.save(temporary, "JPEG", quality=85)
                    temporary.replace(target)
                finally:
                    temporary.unlink(missing_ok=True)
        return existing["id"]
    return image_record("", file, name, category, origin, {"keywords": keywords}, kind="reference")


def store_gallery_selection(file, category, name, origin, keywords):
    with db:
        db.execute("begin immediate")
        return save_reference(file, category, name, origin, keywords)


def krea_lora_name(name):
    normalized = name.strip().replace("\\", "/")
    if not normalized.casefold().endswith(".safetensors"):
        normalized += ".safetensors"
    if "/" not in normalized:
        normalized = "K2/" + normalized
    return next((key for key in KREA_LORAS if key.casefold() == normalized.casefold()), None)


def body_first_prompt(prompt, body, trigger):
    # Keep the leading trigger in place when a recipe already supplies it.
    text = prompt.strip()
    prefix = ""
    if trigger:
        match = re.match(re.escape(trigger) + r"(?:\s*[,，]\s*|\s+|$)", text, re.IGNORECASE)
        if match:
            prefix, text = match.group().rstrip(), text[match.end():]
    # An imported recipe can already contain the profile text later in the prompt.
    phrase = r"\s+".join(re.escape(word) for word in body.rstrip(".。").split())
    if phrase:
        text = re.sub(r"(?<!\w)" + phrase + r"(?!\w)[.。]?(?:[ \t]*[,，])?", "", text, flags=re.IGNORECASE)
    return "\n".join(part for part in (prefix, body, text.strip(" \t\r\n,，")) if part)


def apply_character_defaults(p, profile):
    body = (profile.get("body") or "").strip()
    prompt = p.get("prompt") or ""
    if body and prompt.strip():
        if profile.get("bodyPromptPosition") == "front":
            p["prompt"] = body_first_prompt(prompt, body, (profile.get("trigger") or "").strip())
        elif body.rstrip(".。").casefold() not in prompt.casefold():
            p["prompt"] = prompt.rstrip() + "\n" + body
    p.pop("characterLora", None)
    p.pop("characterLoras", None)
    if p.get("baseModel") != "krea2-turbo":
        return
    defaults = profile.get("generationLoras", {}).get("krea2-turbo", [])
    names = []
    for preset in [defaults] if isinstance(defaults, dict) else defaults:
        if not preset.get("enabled", True):
            continue
        name = preset["name"]
        loras = p.setdefault("loras", [])
        if not any(krea_lora_name(item.get("name", "")) == name for item in loras):
            loras.append(dict(preset))
        names.append(name)
    if names:
        p["characterLoras"] = names
        if len(names) == 1:
            p["characterLora"] = names[0]



UPSCALE = "upscale"
UPSCALE_SCALES = (2, 4)


def upscale_request(p, char):
    """驗證只放大任務：來源必須是該角色的圖片，輸出不超過匯入上限 50 MP。"""
    models = model_config(ROOT, "upscale-models.json")
    key = p.setdefault("upscaleModel", next(iter(models)))
    if key not in models:
        raise ValueError("未知的放大模型")
    if p.get("scale") not in UPSCALE_SCALES:
        raise ValueError("放大倍率只能是 2 或 4")
    p["mode"] = UPSCALE
    source = need(p.get("reference"), "image", "找不到要放大的圖，可能已被刪除或移到別的角色。", p.get("referenceCharacter") or char)
    width, height = source["data"].get("width") or 0, source["data"].get("height") or 0
    if width * height * p["scale"] ** 2 > 50000000:
        raise ValueError(f"放大後約 {width * p['scale']} × {height * p['scale']}，超過 50 MP 上限，請改用較小倍率")
    p.update(width=width * p["scale"], height=height * p["scale"])
    return source


CHECKPOINT = "checkpoint"


def checkpoint_model(p):
    """已下載的 checkpoint（baseModel 為 checkpoint）：檔案、家族、變體、顯示名稱與依家族而定的預設值。
    checkpoint 參數是 shared_models/checkpoints 底下的相對路徑；家族以檔案本身為準，前端送來的 family、variant 只是參考。"""
    from model_families import checkpoint_path, checkpoint_root, checkpoint_settings, describe_checkpoint, read_header
    path = checkpoint_path(ROOT, p.get("checkpoint"))
    key = path.relative_to(checkpoint_root(ROOT).resolve()).as_posix()
    info = describe_checkpoint(db, ROOT, key, path)
    info["settings"] = checkpoint_settings(ROOT, info["family"], info["variant"])
    info["companions"] = {}
    if info["family"] == "krea2" and not (p.get("workflowId") or p.get("workflowFile")):
        header = read_header(path)
        if header is not None:
            # ComfyUI's Krea2 loader looks for these namespaces in bundled checkpoints.
            tensors = header[1]
            files = model_config(ROOT, "generation-models.json")["krea2-turbo"]["files"]
            for item in files:
                category = item["path"].split("/")[0]
                if category not in ("text_encoders", "vae") or any(k.startswith(category + ".") for k in tensors):
                    continue
                if not (ROOT / "shared_models" / item["path"]).is_file():
                    raise ValueError(f"Krea 2 模型需要配套檔 shared_models/{item['path']}，請先安裝 Krea 2 模型組。")
                info["companions"][category] = item
    return info


def checkpoint_lora(name, model):
    """checkpoint 模型的 LoRA：只要放在 shared_models/loras 底下、家族和模型相容就能用（不必登錄）。
    家族判斷不出來時放行。回傳 (檔名, 問題說明, 是不是家族不合)；沒有問題時說明是空字串。"""
    from model_families import compatible, label, lora_family
    base = (ROOT / "shared_models/loras").resolve()
    shown = Path(str(name or "")).stem or str(name or "") or "（未填檔名）"
    try:
        path = (base / str(name or "")).resolve()
    except OSError:
        path = base
    if not name or not path.is_relative_to(base) or path == base or not path.is_file():
        return name, f"找不到「{shown}」（shared_models/loras），請確認已下載，或停用它。", False
    key = path.relative_to(base).as_posix()
    family = lora_family(db, ROOT, key)
    if not compatible(ROOT, model["family"], family):
        target = label(ROOT, model["family"])
        return key, (f"「{shown}」是 {label(ROOT, family)} 的 LoRA，{model['name']}（{target}）無法載入。"
                     f"請停用它，或改用 {target} 的 LoRA。"), True
    return key, "", False


def generation_references(p, char):
    """檢查一筆生成任務並取回它用到的圖。排程（enqueue）與 worker 開跑前各呼叫一次。"""
    from generation_check import blocking, check, message
    profiles = model_config(ROOT, "generation-models.json")
    # 已下載的 checkpoint：家族與變體以檔案本身為準，先認出來，尺寸上限等依家族的檢查才對得上
    checkpoint = checkpoint_error = None
    if (p.get("baseModel") or "anima") == CHECKPOINT:
        try:
            checkpoint = checkpoint_model(p)
        except ValueError as exc:
            checkpoint_error = exc
        else:
            p.update(checkpoint=checkpoint["id"], family=checkpoint["family"])
            if checkpoint["variant"]:
                p["variant"] = checkpoint["variant"]
            else:
                p.pop("variant", None)
    # 看參數就能判斷的規則在 generation_check，前端有同一套；查資料庫與檔案的檢查接在後面
    # 舊請求的 outfitGuide="description" 表示服裝只用文字描述、不送服裝圖，檢查時不把它算成要送的圖
    described = p.get("outfitGuide") == "description"
    from model_families import table as family_table
    issues = check(dict(p, outfit=None) if described else p, model_config(ROOT, "generation-capabilities.json"), profiles,
                   family_table(ROOT))
    found = blocking(issues)
    if found:
        raise ValueError(message(found, profiles))
    # 不會擋下、但設定不會生效的項目記在任務上
    p.pop("negativeStrength", None)
    p.pop("nag_scale", None)
    ignored = [issue["code"] for issue in issues]
    if "negative-ignored" in ignored:
        p["negative"] = ""
    if ignored:
        p["warnings"] = ignored
    else:
        p.pop("warnings", None)
    refs = {}
    mode = p.get("mode") or "text"
    base_model = p.get("baseModel") or "anima"
    if base_model == "anima":
        registered = anima_weights()[1]
        for lora in p.get("loras", []):
            if lora.get("enabled", True):
                anima_lora(lora.get("name", ""), registered)
    elif base_model == CHECKPOINT:
        if checkpoint_error:
            raise checkpoint_error
        problems = []
        # 選用自訂工作流時，流程裡的模型以前是照 Anima 的規則處理、家族不合的 LoRA 只是不生效，圖照樣出；
        # 這裡不因為家族不合而擋下，維持原本跑得動的組合
        custom = bool(p.get("workflowId") or p.get("workflowFile"))
        for lora in p.get("loras", []):
            if not lora.get("enabled", True):
                continue
            key, problem, mismatch = checkpoint_lora(lora.get("name"), checkpoint)
            if problem and not (mismatch and custom):
                problems.append(problem)
            else:
                lora["name"] = key
        if problems:
            raise ValueError(f"{checkpoint['name']} 的 LoRA 無法載入：\n" + "\n".join(problems))
    else:
        files = list(profiles[base_model]["files"])
        problems = []
        model_label = profiles[base_model]["label"]
        for lora in p.get("loras", []):
            if not lora.get("enabled", True):
                continue
            name = lora.get("name") or ""
            if base_model != "krea2-turbo":
                problems.append(f"{name}：工作室的 {model_label} 配方尚未支援載入 LoRA，請停用此項。")
                continue
            key = krea_lora_name(name)
            if not key:
                official = model_config(ROOT, "official-loras.json")
                anima = [item["path"].removeprefix("loras/") for item in official]
                anima.extend(r[0] for r in db.execute(
                    "select json_extract(data,'$.registered') from records where kind in ('model','lora')"
                ) if r[0])
                if any(item.casefold() == name.replace("\\", "/").casefold() for item in anima):
                    problems.append(f"{name}：這是 Anima 的 LoRA，請切換到 Anima 或停用此項。")
                else:
                    problems.append(f"{name or '（未填檔名）'}：在 K2 的已登錄清單中找不到，請核對檔名或到參考資源安裝。")
                continue
            profile = KREA_LORAS[key]
            if not (ROOT / "shared_models" / profile["path"]).is_file():
                problems.append(f"{key}：已登錄，但缺少檔案 shared_models/{profile['path']}，請重新安裝。")
                continue
            # 強度的範圍每個 Krea 2 LoRA 自己訂（有些是 -4 到 5），和 worker 用同一個範圍
            low, high = profile.get("strengthRange", (-3, 3))
            if "strength" in lora:
                try:
                    strength = float(lora["strength"])
                except (TypeError, ValueError):
                    strength = None
                if strength is None or not low <= strength <= high:
                    problems.append(f"{key}：強度超出這個 LoRA 的範圍 {low}–{high}。")
                    continue
            lora["name"] = key
        if problems:
            raise ValueError(f"{model_label} 配方的 LoRA 無法載入：\n" + "\n".join(problems))
        for item in files:
            if not (ROOT / "shared_models" / item["path"]).is_file():
                raise ValueError("模型尚未安裝完成：" + item["path"])
    if mode != "text":
        needed = {"img2img": "圖生圖需要來源圖", "inpaint": "局部重繪需要來源圖",
                  "reference": "參考圖生成需要角色參考圖"}[mode]
        refs["reference"] = need(p["reference"], "image", needed + "，但指定的圖找不到，或不屬於這次生成的角色。請重新選擇。",
                                 p.get("referenceCharacter") or char)
        if mode == "inpaint":
            # 遮罩就是來源圖的透明區域；沒有透明像素代表還沒畫要重繪的範圍
            with Image.open(inside(refs["reference"]["data"]["path"])) as source:
                # 調色盤格式的 PNG 把透明度記在 tRNS，轉成 RGBA 才看得到
                if source.mode == "P" and "transparency" in source.info:
                    source = source.convert("RGBA")
                if "A" not in source.getbands() or source.getchannel("A").getextrema()[0] == 255:
                    raise ValueError("局部重繪的來源圖還沒有畫遮罩。請在手動配方按「繪製遮罩」標出要重繪的範圍。")
    for slot in ("outfit", "pose"):
        if not p.get(slot):
            continue
        what = "服裝圖" if slot == "outfit" else "動作參考圖"
        row = need(p[slot], "reference", f"找不到指定的{what}，可能已被刪除。請重新選擇。")
        if row["data"]["source"] != slot:
            raise ValueError(f"指定的{what}類型不符，請重新選擇。")
        if slot == "outfit" and described:
            continue
        refs[slot] = row
    return refs


def snapshot_build_active(folder):
    """The immutable owner marker survives a crash, but the owning process does not."""
    import psutil
    marker = folder / ".builder"
    try:
        pid, started = json.loads(marker.read_text("utf8"))
        return psutil.Process(pid).create_time() == started
    except psutil.AccessDenied:
        return True
    except (FileNotFoundError, ValueError, TypeError, psutil.NoSuchProcess):
        return False


def snapshot(char, params, *, release_write_lock=False):
    project = get(char, "character")["data"]
    curated = "imageIds" in params
    trigger = check_text(params.get("trigger") if curated else project.get("trigger"), "Trigger Word")
    if curated:
        ids = params["imageIds"]
        validation = set(params.get("validationIds", []))
        if not isinstance(ids,list) or len(set(ids)) != len(ids) or not validation.issubset(ids):
            raise ValueError("請確認訓練與驗證清單")
        rows = [get(i,"image") for i in ids]
        for r in rows:
            if r["status"] != "Approved" or r["data"].get("review",{}).get("coreError"):
                raise ValueError("只能選用已核准且無核心特徵錯誤的圖")
            r["data"]["validation"] = r["id"] in validation
            r["data"]["characterId"] = r["character"]
    else:
        rows = [get(r[0]) for r in db.execute("select id from records where character=? and kind='image' and status='Approved' and json_extract(data,'$.included')=1 order by id",(char,))]
    if not any(not r["data"]["validation"] for r in rows):
        raise ValueError("請先人工核准並勾選至少一張訓練圖片")
    key = uuid.uuid4().hex
    base = inside(f"characters/{char}/datasets/{key}")
    weights = {k: int(params.get(k, 1)) for k in ("Official", "Others", "Synthetic", "Corrected")}
    if any(not 1 <= w <= 100 for w in weights.values()):
        raise ValueError("抽樣重複次數須在 1–100 之間")
    items = []
    checksums = set()
    lineage_by_split = {False: set(), True: set()}
    hashes_by_split = {False: set(), True: set()}
    for r in rows:
        d = r["data"]
        if not d["caption"].strip():
            raise ValueError("圖片缺少 caption：" + d["name"])
        split = bool(d["validation"])
        dhash = int(d["dhash"], 16)
        if (d["sha256"] in checksums or lineage_by_split[not split].intersection(d["lineage"])
                or any((dhash ^ other).bit_count() <= 5 for other in hashes_by_split[not split])):
            raise ValueError("快照包含重複圖片或訓練／驗證近似圖：" + d["name"])
        checksums.add(d["sha256"])
        lineage_by_split[split].update(d["lineage"])
        hashes_by_split[split].add(dhash)
        cap = with_trigger(d["caption"], trigger)
        items.append(
            {**d, "id": r["id"], "caption": cap, "repeats": weights[d["source"]]}
        )
    base.mkdir(parents=True)
    report = base / ".build.json"
    progress = {"name": params.get("name") or key[:8], "total": len(items)}

    def phase(stage, file=""):
        progress.update(stage=stage, file=file)
        report.write_text(json.dumps(progress, ensure_ascii=False), "utf8")

    marker = base / ".builder"
    try:
        if release_write_lock:
            import psutil
            process = psutil.Process()
            marker.write_text(json.dumps([process.pid, process.create_time()]), "utf8")
            db.commit()
        for item in items:
            phase("複製圖片與標註", item["name"])
            src = inside(item["path"])
            split = "validation" if item["validation"] else "train"
            dest = base / split / item["source"] / (item["id"] + src.suffix)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dest)
            if digest(dest) != item["sha256"]:
                raise ValueError("圖片雜湊已變更")
            dest.with_suffix(".txt").write_text(item["caption"], encoding="utf8")
            item["file"] = dest.relative_to(base).as_posix()
        manifest = {"id": key, "trigger": trigger, "weights": weights, "kind": params.get("kind","character"), "subject": params.get("subject",project["name"]), "images": items}
        phase("寫入 manifest")
        target = base / "manifest.json"
        target.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf8"
        )
        archive = base / "dataset.zip"
        phase("封裝 ZIP")
        with zipfile.ZipFile(archive, "x", zipfile.ZIP_DEFLATED, compresslevel=1) as z:
            for f in base.rglob("*"):
                if f.is_file() and f not in (archive, report, marker):
                    z.write(f, f.relative_to(base))
        phase("登錄資料集版本")
        if release_write_lock:
            db.execute("begin immediate")
            get(char, "character")
            for selected in rows:
                current = get(selected["id"], "image", selected["character"])
                if current["status"] != "Approved" or current["data"].get("review", {}).get("coreError"):
                    raise ValueError("素材核准狀態已變更，請重新選擇")
        result = save(
            "snapshot",
            char,
            {
                "name": params.get("name") or key[:8],
                "path": target.relative_to(WORK).as_posix(),
                "archive": archive.relative_to(WORK).as_posix(),
                "sha256": digest(target),
                "count": len(items),
                "kind": manifest["kind"], "subject": manifest["subject"], "weights": weights,
                "imageIds": [r["id"] for r in rows], "validationIds": [r["id"] for r in rows if r["data"]["validation"]],
                "train": sum(not i["validation"] for i in items),
                "trigger": trigger,
            },
            key=key,
        )
        report.unlink()
        return result
    except Exception as exc:
        progress["error"] = str(exc)
        try:
            report.write_text(json.dumps(progress, ensure_ascii=False), "utf8")
        except OSError:
            pass
        raise
    finally:
        marker.unlink(missing_ok=True)


def ordinary_anima_lora(tensors):
    meta = tensors.metadata() or {}
    return "anima_ref_adapter" not in meta and (
        meta.get("ss_network_module") == "networks.lora_anima"
        or meta.get("ss_base_model_version") == "anima"
        or any(k.startswith("diffusion_model.blocks.") and ".adaln_modulation_cross_attn." in k
               and k.endswith(".lora_A.weight") for k in tensors.keys())
    )


def action(op, p, *, use_character_defaults=True):
    if op == "character":
        key = p.pop("id", None)
        current = get(key, "character")["data"] if key else {}
        expected = p.pop("expectedFields", {})
        for field, old in expected.items():
            if current.get(field) != old and current.get(field) != p.get(field):
                raise CatalogConflict("角色欄位已由其他分頁修改：" + field)
        portrait = p.get("portraitId")
        if portrait and (portrait != current.get("portraitId") or "portraitFocus" in p):
            if not key or not isinstance(portrait, str) or not db.execute(
                "select 1 from records where kind='image' and id=? and character=?", (portrait, key)
            ).fetchone():
                raise CatalogConflict("立繪圖片已移動或刪除，請重新選擇")
        p = {**current, **p}
        for field, label in (("game", "作品名稱"), ("name", "角色名稱"), ("trigger", "Trigger Word")):
            check_text(p.get(field), label)
        if db.execute("select id from records where kind='character' and lower(json_extract(data,'$.trigger'))=lower(?) and id!=?", (p["trigger"].strip(), key or "")).fetchone():
            raise ValueError("Trigger Word 已有其他角色使用")
        existing = current
        if "outfitPresets" in p and ("outfitPresets" not in existing or p["outfitPresets"] != existing["outfitPresets"]):
            validate_outfit_presets(p["outfitPresets"])
        if "generationLoras" in p and p["generationLoras"] != existing.get("generationLoras"):
            presets = p["generationLoras"]
            if not isinstance(presets, dict):
                raise ValueError("角色的 LoRA 設定格式錯誤")
            stack = presets.get("krea2-turbo", [])
            if isinstance(stack, dict):
                stack = [stack]
            if not isinstance(stack, list):
                raise ValueError("角色的 LoRA 組合格式錯誤")
            seen = set()
            for preset in stack:
                name = preset.get("name") if isinstance(preset, dict) else None
                file = krea_lora_name(name) if isinstance(name, str) else None
                if not file or not (ROOT / "shared_models" / KREA_LORAS[file]["path"]).is_file():
                    raise ValueError("找不到角色指定的 Krea 2 LoRA：" + str(name))
                if file in seen:
                    raise ValueError("角色的 LoRA 組合中有重複的檔案：" + file)
                seen.add(file)
                if not isinstance(preset.get("enabled", True), bool):
                    raise ValueError("角色的 LoRA 啟用狀態格式錯誤")
                for field, bounds in (("strength", KREA_LORAS[file].get("strengthRange", [-3, 3])), ("clipStrength", [-3, 3])):
                    value = preset.get(field)
                    if type(value) not in (int, float) or not bounds[0] <= value <= bounds[1]:
                        raise ValueError(f"{file} 的 {field} 必須介於 {bounds[0]} 和 {bounds[1]} 之間")
                preset["name"] = file
        if key:
            p = {**existing, **p}
            update(key, p, "")
            return key
        key = uuid.uuid4().hex
        return save("character", key, p, key=key)
    char = p.pop("character", "")
    if op == "deleteImages" and "trashVersions" in p:
        if not isinstance(p["trashVersions"], dict):
            raise ValueError("待刪除確認資料無效")
        return queue_deletion(db, char, p.get("ids"), p["trashVersions"], workspace=WORK)
    character = get(char, "character")
    if op == "deleteImages":
        return queue_deletion(db, char, p.get("ids"), workspace=WORK)
    if op == "import":
        group = p.get("source", "Official")
        if group not in ("Official", "Others", "Synthetic", "Corrected"):
            raise ValueError("圖片來源無效")
        tmp = inside("incoming/" + uuid.uuid4().hex)
        tmp.parent.mkdir(exist_ok=True)
        try:
            tmp.write_bytes(base64.b64decode(p["bytes"], validate=True))
            if p.get("referenceType"):
                return save_reference(tmp, p["referenceType"], Path(p["name"]).name)
            more = {k: p[k] for k in ("medium","license") if k in p}
            if p.get("parent"):
                more["lineage"] = get(p["parent"], "image", char)["data"]["lineage"]
            return image_record(
                char, tmp, Path(p["name"]).name, group, p.get("origin", ""), more
            )
        finally:
            tmp.unlink(missing_ok=True)
    if op == "review":
        ids = p["ids"]
        if not ids:
            raise ValueError("請選取圖片")
        for i in ids:
            row = get(i, "image", char)
            d = row["data"]
            for field, old in p.get("expectedById", {}).get(i, p.get("expectedFields", {})).items():
                current = row["status"] if field == "status" else d.get(field)
                if current != old and current != p.get(field):
                    raise CatalogConflict("審核欄位已由其他分頁修改：" + field)
            for k in (
                "caption",
                "tags",
                "rating",
                "favorite",
                "validation",
                "medium", "license", "origin",
                "included",
                "review",
            ):
                if k in p:
                    d[k] = p[k]
            status = p.get("status", row["status"])
            if status not in (
                "Official",
                "Generated",
                "Pending Review",
                "Approved",
                "Rejected",
                "Needs Correction",
            ):
                raise ValueError("審核狀態無效")
            if status != "Approved" or d.get("review", {}).get("coreError"):
                d["included"] = False
            update(i, d, status)
        return ids
    if op == "export":
        row = get(p["id"], "snapshot", char)
        d = row["data"]
        manifest = inside(d["path"])
        if digest(manifest) != d["sha256"]:
            raise ValueError("快照雜湊不符")
        arc = manifest.parent / "dataset.zip"
        if not arc.exists():
            tmp = arc.with_suffix(".tmp")
            with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as z:
                z.write(manifest, "manifest.json")
                for item in json.loads(manifest.read_text(encoding="utf8"))["images"]:
                    src = manifest.parent / item["file"]
                    if digest(src) != item["sha256"]:
                        raise ValueError("快照影像雜湊不符")
                    for f in (src, src.with_suffix(".txt")):
                        z.write(f, f.relative_to(manifest.parent))
            os.replace(tmp, arc)
        d["archive"] = arc.relative_to(WORK).as_posix()
        update(row["id"], d, row["status"])
        return row["id"]
    if op == "snapshot":
        return snapshot(char, p)
    if op == "workflow":
        import copy
        from desktop_workflow import strip_guidance
        doc = copy.deepcopy(p["json"])
        if not isinstance(doc, dict):
            raise ValueError("工作流須是 JSON 物件")
        if isinstance(doc.get("nodes"), list) and "links" in doc:
            fmt = "canvas"
        elif doc and all(
            isinstance(n, dict)
            and "class_type" in n
            and isinstance(n.get("inputs"), dict)
            for n in doc.values()
        ):
            fmt = "api"
        else:
            raise ValueError("無法辨識 ComfyUI workflow 格式")
        strip_guidance(doc)
        key = uuid.uuid4().hex
        target = inside(f"characters/{char}/workflows/{key}.json")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(
            json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf8"
        )
        return save(
            "workflow",
            char,
            {
                "name": check_text(p.get("name"), "名稱"),
                "version": check_text(p.get("version"), "版本"),
                "format": fmt,
                "path": target.relative_to(WORK).as_posix(),
                "sha256": digest(target),
            },
            key=key,
        )
    if op == "register":
        from safetensors import safe_open

        name = check_text(p.get("file"), "檔名")
        if Path(name).name != name or not name.lower().endswith(".safetensors"):
            raise ValueError("請選擇本機 LoRA 檔名")
        file = ROOT / "shared_models/loras" / name
        with safe_open(file, framework="numpy") as f:
            if not ordinary_anima_lora(f):
                raise ValueError("模型資訊或張量結構未能確認為普通 Anima LoRA")
        return save(
            "lora",
            char,
            {
                "registered": name,
                "architecture": "Anima",
                "category": p.get("category", "Style"),
                "version": check_text(p.get("version"), "版本"),
                "source": check_text(p.get("source"), "來源"),
                "license": check_text(p.get("license"), "授權"),
                "sha256": digest(file),
            },
        )
    if op == "checkpoint":
        row = get(p["id"], "job", char)
        if row["status"] != "running" or row["data"].get("task") != "train":
            raise ValueError("訓練未執行")
        control = inside(f"characters/{char}/training_runs/{row['id']}/character_run")
        if not (control / "status.json").is_file():
            raise ValueError("仍在載入，請待訓練開始後保存")
        sys.path.insert(0, str(ROOT / "runtime/trainer/tools"))
        from run_control_cli import send_command

        return [
            send_command(str(control), {"command": cmd})
            for cmd in ("save", "save_state")
        ]
    if op == "checkpointModel":
        parent = get(p["id"], "model", char)["data"]
        filename = p["file"]
        if filename not in parent["checkpoints"] or Path(filename).name != filename:
            raise ValueError("未知 Checkpoint")
        path = inside(parent["path"]).parent / filename
        sha = digest(path)
        dest = ROOT / "shared_models/loras" / ("ckpt-" + sha + ".safetensors")
        if not dest.exists():
            os.link(path, dest)
        state = path.parent / (path.stem + "-state")
        return save(
            "model",
            char,
            {
                **parent,
                "name": parent["name"] + " / " + path.stem,
                "path": path.relative_to(WORK).as_posix(),
                "state": state.relative_to(WORK).as_posix(),
                "sha256": sha,
                "registered": dest.name,
                "checkpointOf": p["id"],
            },
        )
    if op == "template":
        return save("template", char, p)
    if op == "evaluation":
        return save("evaluation", char, p)
    if op == "enqueue":
        if p.get("task") not in ("generate", "train", "tag"):
            raise ValueError("任務類型無效")
        if p["task"] == "train":
            snap=get(p["snapshot"],"snapshot")
            if snap["character"]!=char and not snap["data"].get("imageIds"): raise ValueError("快照所屬角色不符")
        if p["task"] == "generate" and p.get("baseModel") == UPSCALE:
            upscale_request(p, char)
            return save("job", char, p, "queued")
        if p["task"] == "generate":
            if p.get("workflowId"):
                wf=need(p["workflowId"],"workflow","這次生成使用的工作流版本已被移除，請重新選擇工作流或重新取得方案。")["data"]
                file=inside(wf["path"])
                if digest(file)!=wf["sha256"]:raise ValueError("指定工作流已變更")
                p["workflowFile"]=wf["path"];p["workflowHash"]=wf["sha256"]
                doc = json.loads(file.read_text("utf8"))
                slots = workflow_image_slots(doc)
                if not slots and p.get("mode") == "img2img":
                    from artwork_metadata import canvas_graph
                    from desktop_workflow import source_latent_inputs
                    graph = canvas_graph(doc) if isinstance(doc.get("nodes"), list) else doc
                    slots = int(bool(source_latent_inputs(graph)))
                p["workflowImageSlots"] = slots
            else:
                p.pop("workflowFile",None);p.pop("workflowHash",None);p.pop("workflowImageSlots",None)
            if use_character_defaults:
                apply_character_defaults(p, character["data"])
            generation_references(p, char)
        if p["task"] == "tag":
            for key in p.get("ids", []):
                get(key, "image", char)
        return save("job", char, p, "queued")
    if op == "retry":
        row = get(p["id"], "job", char)
        data = row["data"]
        for k in (
            "error",
            "progress",
            "result",
            "prompt_id",
            "preview",
            "previewTime",
            "progressNode",
            "node",
            "completedNodes",
            "nodeSeconds",
            "started",
            "finished",
            "log",
            "stoppedSafely",
            "trainerPid",
            "trainerCreated",
            "peakRamMiB",
            "peakVramMiB",
            "step",
            "totalSteps",
            "elapsed",
            "losses",
            "eta",
            "epoch",
            "currentLR",
            "lastCheckpoint",
            "lastSample",
        ):
            data.pop(k, None)
        return action("enqueue", {**data, "character": char}, use_character_defaults=False)
    if op == "cancel":
        row = get(p["id"], "job", char)
        if row["status"] == "queued":
            update(row["id"], row["data"], "cancelled")
        elif row["status"] == "running":
            inside(f"jobs/{row['id']}.cancel").touch()
        return row["id"]
    raise ValueError("未知操作")


def execute_request(op, p):
    output_dir = ROOT / "runtime/comfyui/output/studio"
    if op == "desktop":
        from desktop_api import dispatch
        result = dispatch(p, sys.modules[__name__])
        if p.get("op") == "removeCharacter":
            result["pendingFiles"] = purge_files(db, WORK, output_dir)
        elif p.get("op") == "moveOutputs":
            result = dict(result, pendingFiles=purge_files(db, WORK, output_dir))
        elif p.get("op") == "moveImages":
            result = {"moved": result, "pendingFiles": purge_files(db, WORK, output_dir)}
        elif p.get("op") == "workflowEdit" and p.get("action") in ("delete", "deleteGroup"):
            purge_files(db, WORK, output_dir)
    elif op == "purgeImageFiles":
        result = purge_files(db, WORK, output_dir)
    elif op == "snapshot":
        with db:
            db.execute("begin immediate")
            result = snapshot(p.pop("character"), p, release_write_lock=True)
    elif op == "pickReference":
        from gallery_picker import pick
        get(p.get("character"), "character")
        result = pick(p.get("referenceType"), store_gallery_selection)
    else:
        with db:
            db.execute("begin immediate")
            result = action(op, p)
        if op == "deleteImages":
            if not isinstance(result, dict):
                result = {"deleted": result}
            result["pendingFiles"] = purge_files(db, WORK, output_dir)
    return result


def error_reply(exc):
    return {"error": str(exc), "conflict": isinstance(exc, CatalogConflict)}


def serve_requests():
    # Each call gets its own connection and current installed-weight list.
    from contextlib import redirect_stdout
    for line in sys.stdin:
        try:
            request = json.loads(line)
            with redirect_stdout(sys.stderr):
                connection = initialize()
                try:
                    result = execute_request(request["op"], request["payload"])
                finally:
                    connection.close()
            reply = "+" + json.dumps({"result": result}, ensure_ascii=False, separators=(",", ":"))
        except Exception as exc:
            reply = "-" + json.dumps(error_reply(exc))
        print(reply, flush=True)


if __name__ == "__main__":
    try:
        op = sys.argv[1]
        if op == "serve":
            serve_requests()
        else:
            initialize()
            if op != "init":
                payload = json.load(sys.stdin) if op != "purgeImageFiles" else {}
                print(json.dumps({"result": execute_request(op, payload)}))
    except Exception as exc:
        print(json.dumps(error_reply(exc)))
        sys.exit(1)
