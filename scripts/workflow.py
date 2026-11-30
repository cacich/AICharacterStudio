"""Create matching ComfyUI canvas and API graphs from the same connections."""

from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
PROFILE = json.loads((ROOT / "configs/anima-base-v1.json").read_text(encoding="utf8"))
GENERATION_MODELS = json.loads((ROOT / "configs/generation-models.json").read_text(encoding="utf8"))
BASE = PROFILE["base"]
REF = PROFILE["reference"]["file"]
STYLE = "anima-greg-rutkowski-style.safetensors"
BOOST = "anima-highres-aesthetic-boost.safetensors"
NEGATIVE = "worst quality, low quality, blurry, jpeg artifacts, artist name"
# 局部重繪：遮罩外擴與柔邊的像素數
INPAINT_GROW = 6
INPAINT_FEATHER = 12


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
):
    api, nodes, links, node = _graph()

    profile = GENERATION_MODELS[base_model] if base_model != "anima" else None
    if profile and (mode != "text" or outfit_image or pose_image or (loras and base_model != "krea2-turbo")):
        raise ValueError("此模型目前支援純文字生成")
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
    if base_model == "krea2-turbo" and not (refinement and negative):
        neg = node(
            "ConditioningZeroOut", (x, 520), {},
            [("conditioning", pos, 0, "CONDITIONING")], ["CONDITIONING"],
        )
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
