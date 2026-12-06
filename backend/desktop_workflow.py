"""Bind a saved ComfyUI graph to the current recipe, retaining its topology."""

import copy
from pathlib import PureWindowsPath

# Krea 2 的負向提示詞：CFG 1 時由 ComfyUI-Krea2-NAG 的節點套用（與 scripts/workflow.py 相同的參數）
NAG_NODES = ("Krea2NormalizedAttentionGuidance", "Krea2EditNormalizedAttentionGuidance")
NAG_SCALE = 4.0
NAG_SETTINGS = {"tau": 2.5, "alpha": 0.25, "sigma_start": 1000.0, "sigma_end": 0.0}


def attach_nag(api, recipe, schema):
    """讓匯入的 Krea 2 工作流也套用負向提示詞，回傳節點圖有沒有改動。

    Krea 2 Turbo 以 CFG 1 採樣，採樣器不算負向分支，工作流裡的負向條件多半接 ConditioningZeroOut，
    配方的負向文字填進去也沒作用。執行時在 CFG 1 的採樣器（或 Guider）前插入 NAG 節點，
    負向文字另外用正向那一路的 CLIP 編碼後接到 nag_negative；同一個模型來源的多個採樣階段共用一個 NAG。
    工作流本來就有 NAG 節點時不再插入，只把配方的負向文字與強度填進它。不改工作流檔案，之後匯入的工作流也一樣套用。
    """
    text = str(recipe.get("negative") or "").strip()
    scale = float(recipe.get("nag_scale", NAG_SCALE))
    krea = recipe.get("base_model") == "krea2-turbo" or any(
        n["class_type"] == "CLIPLoader" and n["inputs"].get("type") == "krea2" for n in api.values())
    if not text or not krea:
        return False
    existing = [n for n in api.values() if n["class_type"] in NAG_NODES]
    if existing:
        for node in existing:
            node["inputs"]["phi"] = scale
            source = node["inputs"].get("nag_negative")
            encoder = api.get(str(source[0])) if isinstance(source, list) else None
            if encoder and isinstance(encoder["inputs"].get("text"), str):
                encoder["inputs"]["text"] = text
        return True
    if scale <= 0:
        return False

    def unity(value):
        return isinstance(value, (int, float)) and not isinstance(value, bool) and abs(value - 1) < 1e-6

    consumers = [n["inputs"] for n in api.values() if isinstance(n["inputs"].get("model"), list)
                 and ("latent_image" in n["inputs"] or n["class_type"].endswith("Guider"))
                 and (n["class_type"] == "BasicGuider" or unity(n["inputs"].get("cfg")))]
    if not consumers:
        return False  # CFG 不是 1：一般 CFG 已經會用負向條件
    if NAG_NODES[0] not in schema:
        raise ValueError("Krea 2 的負向提示詞需要 ComfyUI-Krea2-NAG 節點，請安裝後重新啟動 ComfyUI。")
    clip = None
    for inputs in consumers:
        link = inputs.get("positive") or inputs.get("conditioning")
        seen = []
        while isinstance(link, list) and str(link[0]) in api and str(link[0]) not in seen:
            seen.append(str(link[0]))
            node = api[str(link[0])]
            if "TextEncode" in node["class_type"] and isinstance(node["inputs"].get("clip"), list):
                clip = node["inputs"]["clip"]
                break
            link = next((v for k, v in node["inputs"].items()
                         if k in ("conditioning", "conditioning_1", "positive") and isinstance(v, list)), None)
        if clip:
            break
    if clip is None:
        raise ValueError("Krea 2 工作流找不到正向提示詞的文字編碼器，無法套用負向提示詞。")
    next_id = max((int(k) for k in api if k.isdecimal()), default=0) + 1
    encoder = str(next_id)
    api[encoder] = dict(class_type="CLIPTextEncode", inputs=dict(text=text, clip=clip))
    next_id += 1
    patched = {}
    for inputs in consumers:
        source = tuple(inputs["model"])
        if source not in patched:
            patched[source] = str(next_id)
            api[str(next_id)] = dict(class_type=NAG_NODES[0], inputs=dict(
                model=inputs["model"], nag_negative=[encoder, 0], phi=scale, **NAG_SETTINGS))
            next_id += 1
        inputs["model"] = [patched[source], 0]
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
    canvas = doc if isinstance(doc.get("nodes"), list) else None
    api = from_canvas(doc, schema) if canvas else copy.deepcopy(doc)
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
    # 在補接的 LoRA 之後才插入 NAG，模型串的順序和內建配方相同
    if attach_nag(api, recipe, schema):
        canvas = None
    return api, canvas
