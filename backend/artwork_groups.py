"""Group embedded ComfyUI API graphs by wiring and by reusable generation settings."""
from collections import Counter
from hashlib import sha256
import json
import os
from pathlib import Path
import stat
import sys
import warnings

from PIL import Image
from artwork_metadata import parsed


def digest(value):
    return sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def classify(graph):
    if not isinstance(graph, dict) or not graph or not all(
        isinstance(n, dict) and isinstance(n.get("inputs"), dict) and isinstance(n.get("class_type"), str)
        for n in graph.values()
    ):
        return None

    def linked(value):
        return (isinstance(value, list) and len(value) == 2 and isinstance(value[0], (str, int))
                and str(value[0]) in graph and type(value[1]) is int)

    visited = {}
    visiting = set()
    ordered = []

    def visit(key):
        if key in visited:
            return visited[key]
        if key in visiting:
            raise ValueError("cyclic graph")
        visiting.add(key)
        node = graph[key]
        kind = node["class_type"]
        wires, settings = {}, {}
        for field, value in sorted(node["inputs"].items()):
            if linked(value):
                family, recipe = visit(str(value[0]))
                wires[field] = [family, value[1]]
                settings[field] = [recipe, value[1]]
                continue
            if field in ("seed", "noise_seed", "filename_prefix"):
                continue
            if "TextEncode" in kind and field in ("text", "text_g", "text_l"):
                continue
            if kind == "PrimitiveStringMultiline" and field == "value":
                continue
            if kind == "WeiLinPromptUIWithoutLora" and field in ("positive", "negative", "temp_str", "random_template"):
                continue
            if kind == "Lora Loader (LoraManager)":
                if field == "text" and isinstance(node["inputs"].get("loras"), list):
                    continue
                if field.startswith("__lm_"):
                    continue
                if field == "loras" and isinstance(value, list):
                    value = [{k: item.get(k) for k in ("name", "strength", "clipStrength")}
                             for item in value if isinstance(item, dict) and item.get("active", True)]
            if kind == "TriggerWord Toggle (LoraManager)" and field in ("toggle_trigger_words", "orinalMessage"):
                continue
            settings[field] = value
        visiting.remove(key)
        ordered.append(node)
        visited[key] = digest([kind, wires]), digest([kind, settings])
        return visited[key]

    # Preview images may record multiple output stages. Include all branches producing images.
    roots = [k for k, n in graph.items() if n["class_type"] in ("SaveImage", "PreviewImage")]
    if not roots:
        roots = list(graph)
    for key in roots:
        visit(key)
    family = digest(sorted(v[0] for v in visited.values()))
    recipe = digest(sorted(v[1] for v in visited.values()))
    kinds = Counter(n["class_type"] for n in ordered)
    model, samplers, size = "", [], ""
    for node in ordered:
        fields = node["inputs"]
        kind = node["class_type"]
        if kind in ("UNETLoader", "CheckpointLoaderSimple"):
            model = str(fields.get("unet_name") or fields.get("ckpt_name") or "").replace("\\", "/").split("/")[-1]
            model = model.removesuffix(".safetensors")
        if kind in ("KSampler", "KSamplerAdvanced"):
            samplers.append(f"{fields.get('sampler_name', '?')} {fields.get('steps', '?')}")
        if kind in ("EmptyLatentImage", "EmptySD3LatentImage", "ResolutionMasterSimplify"):
            if isinstance(fields.get("width"), int) and isinstance(fields.get("height"), int):
                size = f"{fields['width']}×{fields['height']}"
        if kind == "ResolutionPreset":
            preset = parsed(fields.get("resolution_json"))
            if isinstance(preset, dict) and "width" in preset and "height" in preset:
                size = f"{preset['width']}×{preset['height']}"
    stages = len(samplers)
    family_label = f"{stages} 段採樣" if stages else "工作流"
    if kinds["ImageUpscaleWithModel"]:
        family_label += " · 模型放大"
    elif kinds["LatentPixelScale"]:
        family_label += " · LatentPixelScale"
        if not (kinds["ResolutionMasterSimplify"] or kinds["ResolutionPreset"]):
            family_label += " · 直接指定尺寸"
    if kinds["ConditioningZeroOut"]:
        family_label += " · 條件歸零"
    return family, family_label, recipe, " · ".join(x for x in (model, " → ".join(samplers), size) if x) or family_label


def scan(root):
    def regular_entry(path):
        try:
            info = path.lstat()
        except OSError:
            return False
        return not (stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)

    families, recipes, exact, unknown = {}, {}, {}, []
    for parent, dirs, files in os.walk(root):
        base = Path(parent)
        dirs[:] = [d for d in dirs if regular_entry(base / d)]
        for name in files:
            path = base / name
            if path.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp") or not regular_entry(path):
                continue
            rel = path.relative_to(root).as_posix()
            try:
                with Image.open(path) as im:
                    prompt = im.info.get("prompt")
                    if not prompt and im.format == "PNG":
                        prompt = im.text.get("prompt")
                    graph = parsed(prompt)
                    result = classify(graph)
            except (OSError, ValueError, TypeError, RecursionError, Image.DecompressionBombError, Image.DecompressionBombWarning):
                result = None
            if not result:
                unknown.append(rel)
                continue
            family, label, key, detail = result
            families[family] = label
            recipes.setdefault(key, dict(family=family, label=detail, files=[]))["files"].append(rel)
            exact.setdefault(digest(graph), []).append(rel)
    return dict(families=families, recipes=recipes, unknown=unknown,
                exact={key: names for key, names in exact.items() if len(names) > 1})


if __name__ == "__main__":
    warnings.simplefilter("error", Image.DecompressionBombWarning)
    print(json.dumps(scan(Path(__file__).resolve().parents[1] / "external_artworks")))
