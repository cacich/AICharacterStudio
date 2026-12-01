"""從 LoRA 的來源網址（Civitai、Hugging Face）讀取公開資訊，填進 LoRA「編輯資料」。

只讀取公開的模型資訊，不下載權重、不需要帳號。回傳的欄位對應編輯表單；
授權以結構化資料回傳，由介面依語言組成文字。
"""
import html
import re
from pathlib import PurePosixPath
from urllib.parse import parse_qs, quote, urlparse

import requests

HEADERS = {"User-Agent": "AICharacterStudio/1.0"}
TIMEOUT = 20
BASES = (("krea", "Krea 2"), ("anima", "Anima"), ("illustrious", "Illustrious-XL"), ("noob", "NoobAI-XL"))
# 依優先順序比對標籤：角色、服裝、畫風、光影、概念
TYPES = (
    ("character", ("character", "characters", "角色")),
    ("outfit", ("clothing", "outfit", "costume", "服裝")),
    ("style", ("style", "art style", "artstyle", "畫風")),
    ("lighting", ("lighting", "光影")),
    ("concept", ("concept", "concepts", "概念")),
)
SKIP_TAG = re.compile(r"^(license|base_model|region|endpoints_compatible|diffusers|lora|safetensors|template|dataset|arxiv|doi):?", re.I)


def _base(text):
    low = str(text or "").lower()
    return next((label for key, label in BASES if key in low), "")


def _type(tags):
    low = [str(t).strip().lower() for t in tags]
    return next((kind for kind, words in TYPES if any(w in low for w in words)), "")


def _text(value, limit):
    value = html.unescape(re.sub(r"<[^>]+>", " ", str(value or "")))
    return re.sub(r"\s+", " ", value).strip()[:limit]


def _get(url):
    try:
        r = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
    except requests.RequestException as exc:
        raise ValueError(f"無法連到來源網站（{type(exc).__name__}）") from None
    if r.status_code == 404:
        raise ValueError("來源網站找不到這個模型")
    if r.status_code in (401, 403):
        raise ValueError("這個模型需要登入才能讀取資訊，請手動填寫")
    if not r.ok:
        raise ValueError(f"來源網站回應錯誤（{r.status_code}）")
    return r.json()


def _civitai(u, file):
    path = u.path
    model_id = re.search(r"/models/(\d+)", path)
    version_id = parse_qs(u.query).get("modelVersionId", [None])[0]
    download = re.search(r"/api/download/models/(\d+)", path)
    if download:
        version_id = download.group(1)
        model_id = None
    if not model_id:
        if not version_id:
            raise ValueError("網址裡找不到 Civitai 模型編號")
        model = _get(f"https://civitai.com/api/v1/model-versions/{version_id}").get("modelId")
        if not model:
            raise ValueError("找不到這個版本所屬的模型")
        mid = str(model)
    else:
        mid = model_id.group(1)
    data = _get(f"https://civitai.com/api/v1/models/{mid}")
    versions = data.get("modelVersions") or []
    if not versions:
        raise ValueError("這個模型沒有可用的版本")
    name = PurePosixPath(str(file or "")).name.lower()
    version = (
        next((v for v in versions if str(v.get("id")) == str(version_id)), None)
        or next((v for v in versions if name and any(str(f.get("name", "")).lower() == name for f in v.get("files") or [])), None)
        or versions[0]
    )
    return civitai_info(data, version, mid)


def civitai_info(data, version, mid):
    tags = [str(t) for t in data.get("tags") or []]
    return dict(
        site="Civitai",
        name=str(data.get("name") or "")[:80],
        version=str(version.get("name") or "")[:40],
        author=str((data.get("creator") or {}).get("username") or "")[:60],
        source=f"https://civitai.com/models/{mid}?modelVersionId={version.get('id')}",
        base=_base(version.get("baseModel")),
        baseRaw=str(version.get("baseModel") or ""),
        type=_type(tags),
        triggers=[str(w).strip() for w in version.get("trainedWords") or [] if str(w).strip()][:8],
        tags=tags[:10],
        note=_text(data.get("description"), 400),
        license=dict(
            kind="civitai",
            commercial=bool(data.get("allowCommercialUse")),
            derivatives=bool(data.get("allowDerivatives")),
            noCredit=bool(data.get("allowNoCredit")),
        ),
    )


def _huggingface(u):
    parts = [p for p in u.path.split("/") if p]
    if not parts or parts[0] in ("datasets", "spaces", "api"):
        raise ValueError("請貼 Hugging Face 的模型頁網址")
    if len(parts) < 2:
        raise ValueError("網址裡找不到 Hugging Face 模型名稱")
    repo = f"{parts[0]}/{parts[1]}"
    data = _get(f"https://huggingface.co/api/models/{quote(repo)}")
    card = data.get("cardData") or {}
    raw_tags = [str(t) for t in data.get("tags") or []]
    base_model = card.get("base_model")
    base_text = " ".join(base_model) if isinstance(base_model, list) else str(base_model or "")
    base_text += " " + " ".join(t for t in raw_tags if t.startswith("base_model:"))
    license_id = card.get("license") or next((t.split(":", 1)[1] for t in raw_tags if t.startswith("license:")), "")
    prompt = card.get("instance_prompt") or ""
    triggers = [s.strip() for s in re.split(r"[,，]", prompt if isinstance(prompt, str) else "") if s.strip()][:8]
    tags = [t for t in raw_tags if not SKIP_TAG.match(t)][:10]
    return dict(
        site="Hugging Face",
        name=parts[1][:80],
        version="",
        author=parts[0][:60],
        source=f"https://huggingface.co/{repo}",
        base=_base(base_text),
        baseRaw=base_text.strip()[:80],
        type=_type(tags),
        triggers=triggers,
        tags=tags,
        note="",
        license=dict(kind="text", text=str(license_id)[:60]),
    )


def lookup(p):
    url = str(p.get("url") or "").strip()
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise ValueError("請輸入完整的網址（https://…）")
    host = u.hostname.lower()
    if host == "civitai.com" or host.endswith(".civitai.com") or host in ("civitai.green", "civitai.red"):
        return _civitai(u, p.get("file"))
    if host == "huggingface.co" or host.endswith(".huggingface.co"):
        return _huggingface(u)
    raise ValueError("目前支援 Civitai 與 Hugging Face 的網址")
