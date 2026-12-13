"""生成任務的有效性檢查：一份任務參數能不能排入，缺什麼、哪裡超出範圍。

規則全部來自 configs/generation-capabilities.json（各模型支援的生成方式與輸入）與
configs/generation-models.json（尺寸上限）。桌面前端有一份逐條對應的實作
（desktop/ui/src/shared/generationCheck.ts），兩邊對同一份參數必須得到相同的問題清單，
由 scripts/test-generation-check.py 逐一比對。改這裡的規則時要同步改那一份。

這裡只做「看參數就能判斷」的檢查。要查資料庫或檔案的項目（指定的圖是否存在、遮罩是否畫了、
LoRA 是否已登錄、模型檔是否安裝）留在 studio.py。
"""
import math

IMAGE_INPUTS = ("reference", "outfit", "pose")
BLOCK, WARN = "block", "warn"


def _issue(code, level=BLOCK, **params):
    return {"code": code, "level": level, "params": params}


def _number(value, integer=False):
    """轉成數字；轉不了或不是有限數字時回傳 None。
    和 worker 的 check_num 用同一種轉換（整數欄位用 int()，其餘用 float()），所以 worker 收得下的這裡也收得下：
    整數欄位給小數會無條件捨去，布林當成 0／1。前端的實作用同一條規則。"""
    try:
        number = (int if integer else float)(value)
    except (TypeError, ValueError, OverflowError):
        return None
    try:
        return number if math.isfinite(number) else None
    except OverflowError:  # 大到轉不成浮點數的整數：留給範圍檢查擋下
        return number


def _on(lora):
    """這個 LoRA 有沒有啟用：沒寫算啟用，其餘照真假值（worker 也是這樣判斷）。"""
    return bool(lora.get("enabled", True))


def _present(value):
    """有沒有給這一項：None、False、0、空字串算沒有。"""
    return value is not None and value is not False and value != 0 and value != ""


def _range(issues, source, field, limit, max_size, label=None):
    if field not in source:
        return  # 沒給就用預設值
    low, high = limit["range"]
    if high == "maxSize":
        high = max_size
    number = _number(source[field], bool(limit.get("integer")))
    if number is None or not low <= number <= high:
        issues.append(_issue("out-of-range", field=label or field, min=low, max=high))


CHECKPOINT = "checkpoint"


def _own(mapping, key):
    """字典裡有沒有這個鍵（只看自己的鍵）；前端用 hasOwnProperty，兩邊一致。"""
    return mapping.get(key) if isinstance(mapping, dict) and isinstance(key, str) and key in mapping else None


def checkpoint_profile(item, families):
    """已下載的 checkpoint 依家族與變體的預設值（configs/model-families.json）。
    依序疊上：未知家族的中性值、家族的值、變體所沿用（like）的變體、變體本身。認不出的家族或變體只用前面幾層。"""
    table = (families or {}).get("families") or {}
    profile = dict((_own(table, "unknown") or {}).get("checkpoint") or {})
    family = _own(table, item.get("family") or "") or {}
    profile.update(family.get("checkpoint") or {})
    variants = family.get("variants") or {}
    variant = _own(variants, item.get("variant") or "") or {}
    profile.update((_own(variants, variant.get("like") or "") or {}).get("checkpoint") or {})
    profile.update(variant.get("checkpoint") or {})
    return profile


def uses_negative(capabilities, model, family, cfg):
    if model == CHECKPOINT and family == "krea2":
        model = "krea2-turbo"
    rule = capabilities["models"][model]["negative"]
    value = _number(cfg)
    return rule == "always" or (value is not None and abs(value - 1) > 1e-6)


def check(item, capabilities, models, families=None):
    """回傳問題清單，順序固定。item 是送給 enqueue 的任務參數。
    families 是 configs/model-families.json：給了才認得已下載的 checkpoint 依家族而定的尺寸上限，沒給時用模型設定的通用上限。"""
    issues = []
    model = item.get("baseModel") or "anima"
    cap = capabilities["models"].get(model)
    if cap is None or model not in models:
        return [_issue("model-unknown", model=model)]
    profile = checkpoint_profile(item, families) if model == CHECKPOINT and families else {}
    max_size = profile.get("maxSize", models[model]["maxSize"])
    default_cfg = profile.get("cfg", models[model].get("cfg", 1))
    mode = item.get("mode") or "text"
    mode_cap = cap["modes"].get(mode)
    if mode_cap is None:
        return [_issue("mode-unsupported", model=model, mode=mode, modes=list(cap["modes"]))]
    # 只擋沒有提示詞欄位的情況。空白的提示詞後端照樣能跑，要不要擋由各個介面自己決定（桌面在排入前擋）
    if item.get("prompt") is None:
        issues.append(_issue("prompt-empty"))

    inputs = mode_cap["inputs"]
    for name in IMAGE_INPUTS:
        if inputs.get(name) == "required" and not _present(item.get(name)):
            issues.append(_issue("input-missing", input=name, role=mode_cap.get("source", name), mode=mode))
    for name in IMAGE_INPUTS:
        if _present(item.get(name)) and name not in inputs:
            issues.append(_issue("input-unsupported", input=name, model=model, mode=mode,
                                 textOnly=list(cap["modes"]) == ["text"]))

    # 自訂工作流：這次要送的圖依序填進它的 LoadImage 節點，節點不夠就排不進去
    slots = _number(item.get("workflowImageSlots"))
    if slots is not None:
        # ignored 的輸入（文生圖附帶的參考圖）不會送進工作流，不佔圖片節點
        needed = sum(1 for name in IMAGE_INPUTS if _present(item.get(name)) and inputs.get(name) != "ignored")
        if needed > slots:
            issues.append(_issue("workflow-inputs-short", need=needed, have=int(slots)))

    enabled = [lora for lora in item.get("loras") or [] if _on(lora)]
    if enabled and not cap["lora"]:
        issues.append(_issue("lora-unsupported", model=model))
    elif cap["lora"]:
        for lora in enabled:
            for field in ("strength", "clipStrength"):
                bounds = cap["lora"].get(field)
                if bounds and field in lora:
                    number = _number(lora[field])
                    if number is None or not bounds[0] <= number <= bounds[1]:
                        issues.append(_issue("out-of-range", field="lora." + field, min=bounds[0], max=bounds[1],
                                             name=lora.get("name") or ""))

    limits = capabilities["limits"]
    for field in ("steps", "cfg", "width", "height", "batch", "guidance", "reference_strength", "denoise"):
        _range(issues, item, field, limits[field], max_size)
    if _present(item.get("pose")):
        _range(issues, item, "poseDenoise", limits["poseDenoise"], max_size)
    # CLIP 跳過層數只有 checkpoint 會用；其他模型帶這個欄位照舊不理會
    if model == CHECKPOINT:
        _range(issues, item, "clipSkip", limits["clipSkip"], max_size)

    stage = item.get("refinement")
    if _present(stage):
        if not cap["refinement"]:
            issues.append(_issue("refinement-ignored", WARN, model=model))
        elif isinstance(stage, dict):
            for field, limit in capabilities["refinementLimits"].items():
                _range(issues, stage, field, limit, max_size, "refinement." + field)
    if str(item.get("negative") or "").strip() and not uses_negative(
            capabilities, model, item.get("family"), item.get("cfg", default_cfg)):
        issues.append(_issue("negative-ignored", WARN, model=model))
    return issues


MODE_NAMES = {"text": "文生圖", "reference": "參考圖生成", "img2img": "圖生圖", "inpaint": "局部重繪"}
INPUT_NAMES = {"reference": "來源圖", "outfit": "服裝圖", "pose": "動作參考圖", "source": "來源圖", "character": "角色參考圖"}
FIELD_NAMES = {
    "steps": "步數", "cfg": "CFG", "width": "寬度", "height": "高度", "batch": "每批張數", "guidance": "參考引導強度",
    "reference_strength": "參考強度", "denoise": "重繪幅度", "poseDenoise": "動作重繪幅度", "clipSkip": "CLIP 跳過層數",
    "lora.strength": "LoRA 強度", "lora.clipStrength": "LoRA 的 CLIP 強度",
    "refinement.width": "第二階段寬度", "refinement.height": "第二階段高度",
    "refinement.steps": "第二階段步數", "refinement.denoise": "第二階段重繪幅度",
}


def message(issue, models):
    """問題的說明文字（繁體中文）。前端有自己的多語版本，這一份是後端回報用的。"""
    code, p = issue["code"], issue["params"]
    label = lambda key: models.get(key, {}).get("label", key)
    mode = lambda key: MODE_NAMES.get(key, key)
    if code == "model-unknown":
        return "未知的生成模型"
    if code == "mode-unsupported":
        return f"{label(p['model'])} 不支援「{mode(p['mode'])}」，可用的生成方式：{'、'.join(mode(m) for m in p['modes'])}。"
    if code == "prompt-empty":
        return "請填寫正向提示詞。"
    if code == "input-missing":
        what = INPUT_NAMES[p["role"]]
        return f"{mode(p['mode'])}需要{what}，請先選一張圖，或改用文生圖。"
    if code == "input-unsupported":
        if p["textOnly"]:
            return f"{label(p['model'])} 目前只支援純文字生成，服裝和姿勢請用文字描述。"
        if p["input"] == "pose":
            return "動作參考只能用在文生圖或參考圖生成。"
        return f"{mode(p['mode'])}不會用到{INPUT_NAMES[p['input']]}，請移除或改用參考圖生成。"
    if code == "workflow-inputs-short":
        return (f"這個工作流只有 {p['have']} 個圖片輸入節點（LoadImage），這次生成要送 {p['need']} 張圖。"
                "請改用內建配方，或選用有足夠圖片節點的工作流。")
    if code == "lora-unsupported":
        return f"{label(p['model'])} 不支援 LoRA，請停用所有 LoRA。"
    if code == "out-of-range":
        name = FIELD_NAMES.get(p["field"], p["field"])
        target = f"「{p['name']}」的{name}" if p.get("name") else name
        return f"{target}超出範圍 {p['min']}–{p['max']}。"
    if code == "refinement-ignored":
        return f"{label(p['model'])} 沒有第二階段精修，這項設定不會生效。"
    if code == "negative-ignored":
        return f"{label(p['model'])} 在 CFG 1 時只使用正向提示詞。"
    return code


def blocking(issues):
    return next((issue for issue in issues if issue["level"] == BLOCK), None)
