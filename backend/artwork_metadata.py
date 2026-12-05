"""Read embedded generation records from an image passed on stdin."""

import json
import re
import sys
import warnings

from PIL import Image, ImageOps
from lora_names import file_stem


def parsed(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except (ValueError, RecursionError):
            pass
    return value


def exif_text(value):
    if isinstance(value, bytes):
        if value.startswith(b"UNICODE\0"):
            data = value[8:]
            if data.startswith((b"\xff\xfe", b"\xfe\xff")):
                return data.decode("utf-16", "replace").strip("\0")
            encoding = "utf-16-le" if data[1::2].count(0) > data[::2].count(0) else "utf-16-be"
            return data.decode(encoding, "replace").strip("\0")
        return value.removeprefix(b"ASCII\0\0\0").decode("utf8", "replace").strip("\0")
    return value if isinstance(value, str) else ""


def add(result, key, value):
    if value and value not in result[key]:
        result[key].append(value)


def resource_identity(item):
    kind = str(item.get("type", "")).lower()
    model = str(item.get("modelId") or "")
    version = str(item.get("modelVersionId") or "")
    air = re.fullmatch(r"urn:air:[^:\s]+:(checkpoint|lora|lycoris|locon):civitai:([1-9][0-9]*)@([1-9][0-9]*)",
                       str(item.get("air") or ""), re.I)
    if air and (not kind or kind == air[1].lower() or (kind == "model" and air[1].lower() == "checkpoint")):
        if (not model or model == air[2]) and (not version or version == air[3]):
            return air[1].lower(), air[2], air[3]
    return kind, model, version


def read_resources(result, value, model_alias=None):
    items = parsed(value)
    if not isinstance(items, list):
        return
    resources = [(item, resource_identity(item)) for item in items if isinstance(item, dict)]
    checkpoints = sum(kind in ("model", "checkpoint") for _, (kind, _, _) in resources)
    for item, (kind, model, version) in resources:
        name = item.get("name") or item.get("modelName")
        if kind in ("model", "checkpoint") and checkpoints == 1 and model_alias and item.get("air") and version:
            name = model_alias
        if not name and version:
            name = f"Civitai #{version}"
        if not isinstance(name, str) or not name:
            continue
        if kind in ("lora", "lycoris", "locon"):
            add(result, "loras", {"name": name, "model": item.get("weight")})
            resource_type = "lora"
        elif kind in ("model", "checkpoint"):
            add(result, "models", name)
            resource_type = "model"
            digest = item.get("hash")
            if not digest and isinstance(item.get("hashes"), dict):
                digest = item["hashes"].get("SHA256")
            if isinstance(digest, str) and re.fullmatch(r"[0-9a-fA-F]{8,64}", digest):
                result.setdefault("modelHashes", {})[name] = digest.lower()
        else:
            continue
        if re.fullmatch(r"[1-9][0-9]*", version):
            link = (f"https://civitai.com/models/{model}?modelVersionId={version}"
                    if re.fullmatch(r"[1-9][0-9]*", model) else f"https://civitai.com/api/download/models/{version}")
            result.setdefault("resourceSources", {}).setdefault(resource_type, {})[name] = link


def parameter_fields(settings):
    """A structured value can contain commas and text resembling another setting."""
    delimiter = re.compile(r",\s*(?=[\w /.-]+:\s)")
    decoder = json.JSONDecoder()
    start = 0
    while start < len(settings):
        colon = settings.find(":", start)
        if colon < 0:
            break
        value_start = colon + 1
        while value_start < len(settings) and settings[value_start].isspace():
            value_start += 1
        end = value_start
        if settings[value_start:value_start + 1] in ("{", "["):
            try:
                _, end = decoder.raw_decode(settings, value_start)
            except (ValueError, RecursionError):
                pass
        sep = delimiter.search(settings, end)
        yield settings[start:colon].strip(), settings[value_start:sep.start() if sep else None].strip()
        start = sep.end() if sep else len(settings)


def record_parameters(result, value):
    if not isinstance(value, str) or not value.strip():
        return
    pieces = re.split(r"(?m)^\s*(?=Steps:\s*\d)", value.strip(), maxsplit=1)
    prompts = re.split(r"(?m)^Negative prompt:\s*", pieces[0], maxsplit=1)
    hash_list = ""
    lora_hashes = []
    add(result, "positive", prompts[0].strip())
    if len(prompts) > 1:
        add(result, "negative", prompts[1].strip())
    if len(pieces) > 1:
        settings = pieces[1].strip()
        # A1111 quotes this comma-separated list. Its entries resemble ordinary settings.
        entry = r'[^,\n]+?:\s*[0-9a-f]{8,64}(?=\s*(?:,|$))'
        hashes = re.search(rf'(?:^|,\s*)Lora hashes:\s*(?:"([^"]*)"|({entry}(?:,\s*{entry})*))', settings, re.I)
        if hashes:
            hash_list = hashes[1] or hashes[2] or ""
            result["settings"]["Lora hashes"] = hash_list
            settings = settings[:hashes.start()] + ", " + settings[hashes.end():].lstrip(", ")
        result["settings"].update(parameter_fields(settings))
        add(result, "models", result["settings"].get("Model"))
        for k,v in result["settings"].items():
            if k.lower().replace(" ", "") in ("resources", "civitairesources"):
                read_resources(result, v, result["settings"].get("Model"))
            elif k.casefold() == "hashes":
                values = parsed(v)
                if isinstance(values, dict):
                    lora_hashes.extend((key[5:], digest) for key, digest in values.items()
                                       if key.casefold().startswith("lora:") and isinstance(digest, str))
    for name, weight in re.findall(r"<(?:lora|lyco):([^:<>]+):([+-]?[\d.]+)>", pieces[0], re.I):
        add(result, "loras", {"name": name, "model": weight})
    for entry in hash_list.split(","):
        name, _, digest = entry.strip().rpartition(":")
        lora_hashes.append((name, digest))
    for name, digest in lora_hashes:
        name, digest = name.strip(), digest.strip().lower()
        if not name or not re.fullmatch(r"[0-9a-f]{8,64}", digest):
            continue
        named = [lora for lora in result["loras"] if isinstance(lora.get("name"), str)]
        matches = [lora for lora in named if lora["name"].casefold() == name.casefold()]
        if not matches:
            same_stem = [lora for lora in named if file_stem(lora["name"]) == file_stem(name)]
            if len(same_stem) == 1:
                matches = same_stem
        if not matches:
            matches = [{"name": name}]
            result["loras"].extend(matches)
        for lora in matches:
            lora["hash"] = digest


# Widget order is used only for common canvas nodes when no API prompt was embedded.
CANVAS_WIDGETS = {
    "KSampler": ("seed", "_", "steps", "cfg", "sampler_name", "scheduler", "denoise"),
    "KSamplerAdvanced": ("add_noise", "noise_seed", "_", "steps", "cfg", "sampler_name", "scheduler", "start_at_step", "end_at_step"),
    "CLIPTextEncode": ("text",),
    "LoraLoader": ("lora_name", "strength_model", "strength_clip"),
    "LoraLoaderModelOnly": ("lora_name", "strength_model"),
    "CheckpointLoaderSimple": ("ckpt_name",),
    "UNETLoader": ("unet_name",),
    "VAELoader": ("vae_name",),
    # rgthree Lora Loader Stack：固定四列「名稱、強度」，同一個強度套在模型與 CLIP
    "Lora Loader Stack (rgthree)": tuple(f"{field}_{i:02d}" for i in range(1, 5) for field in ("lora", "strength")),
}


def lora_studio_config(node):
    """LoRA Studio 面板的 LoRA 清單只存在畫布節點（properties 或第二個 widget 的 JSON），API 圖裡沒有。"""
    config = (node.get("properties") or {}).get("lora_studio_config")
    widgets = node.get("widgets_values")
    if not isinstance(config, list) and isinstance(widgets, list) and len(widgets) > 1 and isinstance(widgets[1], str):
        try:
            config = json.loads(widgets[1])
        except ValueError:
            config = None
    return config if isinstance(config, list) else None


def attach_canvas_loras(graph, workflow):
    """把只記在畫布的 LoRA 清單補進同 ID 的 API 節點。"""
    canvas = {str(n.get("id")): n for n in workflow.get("nodes", []) if isinstance(n, dict)}
    for key, node in graph.items():
        if isinstance(node, dict) and node.get("class_type") == "LoRAStudio_Manager" and isinstance(node.get("inputs"), dict):
            config = lora_studio_config(canvas.get(str(key), {}))
            if config is not None:
                node["inputs"].setdefault("lora_studio_config", config)


def canvas_graph(workflow):
    links = {l[0]: [str(l[1]), l[2]] for l in workflow.get("links", []) if isinstance(l, list) and len(l) >= 3}
    graph = {}
    for node in workflow.get("nodes", []):
        if not isinstance(node, dict) or "id" not in node:
            continue
        kind = node.get("type", "")
        widgets = node.get("widgets_values")
        fields = dict(zip(CANVAS_WIDGETS.get(kind, ()), widgets)) if isinstance(widgets, list) else {}
        # rgthree Power Lora Loader：每一列 LoRA 是一個 {on, lora, strength} 物件
        if isinstance(widgets, list) and "Power Lora Loader" in kind:
            fields.update({f"lora_{i}": w for i, w in enumerate(widgets) if isinstance(w, dict) and "lora" in w})
        if kind == "LoRAStudio_Manager":
            if isinstance(widgets, list) and widgets and isinstance(widgets[0], bool):
                fields["enabled"] = widgets[0]
            if (config := lora_studio_config(node)) is not None:
                fields["lora_studio_config"] = config
        for port in node.get("inputs") or []:
            if isinstance(port, dict) and port.get("link") in links:
                fields[port["name"]] = links[port["link"]]
        graph[str(node["id"])] = {"class_type": kind, "inputs": fields}
    return graph


def read_graph(result, graph, k2ed_prompt=None):
    nodes = {str(k): v for k, v in graph.items() if isinstance(v, dict) and isinstance(v.get("inputs"), dict)}
    # The image-level copy has no node ID. Only a single builder can claim it.
    if k2ed_prompt and sum(n.get("class_type") == "K2EditorialBuilder" for n in nodes.values()) != 1:
        k2ed_prompt = None

    def parent(link):
        if isinstance(link, list) and len(link) == 2 and isinstance(link[0], (int, str)) and str(link[0]) in nodes:
            return str(link[0])

    def upstream(start):
        pending, seen = list(start), set()
        while pending:
            key = pending.pop()
            if key in seen or key not in nodes:
                continue
            seen.add(key)
            yield key
            pending.extend(p for v in nodes[key]["inputs"].values() if (p := parent(v)))

    def texts(fields):
        return [v for k,v in fields.items() if k in ("text","text_g","text_l","prompt","string","value") and isinstance(v,str) and v.strip()]

    outputs = [k for k,n in nodes.items() if n.get("class_type") == "SaveImage"]
    active = set(upstream(outputs)) if outputs else set(nodes)
    for key, node in nodes.items():
        if key not in active:
            continue
        fields, kind = node["inputs"], node.get("class_type", "")
        for role in ("positive", "negative"):
            link = fields.get(role)
            if parent(link):
                # Follow conditioning/text inputs only. A CLIP loader can itself have other linked inputs.
                pending, seen = [link], set()
                while pending:
                    edge = pending.pop()
                    src = parent(edge)
                    if src is None or src in seen:
                        continue
                    source_kind = nodes[src].get("class_type", "")
                    args = nodes[src]["inputs"]
                    if source_kind == "K2EditorialBuilder":
                        # Only output 0 carries the rendered prompt. The other outputs are diagnostics.
                        if edge[1] == 0:
                            rendered = args.get("k2ed_提示词")
                            if not isinstance(rendered, str) or not rendered.strip():
                                rendered = k2ed_prompt
                            if isinstance(rendered, str) and rendered.strip():
                                add(result, role, rendered)
                        continue
                    seen.add(src)
                    if source_kind == "ConditioningZeroOut" or "LoraManager" in source_kind:
                        continue
                    for text in texts(args):
                        add(result, role, text)
                    if isinstance(args.get(role), str):
                        add(result, role, args[role])
                    pending.extend(v for k,v in args.items() if k not in ("opt_clip","clip","model","vae","image","control_net") and isinstance(v, list))
        for k in ("ckpt_name","unet_name","model_name"):
            if isinstance(fields.get(k), str):
                add(result, "models", fields[k])
        for k in ("clip_name", "clip_name1", "clip_name2", "vae_name", "upscale_model"):
            if isinstance(fields.get(k), str):
                result["settings"][f"{k} · #{key}"] = fields[k]
        if isinstance(fields.get("lora_name"), str):
            add(result, "loras", {"name": fields["lora_name"], "model": fields.get("strength_model"), "clip": fields.get("strength_clip")})
        # rgthree Power Lora Loader 等：欄位 lora_1、lora_2… 各是 {on, lora, strength, strengthTwo}，關閉的略過
        for value in fields.values():
            if isinstance(value, dict) and isinstance(value.get("lora"), str) and value["lora"].strip().lower() not in ("", "none") and value.get("on", True) is not False:
                clip = value.get("strengthTwo")
                add(result, "loras", {"name": value["lora"], "model": value.get("strength"), "clip": value.get("strength") if clip is None else clip})
        # rgthree Lora Loader Stack：lora_01 + strength_01…，名稱 None 或強度 0 的列節點不載入
        for name_key, value in fields.items():
            index = re.fullmatch(r"lora_(\d+)", name_key)
            if index and isinstance(value, str) and value.strip().lower() not in ("", "none"):
                strength = fields.get(f"strength_{index[1]}")
                if strength != 0:
                    add(result, "loras", {"name": value, "model": strength, "clip": strength})
        # LoRA Studio 面板：[{name, model, clip, enabled}]，節點總開關關閉時整組不載入
        if isinstance(fields.get("lora_studio_config"), list) and fields.get("enabled", True) is not False:
            for item in fields["lora_studio_config"]:
                if isinstance(item, dict) and isinstance(item.get("name"), str) and item["name"].strip() and item.get("enabled", True) is not False:
                    add(result, "loras", {"name": item["name"], "model": item.get("model"), "clip": item.get("clip")})
        if isinstance(fields.get("loras"),list):
            for item in fields["loras"]:
                if isinstance(item,dict) and item.get("name") and item.get("active",True):
                    result["loras"].append({"name":item["name"],"model":item.get("strength"),"clip":item.get("clipStrength")})
        if isinstance(fields.get("toggle_trigger_words"),dict):
            for item in fields["toggle_trigger_words"].get("__value__",[]):
                if isinstance(item,dict) and item.get("active",True) and item.get("text"):
                    add(result,"triggers",item["text"])
        if kind in ("KSampler","KSamplerAdvanced","KSamplerSelect","BasicScheduler","RandomNoise","CFGGuider","FluxGuidance"):
            for k in ("seed","noise_seed","steps","cfg","guidance","sampler_name","scheduler","denoise","start_at_step","end_at_step"):
                if isinstance(fields.get(k), (int,float,str)):
                    result["settings"][f"{k} · #{key}"] = fields[k]
        if kind in ("EmptyLatentImage", "EmptySD3LatentImage", "LatentPixelScale", "ResolutionMasterSimplify"):
            for k, v in fields.items():
                if isinstance(v, (int, float, str)):
                    result["settings"][f"{k} · #{key}"] = v
    for key in active:
        node = nodes[key]
        if "TextEncode" in node.get("class_type", ""):
            for t in texts(node["inputs"]):
                if t not in result["positive"] and t not in result["negative"]:
                    add(result, "otherText", t)


EMBEDDED_IMAGE = re.compile(r"data:image/|(?:iVBORw0KGgo|/9j/[A-Za-z0-9+/]|R0lGOD[lh]|UklGR[A-Za-z0-9+/]{6}V0VCUA|Qk[0-9A-Za-z+/]{2})[A-Za-z0-9+/=]{48,}", re.I)


def omit_embedded_images(value, omitted):
    if isinstance(value, str) and EMBEDDED_IMAGE.search(value):
        omitted.append(True)
        return "[已略過內嵌影像]"
    if isinstance(value, dict):
        return {k: omit_embedded_images(v, omitted) for k, v in value.items()}
    if isinstance(value, list):
        return [omit_embedded_images(v, omitted) for v in value]
    return value


def inspect(im):
    info = dict(im.text if im.format == "PNG" else im.info)
    exif = im.getexif()
    comment = exif_text(exif.get_ifd(34665).get(37510) or exif.get(37510))
    if comment:
        info.setdefault("parameters", comment)
    raw = {k: parsed(v) for k,v in info.items() if isinstance(v,str) and k.lower() in (
        "parameters","prompt","workflow","comment","description","software","generation_data","civitairesources","resources","model","seed","negativeprompt","k2ed_prompt"
    )}
    omitted_keys = set()
    for k, v in raw.items():
        omitted = []
        raw[k] = omit_embedded_images(v, omitted)
        if omitted:
            omitted_keys.add(k)
    result = dict(width=im.width,height=im.height,format=im.format,positive=[],negative=[],otherText=[],models=[],loras=[],triggers=[],settings={})
    graph, workflow = raw.get("prompt"), raw.get("workflow")
    exports = {}
    if isinstance(workflow, dict) and isinstance(workflow.get("nodes"), list):
        exports["workflow"] = workflow
    if isinstance(graph, dict) and any(isinstance(n, dict) and n.get("class_type") and isinstance(n.get("inputs"), dict) for n in graph.values()):
        exports["prompt"] = graph
    # Keep JSON as text through the browser. JavaScript numbers round 64-bit seeds.
    result["exports"] = {k: json.dumps(v, ensure_ascii=False, indent=2) for k, v in exports.items() if k not in omitted_keys}
    result["omittedExports"] = sorted(exports.keys() & omitted_keys)
    k2ed_prompt = raw.get("k2ed_prompt")
    if not isinstance(k2ed_prompt, str) or not k2ed_prompt.strip() or "k2ed_prompt" in omitted_keys:
        k2ed_prompt = None
    if "prompt" in exports:
        if "workflow" in exports:
            # exports 已先序列化，這裡補欄位只影響配方解析
            attach_canvas_loras(graph, workflow)
        read_graph(result, graph, k2ed_prompt)
    elif isinstance(workflow,dict) and isinstance(workflow.get("nodes"),list):
        read_graph(result, canvas_graph(workflow), k2ed_prompt)
    elif isinstance(graph,str):
        add(result,"positive",graph)
    elif k2ed_prompt:
        add(result, "positive", k2ed_prompt)
    for k,v in raw.items():
        if k.lower() in ("resources","civitairesources"):
            read_resources(result,v)
    record_parameters(result,raw.get("parameters"))
    if isinstance(raw.get("Comment"),dict) and isinstance(raw.get("Description"),str) and "NovelAI" in str(raw.get("Software","")):
        add(result,"positive",raw["Description"])
    for k in ("parameters","Comment","generation_data"):
        value = raw.get(k)
        if isinstance(value,dict):
            for field, bucket in (("prompt","positive"),("negativePrompt","negative"),("negative_prompt","negative"),("uc","negative"),("Model","models"),("model","models")):
                if isinstance(value.get(field),str):
                    add(result,bucket,value[field])
            for field in ("seed","steps","cfgScale","scale","sampler","scheduler"):
                if field in value:
                    result["settings"][field]=value[field]
            model = value.get("Model") or value.get("model")
            digest = value.get("modelHash") or value.get("Model hash")
            if isinstance(model, str) and isinstance(digest, str) and re.fullmatch(r"[0-9a-fA-F]{8,64}", digest):
                result.setdefault("modelHashes", {})[model] = digest.lower()
            read_resources(result,value.get("resources"))
            read_resources(result,value.get("civitaiResources"))
    # A1111／Civitai 參數的「Sampler: Euler beta」拆成 ComfyUI 可用的 sampler_name 與 scheduler，帶入生成時直接可用
    label = next((v for k, v in result["settings"].items() if k.lower() == "sampler" and isinstance(v, str)), None)
    if label and not any(k.split(" · #")[0].lower() == "sampler_name" for k in result["settings"]):
        from samplers import split_sampler
        name, scheduler = split_sampler(label, next((v for k, v in result["settings"].items() if k.lower() in ("schedule type", "scheduler") and isinstance(v, str)), ""))
        result["settings"]["sampler_name"] = name
        if scheduler and not any(k.split(" · #")[0].lower() == "scheduler" for k in result["settings"]):
            result["settings"]["scheduler"] = scheduler
    for k,v in result["settings"].items():
        if isinstance(v,int) and abs(v) >= 2**53:
            result["settings"][k] = str(v)
    result["raw"] = json.dumps(raw,ensure_ascii=False,indent=2) if raw else ""
    return result


DISPLAY_BOX = (3840, 2160)


if __name__ == "__main__":
    warnings.simplefilter("error", Image.DecompressionBombWarning)
    with Image.open(sys.stdin.buffer) as im:
        if sys.argv[1] == "thumb":
            im.draft("RGB",(384,384))
            im.thumbnail((384,384))
            ImageOps.exif_transpose(im).convert("RGB").save(sys.stdout.buffer,"JPEG",quality=83)
        elif sys.argv[1] == "display":
            # 角色立繪等大面積顯示用：長寬不超過 4K，存成 JPEG；瀏覽器解大張 PNG 太慢，轉場時會停格
            im = ImageOps.exif_transpose(im)
            im.thumbnail(DISPLAY_BOX, Image.LANCZOS)
            im.convert("RGB").save(sys.stdout.buffer,"JPEG",quality=90)
        else:
            print(json.dumps(inspect(im),ensure_ascii=True))
