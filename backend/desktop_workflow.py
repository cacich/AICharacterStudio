"""Bind a saved ComfyUI graph to the current recipe, retaining its topology."""

import copy
import json
from pathlib import Path, PureWindowsPath

# 與 ComfyUI 的停用清單共用。這些節點都只輸出一個 MODEL，舊圖可直接接回上游。
_DISABLED_GUIDANCE = frozenset(json.loads(
    (Path(__file__).resolve().parents[1] / "configs/disabled-guidance.json").read_text(encoding="utf8")
)["disabled_nodes"])


def _strip_guidance(api):
    removed = {k: n.get("inputs") or {} for k, n in api.items()
               if isinstance(n, dict) and n.get("class_type") in _DISABLED_GUIDANCE}
    if not removed:
        return False
    for key in removed:
        del api[key]
    inputs = [node["inputs"] for node in api.values() if isinstance(node, dict) and isinstance(node.get("inputs"), dict)]
    for fields in inputs:
        for name, link in fields.items():
            seen = set()
            while isinstance(link, list) and len(link) == 2 and str(link[0]) in removed:
                key = str(link[0])
                source = removed[key].get("model")
                if (key in seen or link[1] != 0 or not isinstance(source, list) or len(source) != 2
                        or str(source[0]) not in api and str(source[0]) not in removed):
                    raise ValueError(f"工作流的引導節點 #{key} 無法接回原模型")
                seen.add(key)
                link = source
                fields[name] = link
    # 只移除原本專供引導節點使用的文字編碼，保留共用的條件。
    used = {str(v[0]) for fields in inputs for v in fields.values() if isinstance(v, list) and len(v) == 2}
    for fields in removed.values():
        for v in fields.values():
            if isinstance(v, list) and len(v) == 2 and str(v[0]) not in used:
                key = str(v[0])
                if api.get(key, {}).get("class_type") == "CLIPTextEncode":
                    del api[key]
    return True


def strip_guidance(doc):
    """清理剛讀入的版本副本，保留原格式與未受影響的連線。回傳是否有變更。"""
    if not isinstance(doc.get("nodes"), list):
        return _strip_guidance(doc)
    if not any(n.get("type") in _DISABLED_GUIDANCE for n in doc["nodes"] if isinstance(n, dict)):
        return False

    from artwork_metadata import canvas_graph
    graph = canvas_graph(doc)
    _strip_guidance(graph)
    nodes = {str(n["id"]): n for n in doc["nodes"] if str(n["id"]) in graph}
    # 畫布同時記錄連線表、輸入端 link 和輸出端 links。保留下游連線編號，重建受影響的輸出。
    sources = {}
    for key, node in nodes.items():
        for port in node.get("inputs") or []:
            if port.get("link") is not None:
                sources[port["link"]] = graph[key]["inputs"].get(port["name"])
    links = []
    for link in doc["links"]:
        if not isinstance(link, list) or len(link) < 5:
            raise ValueError("無法重接此畫布的引導節點，請匯出 API JSON")
        if str(link[3]) not in nodes:
            continue
        if str(link[1]) not in nodes:
            source = sources.get(link[0])
            if not isinstance(source, list) or str(source[0]) not in nodes:
                raise ValueError(f"無法接回畫布連線 #{link[0]} 的原模型")
            link[1:3] = [nodes[str(source[0])]["id"], source[1]]
        links.append(link)
    doc["nodes"] = list(nodes.values())
    doc["links"] = links
    by_output = {}
    for link in links:
        by_output.setdefault((str(link[1]), link[2]), []).append(link[0])
    for key, node in nodes.items():
        for index, port in enumerate(node.get("outputs") or []):
            port["links"] = by_output.get((key, index), [])
    return True


def fresh_sampling_inputs(api, submission):
    """Scope latent-to-sampler cache entries to this job while sharing model loading."""
    samplers = [node["inputs"] for node in api.values()
                if isinstance(node["inputs"].get("latent_image"), list) and "sampler" in node["class_type"].lower()]
    if not samplers:
        return
    next_id = max((int(key) for key in api if key.isdecimal()), default=0) + 1
    token = None
    # The native switch passes the exact same latent through. Its upstream string
    # input changes the ComfyUI cache signature without altering seed or weights.
    run_inputs = dict(string_a=submission, string_b=submission, mode="Equal", case_sensitive=True)
    gates = {}
    for inputs in samplers:
        source = tuple(inputs["latent_image"])
        existing = api.get(str(source[0]), {})
        if existing.get("class_type") == "ComfySwitchNode" and source[1] == 0:
            switch = existing["inputs"].get("switch")
            marker = api.get(str(switch[0]), {}) if isinstance(switch, list) and len(switch) == 2 else {}
            if marker.get("class_type") == "StringCompare" and marker.get("_meta", {}).get("studio_submission"):
                marker["inputs"] = run_inputs.copy()
                continue
        if token is None:
            token = str(next_id)
            api[token] = dict(class_type="StringCompare", inputs=run_inputs,
                              _meta=dict(title="本次生成任務", studio_submission=True))
        if source not in gates:
            next_id += 1
            gate = str(next_id)
            api[gate] = dict(class_type="ComfySwitchNode", inputs=dict(
                switch=[token, 0], on_true=list(source)), _meta=dict(title="重新取樣"))
            gates[source] = gate
        inputs["latent_image"] = [gates[source], 0]


def from_canvas(doc, schema):
    links = {
        l[0]: [str(l[1]), l[2]]
        for l in doc["links"]
        if isinstance(l, list) and len(l) >= 5
    }
    api = {}
    for n in doc["nodes"]:
        kind = n["type"]
        if kind in ("Note", "MarkdownNote"):
            continue
        if kind not in schema:
            raise ValueError("ComfyUI 缺少節點：" + kind)
        if n.get("mode", 0) in (2, 4):
            raise ValueError("含停用或 bypass 節點的畫布請從 ComfyUI 匯出 API JSON")
        values = iter(n.get("widgets_values") or [])
        fields = {}
        decl = schema[kind].get("input", {})
        for name, spec in {
            **decl.get("required", {}),
            **decl.get("optional", {}),
        }.items():
            if not spec:
                continue
            dtype = spec[0]
            opts = spec[1] if len(spec) > 1 and isinstance(spec[1], dict) else {}
            if not (
                isinstance(dtype, list)
                or dtype in ("INT", "FLOAT", "STRING", "BOOLEAN", "COMBO")
            ) or opts.get("forceInput"):
                continue
            v = next(values, None)
            if v is not None:
                fields[name] = v
            if (
                opts.get("control_after_generate")
                or name in ("seed", "noise_seed")
                and kind in ("RandomNoise", "KSampler", "KSamplerAdvanced")
            ):
                next(values, None)
        for port in n.get("inputs") or []:
            if port.get("link") in links:
                fields[port["name"]] = links[port["link"]]
        api[str(n["id"])] = dict(class_type=kind, inputs=fields)
    return api


def source_latent_inputs(api):
    """Find an unambiguous sampling entry and VAE on a saved image's path."""
    nodes = {str(key): n for key, n in api.items() if isinstance(n, dict) and isinstance(n.get("inputs"), dict)}
    pending = [key for key, n in nodes.items() if n.get("class_type") == "SaveImage"]
    visited = set()
    entries, vaes = [], set()
    while pending:
        key = pending.pop()
        if key in visited or key not in nodes:
            continue
        visited.add(key)
        node = nodes[key]
        inputs = node.get("inputs", {})
        for link in inputs.values():
            if isinstance(link, list) and len(link) == 2 and isinstance(link[0], (str, int)):
                pending.append(str(link[0]))
        if node.get("class_type") == "KSampler":
            link = inputs.get("latent_image")
            if isinstance(link, list) and len(link) == 2 and nodes.get(str(link[0]), {}).get("class_type") in (
                "EmptyLatentImage", "EmptySD3LatentImage", "EmptyFlux2LatentImage"
            ):
                entries.append(key)
        if node.get("class_type") in ("VAEDecode", "VAEDecodeTiled"):
            vae = inputs.get("vae")
            if isinstance(vae, list) and len(vae) == 2:
                vaes.add(tuple(vae))
    if len(entries) == 1 and len(vaes) == 1:
        return entries[0], list(vaes.pop())


def bind(doc, recipe, schema, *, character_lora=None, additional_loras=()):
    cleaned = copy.deepcopy(doc)
    changed = strip_guidance(cleaned)
    is_canvas = isinstance(cleaned.get("nodes"), list)
    canvas = doc if is_canvas and not changed else None
    api = from_canvas(cleaned, schema) if is_canvas else cleaned
    krea = recipe.get("base_model") == "krea2-turbo" or recipe.get("checkpoint_family") == "krea2" or any(
        n["class_type"] == "CLIPLoader" and n["inputs"].get("type") == "krea2" for n in api.values()
    )
    if krea and abs(float(recipe.get("cfg", 1)) - 1) <= 1e-6:
        recipe = dict(recipe, negative="")
    entry = None
    if recipe["mode"] == "img2img" and recipe.get("image") and not any(n["class_type"] == "LoadImage" for n in api.values()):
        port = source_latent_inputs(api)
        if port:
            entry, vae = port
            first = max((int(k) for k in api if k.isdecimal()), default=0) + 1
            image_id, encoder_id = str(first), str(first + 1)
            api[image_id] = dict(class_type="LoadImage", inputs=dict(image=recipe["image"]))
            api[encoder_id] = dict(class_type="VAEEncode", inputs=dict(pixels=[image_id, 0], vae=vae))
            api[entry]["inputs"]["latent_image"] = [encoder_id, 0]
            canvas = None
    # Some API exports carry a standalone editor note containing only canvas dimensions.
    linked = {str(value[0]) for node in api.values() for value in node["inputs"].values()
              if isinstance(value, list) and len(value) == 2}
    for key, node in list(api.items()):
        if (node["class_type"] == "MuyeTextEditOutput" and node["class_type"] not in schema
                and key not in linked and all(isinstance(v, str) for v in node["inputs"].values())):
            del api[key]

    def upstream(link, seen):
        if not isinstance(link, list) or len(link) != 2 or str(link[0]) not in api:
            return
        key = str(link[0])
        if key in seen:
            return
        seen.add(key)
        for value in api[key]["inputs"].values():
            upstream(value, seen)

    pos = set()
    neg = set()
    items = list(recipe.get("loras", []))
    slots = sum(n["class_type"] in ("LoraLoader", "LoraLoaderModelOnly") for n in api.values())
    names = [character_lora] if isinstance(character_lora, str) else character_lora or []
    # Prefer ordinary recipe entries for the template's slots. Keep their order
    # and the order of the overflow chain, even for older plans without markers.
    preferred_extras = {PureWindowsPath(name) for name in [*names, *additional_loras]}
    slot_priority = sorted(range(len(items)), key=lambda i: PureWindowsPath(items[i][0]) in preferred_extras)
    slot_indices = set(slot_priority[:slots])
    loras = iter(item for i, item in enumerate(items) if i in slot_indices)
    extras = [item for i, item in enumerate(items) if i not in slot_indices]
    samplers = 0
    for n in api.values():
        for name, seen in (("positive", pos), ("negative", neg)):
            upstream(n["inputs"].get(name), seen)
    loaders = []
    missing = []
    model_fields = {"UNETLoader": "unet_name", "CLIPLoader": "clip_name", "VAELoader": "vae_name",
                    "UpscaleModelLoader": "model_name", "CheckpointLoaderSimple": "ckpt_name"}
    for key, n in api.items():
        kind = n["class_type"]
        f = n["inputs"]
        if kind not in schema:
            missing.append(f"節點 #{key}：未安裝 {kind}。")
            continue
        field = model_fields.get(kind)
        if field and isinstance(f.get(field), str):
            spec = schema[kind].get("input", {}).get("required", {}).get(field, [])
            options = spec[0] if spec else None
            if options == "COMBO" and len(spec) > 1 and isinstance(spec[1], dict):
                options = spec[1].get("options")
            if isinstance(options, list) and f[field] not in options:
                requested = PureWindowsPath(f[field])
                match = next((v for v in options if isinstance(v, str) and PureWindowsPath(v) == requested), None)
                if match is None and recipe.get("base_model") == "krea2-turbo":
                    equivalent = {
                        ("UNETLoader", "krea2_turbo_fp8.safetensors"): "krea2_turbo_fp8_scaled.safetensors",
                        ("CLIPLoader", "qwen3vl_4b_bf16.safetensors"): "qwen3vl_4b_fp8_scaled.safetensors",
                    }.get((kind, requested.name.lower()))
                    if equivalent in options and (kind != "CLIPLoader" or f.get("type") == "krea2"):
                        match = equivalent
                if match is None:
                    missing.append(f"節點 #{key} {kind}：可用清單中找不到 {f[field]}。")
                else:
                    f[field] = match
        if kind in ("SaveImage", "SaveAnimatedWEBP", "SaveAnimatedPNG"):
            f["filename_prefix"] = recipe["output"]
        elif "save" in kind.lower() and "filename_prefix" in f:
            raise ValueError("無法指定此輸出節點的安全檔名：" + kind)
        if "TextEncode" in kind or kind in (
            "PrimitiveStringMultiline",
            "WeiLinPromptUIWithoutLora",
        ):
            text = (
                recipe["negative"]
                if key in neg and key not in pos
                else recipe["prompt"]
                if key in pos
                else None
            )
            if text is not None:
                # Bind the assembled prompt once when an imported graph concatenates multiple text widgets.
                source = f.get("text")
                if kind == "CLIPTextEncode" and isinstance(source, list) and api.get(str(source[0]), {}).get("class_type") == "StringConcatenate":
                    f["text"] = text
                for name in ("text", "text_g", "text_l", "value"):
                    if isinstance(f.get(name), str):
                        f[name] = text
            if kind == "WeiLinPromptUIWithoutLora":
                if "positive" in f:
                    f["positive"] = recipe["prompt"]
                if "negative" in f:
                    f["negative"] = recipe["negative"]
        if kind in ("KSampler", "KSamplerAdvanced"):
            first_stage = key == entry if entry else samplers == 0
            stage = {} if first_stage else recipe.get("refinement", {})
            for name in ("steps", "cfg", "scheduler"):
                if name in f and not isinstance(f[name], list):
                    f[name] = stage.get(name, recipe[name])
            for name in ("seed", "noise_seed"):
                if name in f:
                    f[name] = stage.get("seed", recipe["seed"])
            if "sampler_name" in f:
                f["sampler_name"] = recipe["sampler"]
            if "denoise" in f and (stage or recipe["mode"] in ("inpaint", "img2img") and (not entry or key == entry)):
                f["denoise"] = stage.get("denoise", recipe["denoise"])
            samplers += 1
        if kind == "KSamplerSelect":
            f["sampler_name"] = recipe["sampler"]
        if kind == "RandomNoise":
            f["noise_seed"] = recipe["seed"]
        if kind == "BasicScheduler":
            f.update(steps=recipe["steps"], scheduler=recipe["scheduler"])
        if kind == "CFGGuider":
            f["cfg"] = recipe["cfg"]
        if kind.startswith("Empty") and ("Latent" in kind or "Image" in kind):
            for name in ("width", "height", "batch_size"):
                if name in f:
                    f[name] = recipe["batch" if name == "batch_size" else name]
        if kind == "LoadImage":
            loaders.append(f)
        if kind in ("LoraLoader", "LoraLoaderModelOnly"):
            item = next(loras, None)
            if item:
                f["lora_name"] = item[0]
                f["strength_model"] = item[1]
                if "strength_clip" in f:
                    f["strength_clip"] = item[2] if len(item) > 2 else item[1]
            else:
                f["strength_model"] = 0
                if "strength_clip" in f:
                    f["strength_clip"] = 0
        for name, value in f.items():
            if isinstance(value, str) and (
                name.endswith("_name") or name in ("image", "filename_prefix")
            ):
                path = PureWindowsPath(value)
                if path.drive or path.is_absolute() or ".." in path.parts:
                    raise ValueError("工作流含外部檔案路徑：" + name)
    if missing:
        raise ValueError("此工作流缺少以下資源，請安裝或在工作流中更換對應項目：\n" + "\n".join(missing))
    for extra in extras:
        # Share one model patch between sampling stages that consume the same model.
        consumers = [n["inputs"] for n in api.values() if isinstance(n["inputs"].get("model"), list)
                     and ("latent_image" in n["inputs"] or n["class_type"].endswith("Guider"))]
        clip_strength = extra[2] if len(extra) > 2 else extra[1]
        loader = "LoraLoader" if clip_strength else "LoraLoaderModelOnly"
        encoders = [n["inputs"] for n in api.values() if isinstance(n["inputs"].get("clip"), list)
                    and "TextEncode" in n["class_type"]] if clip_strength else []
        context = f"配方啟用 {len(items)} 個 LoRA，工作流有 {slots} 個載入節點。無法補接 {extra[0]}："
        if loader not in schema:
            raise ValueError(context + f"ComfyUI 未提供 {loader} 節點。")
        if not consumers:
            raise ValueError(context + "找不到可接入模型的採樣器或 Guider。")
        if clip_strength and not encoders:
            raise ValueError(context + f"CLIP 強度為 {clip_strength}，但找不到可接入 CLIP 的文字編碼器。")
        patched = {}
        next_id = max((int(k) for k in api if k.isdecimal()), default=0) + 1

        def patch(model, clip):
            nonlocal next_id
            source = (tuple(model), tuple(clip) if clip else ())
            if source not in patched:
                key = str(next_id)
                next_id += 1
                fields = dict(model=model, lora_name=extra[0], strength_model=extra[1])
                if clip:
                    fields.update(clip=clip, strength_clip=clip_strength)
                api[key] = dict(class_type=loader, inputs=fields)
                patched[source] = key
            return patched[source]

        first_model = consumers[0]["model"]
        first_clip = encoders[0]["clip"] if encoders else None
        for inputs in consumers:
            inputs["model"] = [patch(inputs["model"], first_clip), 0]
        for inputs in encoders:
            inputs["clip"] = [patch(first_model, inputs["clip"]), 1]
        canvas = None
    images = [
        v
        for v in (
            recipe.get("image"),
            recipe.get("outfit_image"),
            recipe.get("pose_image"),
        )
        if v
    ]
    if len(images) > len(loaders):
        raise ValueError("工作流的圖片插槽數量不足")
    for f, img in zip(loaders, images):
        f["image"] = img
    if not any(n["class_type"] == "SaveImage" for n in api.values()):
        raise ValueError("工作流需要 SaveImage 輸出節點")
    return api, canvas
