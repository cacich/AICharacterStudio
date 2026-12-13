"""Match reference metadata against ComfyUI's local files and known download sources."""

from functools import lru_cache
from model_config import model_config
import os
from pathlib import Path
import re
import subprocess
from urllib.parse import quote

from lora_names import basename, plain
import yaml


EXTENSIONS = {".safetensors", ".sft", ".ckpt", ".pt", ".pth", ".bin", ".gguf", ".pkl", ".pt2"}
MODEL_DIRS = {"diffusion_models", "unet", "checkpoints", "upscale_models", "text_encoders", "clip", "vae"}


def model_dirs(root):
    comfy = root / "runtime/comfyui"
    for category in MODEL_DIRS | {"loras"}:
        yield category, comfy / "models" / category
    for config in [root / "configs/paths.yaml", comfy / "extra_model_paths.yaml"]:
        if not config.is_file():
            continue
        try:
            entries = yaml.safe_load(config.read_text("utf8"))
        except (OSError, UnicodeError, yaml.YAMLError):
            continue
        for entry in entries.values() if isinstance(entries, dict) else ():
            if not isinstance(entry, dict):
                continue
            base = config.parent / os.path.expanduser(os.path.expandvars(str(entry.get("base_path") or "")))
            for category in MODEL_DIRS | {"loras"}:
                for folder in str(entry.get(category) or "").splitlines():
                    if folder.strip():
                        yield category, base / folder.strip()


def installed_files(root):
    found = {"lora": {}, "model": {}}
    for category, directory in model_dirs(root):
        files = found["lora" if category == "loras" else "model"]
        for path in directory.rglob("*") if directory.is_dir() else ():
            if path.suffix.lower() not in EXTENSIONS or not path.is_file():
                continue
            try:
                if path.stat().st_size:
                    files.setdefault(path.name.casefold(), set()).add(str(path.resolve()))
            except OSError:
                continue
    return found


def catalog_entries(root):
    entries = []
    for filename in ["models.json", "official-loras.json", "krea-loras.json"]:
        entries.extend(model_config(root, filename))
    for profile in model_config(root, "generation-models.json").values():
        entries.extend(profile["files"])
    return entries


def model_downloads(entries):
    return {Path(entry["path"]).stem.casefold(): entry for entry in entries
            if entry["path"].split("/")[0] in MODEL_DIRS and entry["path"].endswith(".safetensors")
            and re.fullmatch(r"[0-9a-fA-F]{64}", entry.get("sha256") or "")}


def catalog_model(downloads, name, source, digest):
    entry = downloads.get(plain(name).removesuffix(".safetensors"))
    if not entry or source or (digest and not entry["sha256"].lower().startswith(digest)):
        return None
    return entry


def sources(root, entries=None):
    if entries is None:
        entries = catalog_entries(root)
    links = {"model": {}, "lora": {}}
    for entry in entries:
        kind = "lora" if entry["path"].startswith("loras/") else "model"
        links[kind][basename(entry["path"]).casefold()] = entry["url"].replace("/resolve/", "/blob/", 1)
    links["model"].update({
        "krea2_turbo_fp8.safetensors": "https://huggingface.co/Comfy-Org/Krea-2/blob/main/diffusion_models/krea2_turbo_fp8.safetensors",
        "realesrgan_x4plus_anime_6b.pth": "https://github.com/xinntao/Real-ESRGAN/releases/tag/v0.2.2.4",
    })
    return links


def k2_archive(root):
    """Index only unique versions in the local Krea 2 tree; URLs are computed here, never supplied by clients."""
    archive = root / "runtime/krea-lora-file-index.git"
    if not archive.is_dir():
        return {}
    command = ["git", "--git-dir=" + str(archive)]
    opts = dict(env={**os.environ, "GIT_NO_LAZY_FETCH": "1"}, stderr=subprocess.DEVNULL, timeout=8)
    try:
        commit = subprocess.check_output(command + ["rev-parse", "HEAD"], **opts).decode().strip()
        if not re.fullmatch("[0-9a-f]{40}", commit):
            return {}
        return _archive_entries(archive, commit)
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return {}


@lru_cache(maxsize=1)
def _archive_entries(archive, commit):
    # A Git tree is immutable. Recheck HEAD on each scan, but expand it once per revision.
    command = ["git", "--git-dir=" + str(archive), "ls-tree", "-rz", "--name-only", commit]
    tree = subprocess.check_output(command, env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
                                   stderr=subprocess.DEVNULL, timeout=8).decode("utf8")
    result = {}
    for path in tree.split("\0"):
        match = re.fullmatch(r"[^/]+/Krea-2/(\d+)_[^/]+/(\d+)/([^/]+\.safetensors)", path, re.I)
        if not match:
            continue
        model, version, name = match.groups()
        key = name.casefold()
        page = f"https://civitai.com/models/{model}?modelVersionId={version}"
        if key in result:
            if result[key] and result[key]["page"] != page:
                result[key] = None
            continue
        url = f"https://huggingface.co/k2loras/krea2-lora-archive/resolve/{commit}/{quote(path)}"
        result[key] = dict(name=name, page=page, url=url)
    return {key: entry for key, entry in result.items() if entry}


def k2_sources(root):
    catalog = k2_archive(root).copy()
    for item in model_config(root, "krea-loras.json"):
        name = basename(item["path"])
        entry = catalog.setdefault(name.casefold(), dict(name=name, page=item["url"].replace("/resolve/", "/blob/", 1),
                                                         url=item["url"]))
        catalog[name.casefold()] = dict(entry, sha256=item["sha256"])
    alias = catalog.get("m87_lora_v1.safetensors")
    if alias and alias["page"].endswith("2761579?modelVersionId=3107943"):
        catalog["m87_lora-v1.safetensors"] = dict(alias, name="m87_lora-v1.safetensors", candidate=True)
    return catalog


def k2_match(catalog, name, embedded_url=None, digest=None):
    key = basename(name).casefold()
    entry = catalog.get(key) or catalog.get(key + ".safetensors")
    if not entry and plain(name) != key:
        # 使用者在檔名前加了分類：用原始檔名比對
        entry = catalog.get(plain(name)) or catalog.get(plain(name) + ".safetensors")
    if entry and digest and not (entry.get("sha256") or "").lower().startswith(digest):
        return None
    if entry and embedded_url:
        version = re.search(r"(?:modelVersionId=|/download/models/)(\d+)", embedded_url)
        if version and not re.search(r"(?:modelVersionId=|/download/models/)" + version[1] + r"(?!\d)", entry["page"]):
            return None
    return entry



def model_hash(item, name):
    settings = item.get("settings") or {}
    digest = (item.get("modelHashes") or {}).get(name)
    if not digest and settings.get("Model") == name:
        digest = settings.get("Model hash")
    return digest.lower() if isinstance(digest, str) and re.fullmatch(r"[0-9a-fA-F]{8,64}", digest) else None


def attach_resources(root, items, aliases=None, checkpoints=()):
    entries = catalog_entries(root)
    installed, links = installed_files(root), sources(root, entries)
    models = model_downloads(entries)
    # 別名：本機檔名和原作者發布的檔名不同時（例如瀏覽器把中文檔名編碼），用 Civitai 查到的原始檔名也算已安裝
    lora_root = root / "shared_models/loras"
    for alias, rel in (aliases or {}).items():
        path = lora_root / rel
        if path.is_file():
            for key in {alias.casefold(), plain(alias)}:
                installed["lora"].setdefault(key, set()).add(str(path.resolve()))
    downloads = k2_sources(root)
    for files in installed.values():
        # Metadata from tag-based generators commonly omits the file extension.
        for key, paths in list(files.items()):
            stem = Path(key).stem
            if Path(stem).suffix not in EXTENSIONS:
                files.setdefault(stem, set()).update(paths)

    def resolve(kind, name, embedded, digest):
        key = basename(name).casefold()
        paths = sorted(installed[kind].get(key, ()) or installed[kind].get(plain(name), ()))
        # 雜湊和參考圖記錄不同、但替這個模型名稱下載的發布檔；paths 仍只放完全相符的檔案
        alternates = []
        if kind == "model":
            for record in checkpoints:
                path = root / "shared_models/checkpoints" / record["file"]
                if digest:
                    matches = digest in record["hashes"] or record["sha256"].startswith(digest)
                elif embedded.get(name):
                    matches = embedded[name] == record["page"] or embedded[name].endswith("/download/models/" + record["page"].split("=")[-1])
                else:
                    matches = name in record["aliases"]
                if not matches and digest and str(path) in paths:
                    paths.remove(str(path))
                if matches and path.is_file() and str(path) not in paths:
                    paths.append(str(path))
                elif not matches and name in record.get("alternateFor", ()) and path.is_file():
                    alternates.append(str(path))
        url = embedded.get(name) or links[kind].get(key)
        if not url and Path(key).suffix not in EXTENSIONS:
            url = links[kind].get(key + ".safetensors")
        action = "download"
        entry = k2_match(downloads, name, embedded.get(name), digest) if kind == "lora" else None
        indexed_model = catalog_model(models, name, embedded.get(name), digest) if kind == "model" else None
        if indexed_model:
            url = indexed_model["url"].replace("/resolve/", "/blob/", 1)
        elif digest and not entry:
            url = embedded.get(name)
        if entry:
            url = url or entry["page"]
            action = "candidate" if entry.get("candidate") else "download"
        if not url:
            query = Path(basename(name)).stem if Path(key).suffix in EXTENSIONS else basename(name)
            # 使用者常在檔名前加中文分類（例如「电影质感m87_lora_v1」），Civitai 搜不到；有英數主體時只搜主體
            query = re.sub(r"^[^\x00-\x7f]+(?=[A-Za-z0-9])", "", query) or query
            url, action = "https://civitai.com/search/models?query=" + quote(query, safe=""), "search"
        return dict(paths=paths, alternates=sorted(set(alternates) - set(paths)), url=url, action=action,
                    installable=bool(entry or indexed_model), hash=digest)

    for item in items:
        versions = item.get("resourceSources", {})
        hashes = {lora["name"]: lora.get("hash") for lora in item.get("loras", [])}
        item["availability"] = {
            kind: {name: resolve(kind, name, versions.get(kind, {}), hashes.get(name) if kind == "lora" else model_hash(item, name))
                   for name in names if isinstance(name, str) and name}
            for kind, names in [("model", item.get("models", [])), ("lora", [l["name"] for l in item.get("loras", [])])]
        }
