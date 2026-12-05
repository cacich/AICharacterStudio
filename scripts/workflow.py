"""Create matching ComfyUI canvas and API graphs from the same connections."""

from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
PROFILE = json.loads((ROOT / "configs/anima-base-v1.json").read_text(encoding="utf8"))
GENERATION_MODELS = json.loads((ROOT / "configs/generation-models.json").read_text(encoding="utf8"))
GENERATION_CAPABILITIES = json.loads((ROOT / "configs/generation-capabilities.json").read_text(encoding="utf8"))["models"]
BASE = PROFILE["base"]
REF = PROFILE["reference"]["file"]
STYLE = "anima-greg-rutkowski-style.safetensors"
BOOST = "anima-highres-aesthetic-boost.safetensors"
NEGATIVE = "worst quality, low quality, blurry, jpeg artifacts, artist name"
# 局部重繪：遮罩外擴與柔邊的像素數
INPAINT_GROW = 6
INPAINT_FEATHER = 12
# Krea 2 負向提示詞的 NAG（ComfyUI-Krea2-NAG）：推離負向的強度預設值，其餘參數照套件預設
NAG_SCALE = 4.0
NAG_SETTINGS = {"tau": 2.5, "alpha": 0.25, "sigma_start": 1000.0, "sigma_end": 0.0}


def _graph():
    """Return the API dict, canvas nodes/links and a node() helper that fills both."""
    api, nodes, links = {}, [], []

    def node(kind, position, widgets, connections=(), outputs=(), widget_values=None):
        index = len(nodes) + 1
        inputs = dict(widgets)
        canvas_inputs = []
        for name, parent, slot, dtype in connections:
            link = len(links) + 1
            links.append([link, parent, slot, index, len(canvas_inputs), dtype])
            nodes[parent - 1]["outputs"][slot]["links"].append(link)
            canvas_inputs.append({"name": name, "type": dtype, "link": link})
            inputs[name] = [str(parent), slot]
        api[str(index)] = {"class_type": kind, "inputs": inputs}
        nodes.append(
            {
                "id": index,
                "type": kind,
                "pos": list(position),
                "size": [320, max(120, 55 + 29 * (len(widgets) + len(connections)))],
                "flags": {},
                "order": index - 1,
                "mode": 0,
                "inputs": canvas_inputs,
                "outputs": [
                    {"name": t, "type": t, "links": [], "slot_index": i}
                    for i, t in enumerate(outputs)
                ],
                "properties": {"Node name for S&R": kind},
                "widgets_values": widget_values
                if widget_values is not None
                else list(widgets.values()),
            }
        )
        return index

    return api, nodes, links, node


def _krea_negative(node, x, model, model_slot, clip, clip_slot, pos, negative, cfg, nag_scale):
    """Krea 2 的負向條件，回傳 (model, model_slot, neg)。

    Turbo 蒸餾成 CFG 1，CFG 1 時 KSampler 不算負向分支，負向文字接上也沒作用：
    改由 NAG 節點在注意力層把畫面推離負向文字，KSampler 的負向接歸零的條件。
    CFG 不是 1 時照一般 CFG 使用負向文字；沒有負向文字、或 NAG 強度為 0 時負向歸零。
    """
    text = (negative or "").strip()
    if text and abs(float(cfg) - 1) > 1e-6:
        neg = node("CLIPTextEncode", (x, 520), {"text": text}, [("clip", clip, clip_slot, "CLIP")], ["CONDITIONING"])
        return model, model_slot, neg
    if text and float(nag_scale) > 0:
        nag_text = node("CLIPTextEncode", (x, 1450), {"text": text},
                        [("clip", clip, clip_slot, "CLIP")], ["CONDITIONING"])
        model = node("Krea2NormalizedAttentionGuidance", (x, -330), {"phi": float(nag_scale), **NAG_SETTINGS},
                     [("model", model, model_slot, "MODEL"), ("nag_negative", nag_text, 0, "CONDITIONING")], ["MODEL"])
        model_slot = 0
    neg = node("ConditioningZeroOut", (x, 520), {}, [("conditioning", pos, 0, "CONDITIONING")], ["CONDITIONING"])
    return model, model_slot, neg


def _canvas(nodes, links):
    return {
        "last_node_id": len(nodes),
        "last_link_id": len(links),
        "nodes": nodes,
        "links": links,
        "groups": [],
        "config": {},
        "extra": {},
        "version": 0.4,
    }


def build(
    *,
    prompt,
    base_model="anima",
    negative=NEGATIVE,
    mode="text",
    image="reference.png",
    outfit_image=None,
    pose_image=None,
    pose_denoise=0.78,
    seed=42,
    width=512,
    height=512,
    steps=30,
    cfg=4.5,
    sampler="er_sde",
    scheduler="simple",
    batch=1,
    denoise=0.65,
    loras=(),
    guidance=4.5,
    reference_strength=1.0,
    refinement=None,
    output="studio/image",
    checkpoint=None,
    clip_skip=1,
    krea2_companions=None,
    checkpoint_family=None,
    nag_scale=NAG_SCALE,
):
    if base_model == "checkpoint":
        if outfit_image or pose_image or refinement:
            raise ValueError("已下載的模型只支援文生圖、圖生圖與局部重繪")
        return _checkpoint_build(
            checkpoint=checkpoint, clip_skip=clip_skip, prompt=prompt, negative=negative, mode=mode, image=image,
            seed=seed, width=width, height=height, steps=steps, cfg=cfg, sampler=sampler, scheduler=scheduler,
            batch=batch, denoise=denoise, loras=loras, output=output, companions=krea2_companions or {},
            krea2=checkpoint_family == "krea2", nag_scale=nag_scale,
        )
    api, nodes, links, node = _graph()

    profile = GENERATION_MODELS[base_model] if base_model != "anima" else None
    if profile and (mode not in GENERATION_CAPABILITIES[base_model]["modes"] or outfit_image or pose_image
                    or (loras and base_model != "krea2-turbo")):
        raise ValueError("此模型不支援指定的生成方式或參考輸入")
    models = {Path(m["path"]).parent.name: Path(m["path"]).name for m in profile["files"]} if profile else {}
    model = node(
        "UNETLoader",
        (0, 0),
        {"unet_name": models.get("diffusion_models", BASE), "weight_dtype": "default"},
        outputs=["MODEL"],
    )
    clip = node(
        "CLIPLoader",
        (0, 300),
        {
            "clip_name": models.get("text_encoders", PROFILE["encoder"]),
            "type": profile["clipType"] if profile else "stable_diffusion",
            "device": "default",
        },
        outputs=["CLIP"],
    )
    vae = node(
        "VAELoader",
        (0, 550),
        {"vae_name": models.get("vae", PROFILE["vae"])},
        outputs=["VAE"],
    )
    clip_slot = 0
    for i, weights in enumerate(loras):
        if base_model == "krea2-turbo":
            name, strength, clip_strength = weights
            model = node(
                "LoraLoader", (370 * (i + 1), 0),
                {"lora_name": name, "strength_model": strength, "strength_clip": clip_strength},
                [("model", model, 0, "MODEL"), ("clip", clip, clip_slot, "CLIP")],
                ["MODEL", "CLIP"],
            )
            clip, clip_slot = model, 1
            continue
        name, strength = weights
        model = node(
            "LoraLoaderModelOnly",
            (370 * i + 370, 0),
            {"lora_name": name, "strength_model": strength},
            [("model", model, 0, "MODEL")],
            ["MODEL"],
        )
    x = 370 * (1 + len(loras))
    def load_image(filename, y):
        return node(
            "LoadImage",
            (0, y),
            {"image": filename},
            outputs=["IMAGE", "MASK"],
            widget_values=[filename, "image"],
        )
    source = load_image(image, 760) if mode != "text" else None
    if mode == "reference" or outfit_image:
        appearance = source
        if outfit_image:
            clothing = load_image(outfit_image, 1030)
            if mode == "reference":
                appearance = node(
                    "ImageStitch", (x, 1000),
                    {"direction": "right", "match_image_size": True,
                     "spacing_width": 0, "spacing_color": "white"},
                    [("image1", source, 0, "IMAGE"), ("image2", clothing, 0, "IMAGE")],
                    ["IMAGE"],
                )
            else:
                appearance = clothing
        model = node(
            PROFILE["reference"]["node"],
            (x, 0),
            {
                "lora_name": REF,
                "ref_guidance": guidance,
                "correction": "apg",
                "strength": reference_strength,
                "ref_end": 1.0,
                "ref_megapixels": 0.5,
            },
            [
                ("model", model, 0, "MODEL"),
                ("vae", vae, 0, "VAE"),
                ("image", appearance, 0, "IMAGE"),
            ],
            ["MODEL"],
        )
    pos = node(
        "CLIPTextEncode",
        (x, 325),
        {"text": prompt},
        [("clip", clip, clip_slot, "CLIP")],
        ["CONDITIONING"],
    )
    if base_model == "krea2-turbo":
        model, _, neg = _krea_negative(node, x, model, 0, clip, clip_slot, pos, negative, cfg, nag_scale)
    else:
        neg = node(
            "CLIPTextEncode", (x, 520), {"text": negative},
            [("clip", clip, clip_slot, "CLIP")], ["CONDITIONING"],
        )
    if pose_image:
        if mode not in ("text", "reference"):
            raise ValueError("Pose composition requires text or reference mode")
        pose = load_image(pose_image, 1310)
        fitted = node(
            "ResizeAndPadImage", (x, 1270),
            {"target_width": width, "target_height": height, "padding_color": "white",
             "interpolation": "lanczos"}, [("image", pose, 0, "IMAGE")], ["IMAGE"],
        )
        latent = node("VAEEncode", (x + 370, 940), {},
                      [("pixels", fitted, 0, "IMAGE"), ("vae", vae, 0, "VAE")], ["LATENT"])
        if batch > 1:
            latent = node("RepeatLatentBatch", (x + 740, 940), {"amount": batch},
                          [("samples", latent, 0, "LATENT")], ["LATENT"])
    elif mode in ("text", "reference"):
        latent = node(
            profile["latent"] if profile else "EmptyLatentImage",
            (x, 730),
            {"width": width, "height": height, "batch_size": batch},
            outputs=["LATENT"],
        )
    elif mode in ("img2img", "inpaint"):
        latent = node(
            "VAEEncode",
            (x, 750),
            {},
            [("pixels", source, 0, "IMAGE"), ("vae", vae, 0, "VAE")],
            ["LATENT"],
        )
        if mode == "inpaint":
            # 遮罩略為外擴，讓重繪範圍蓋過筆刷邊緣；解碼後再用柔邊遮罩把結果貼回原圖
            grown = node("GrowMask", (x, 1130), {"expand": INPAINT_GROW, "tapered_corners": True},
                         [("mask", source, 1, "MASK")], ["MASK"])
            latent = node(
                "SetLatentNoiseMask",
                (x, 940),
                {},
                [("samples", latent, 0, "LATENT"), ("mask", grown, 0, "MASK")],
                ["LATENT"],
            )
    else:
        raise ValueError("Unknown generation mode")
    settings = {
        "seed": seed,
        "steps": steps,
        "cfg": cfg,
        "sampler_name": sampler,
        "scheduler": scheduler,
        "denoise": pose_denoise if pose_image else denoise if mode in ("img2img", "inpaint") else 1.0,
    }
    sampled = node(
        "KSampler",
        (x + 370, 240),
        settings,
        [
            ("model", model, 0, "MODEL"),
            ("positive", pos, 0, "CONDITIONING"),
            ("negative", neg, 0, "CONDITIONING"),
            ("latent_image", latent, 0, "LATENT"),
        ],
        ["LATENT"],
        [seed, "fixed", *list(settings.values())[1:]],
    )
    decoded = node(
        "VAEDecode",
        (x + 740, 240),
        {},
        [("samples", sampled, 0, "LATENT"), ("vae", vae, 0, "VAE")],
        ["IMAGE"],
    )
    if refinement:
        x += 1110
        scaled = node("ImageScale", (x, 220), {
            "upscale_method": "nearest-exact", "width": refinement["width"],
            "height": refinement["height"], "crop": "disabled",
        }, [("image", decoded, 0, "IMAGE")], ["IMAGE"])
        reencoded = node("VAEEncode", (x+370, 220), {},
                         [("pixels", scaled, 0, "IMAGE"), ("vae", vae, 0, "VAE")], ["LATENT"])
        second = {**settings, "seed": refinement["seed"], "steps": refinement["steps"],
                  "sampler_name": "euler", "denoise": refinement["denoise"]}
        sampled = node("KSampler", (x+740, 220), second, [
            ("model", model, 0, "MODEL"), ("positive", pos, 0, "CONDITIONING"),
            ("negative", neg, 0, "CONDITIONING"), ("latent_image", reencoded, 0, "LATENT"),
        ], ["LATENT"], [second["seed"], "fixed", *list(second.values())[1:]])
        x += 370
        decoded = node("VAEDecode", (x+740, 240), {},
                       [("samples", sampled, 0, "LATENT"), ("vae", vae, 0, "VAE")], ["IMAGE"])
    if mode == "inpaint":
        drawn = node("MaskToImage", (x + 740, 520), {}, [("mask", grown, 0, "MASK")], ["IMAGE"])
        blurred = node("ImageBlur", (x + 740, 700), {"blur_radius": INPAINT_FEATHER, "sigma": INPAINT_FEATHER / 2},
                       [("image", drawn, 0, "IMAGE")], ["IMAGE"])
        soft = node("ImageToMask", (x + 740, 880), {"channel": "red"}, [("image", blurred, 0, "IMAGE")], ["MASK"])
        decoded = node(
            "ImageCompositeMasked", (x + 1110, 520),
            {"x": 0, "y": 0, "resize_source": False},
            [("destination", source, 0, "IMAGE"), ("source", decoded, 0, "IMAGE"), ("mask", soft, 0, "MASK")],
            ["IMAGE"],
        )
        x += 370
    node(
        "SaveImage",
        (x + 1110, 240),
        {"filename_prefix": output},
        [("images", decoded, 0, "IMAGE")],
    )
    return api, _canvas(nodes, links)


def _checkpoint_build(*, checkpoint, clip_skip, prompt, negative, mode, image, seed, width, height, steps, cfg,
                      sampler, scheduler, batch, denoise, loras, output, companions, krea2=False, nag_scale=NAG_SCALE):
    """已下載的 checkpoint（SD 1.5、SDXL 等單檔模型）的通用節點圖，使用模型檔自帶的 VAE。

    CheckpointLoaderSimple → CLIPSetLastLayer（CLIP 跳過層數 2 以上才加）→ LoraLoader 串（模型與 CLIP）→
    正負兩個 CLIPTextEncode → 空白 latent（文生圖）或 LoadImage→VAEEncode（圖生圖、局部重繪）→ KSampler → VAEDecode → SaveImage。
    局部重繪和 Anima 的做法相同：來源圖的透明區域就是遮罩，略為外擴後只重繪那一塊，解碼後再用柔邊遮罩貼回原圖。
    """
    if not checkpoint:
        raise ValueError("缺少要使用的模型檔（checkpoint）")
    api, nodes, links, node = _graph()
    loader = node("CheckpointLoaderSimple", (0, 0), {"ckpt_name": str(checkpoint)}, outputs=["MODEL", "CLIP", "VAE"])
    model, model_slot = loader, 0
    clip, clip_slot = loader, 1
    vae, vae_slot = loader, 2
    if "text_encoders" in companions:
        clip = node("CLIPLoader", (0, 300), {"clip_name": companions["text_encoders"],
                    "type": GENERATION_MODELS["krea2-turbo"]["clipType"], "device": "default"}, outputs=["CLIP"])
        clip_slot = 0
    if "vae" in companions:
        vae = node("VAELoader", (0, 550), {"vae_name": companions["vae"]}, outputs=["VAE"])
        vae_slot = 0
    if clip_skip and int(clip_skip) >= 2:
        clip = node("CLIPSetLastLayer", (370, 300), {"stop_at_clip_layer": -int(clip_skip)},
                    [("clip", clip, clip_slot, "CLIP")], ["CLIP"])
        clip_slot = 0
    for i, (name, strength, clip_strength) in enumerate(loras):
        model = node(
            "LoraLoader", (370 * (i + 1), 0),
            {"lora_name": name, "strength_model": strength, "strength_clip": clip_strength},
            [("model", model, model_slot, "MODEL"), ("clip", clip, clip_slot, "CLIP")],
            ["MODEL", "CLIP"],
        )
        clip, clip_slot, model_slot = model, 1, 0
    x = 370 * (1 + len(loras))
    pos = node("CLIPTextEncode", (x, 325), {"text": prompt}, [("clip", clip, clip_slot, "CLIP")], ["CONDITIONING"])
    if krea2:
        # Krea 2 家族的檔案：負向提示詞的處理和內建 Krea 2 Turbo 相同
        model, model_slot, neg = _krea_negative(node, x, model, model_slot, clip, clip_slot, pos, negative, cfg, nag_scale)
    else:
        neg = node("CLIPTextEncode", (x, 520), {"text": negative}, [("clip", clip, clip_slot, "CLIP")], ["CONDITIONING"])
    source = grown = None
    if mode == "text":
        latent = node("EmptyLatentImage", (x, 730), {"width": width, "height": height, "batch_size": batch}, outputs=["LATENT"])
    elif mode in ("img2img", "inpaint"):
        source = node("LoadImage", (0, 760), {"image": image}, outputs=["IMAGE", "MASK"], widget_values=[image, "image"])
        latent = node("VAEEncode", (x, 750), {}, [("pixels", source, 0, "IMAGE"), ("vae", vae, vae_slot, "VAE")], ["LATENT"])
        if mode == "inpaint":
            grown = node("GrowMask", (x, 1130), {"expand": INPAINT_GROW, "tapered_corners": True},
                         [("mask", source, 1, "MASK")], ["MASK"])
            latent = node("SetLatentNoiseMask", (x, 940), {},
                          [("samples", latent, 0, "LATENT"), ("mask", grown, 0, "MASK")], ["LATENT"])
    else:
        raise ValueError("已下載的模型只支援文生圖、圖生圖與局部重繪")
    settings = {
        "seed": seed, "steps": steps, "cfg": cfg, "sampler_name": sampler, "scheduler": scheduler,
        "denoise": denoise if mode in ("img2img", "inpaint") else 1.0,
    }
    sampled = node(
        "KSampler", (x + 370, 240), settings,
        [("model", model, model_slot, "MODEL"), ("positive", pos, 0, "CONDITIONING"),
         ("negative", neg, 0, "CONDITIONING"), ("latent_image", latent, 0, "LATENT")],
        ["LATENT"], [seed, "fixed", *list(settings.values())[1:]],
    )
    decoded = node("VAEDecode", (x + 740, 240), {}, [("samples", sampled, 0, "LATENT"), ("vae", vae, vae_slot, "VAE")], ["IMAGE"])
    if mode == "inpaint":
        drawn = node("MaskToImage", (x + 740, 520), {}, [("mask", grown, 0, "MASK")], ["IMAGE"])
        blurred = node("ImageBlur", (x + 740, 700), {"blur_radius": INPAINT_FEATHER, "sigma": INPAINT_FEATHER / 2},
                       [("image", drawn, 0, "IMAGE")], ["IMAGE"])
        soft = node("ImageToMask", (x + 740, 880), {"channel": "red"}, [("image", blurred, 0, "IMAGE")], ["MASK"])
        decoded = node(
            "ImageCompositeMasked", (x + 1110, 520), {"x": 0, "y": 0, "resize_source": False},
            [("destination", source, 0, "IMAGE"), ("source", decoded, 0, "IMAGE"), ("mask", soft, 0, "MASK")],
            ["IMAGE"],
        )
        x += 370
    node("SaveImage", (x + 1110, 240), {"filename_prefix": output}, [("images", decoded, 0, "IMAGE")])
    return api, _canvas(nodes, links)


if __name__ == "__main__":
    for name, mode, loras in [
        ("text", "text", []),
        ("reference", "reference", []),
        ("aniframe", "text", [("ANIFR_V1.1.safetensors", 0.9)]),
        ("multi-lora", "text", [(STYLE, 0.7), (BOOST, 0.5)]),
        ("img2img", "img2img", []),
        ("inpaint", "inpaint", []),
    ]:
        prompt = "masterpiece, best quality, safe, solo, a friendly blue clockwork robot, yellow scarf, garden"
        if name == "aniframe":
            prompt += ", @anifr"
        if mode == "reference":
            prompt = (
                "masterpiece, best quality, safe, solo, sitting by a window, moonlight"
            )
        api, canvas = build(prompt=prompt, mode=mode, loras=loras)
        for suffix, obj in [("api", api), ("workflow", canvas)]:
            (ROOT / "workflows" / f"{name}.{suffix}.json").write_text(
                json.dumps(obj, indent=2), encoding="utf-8"
            )
