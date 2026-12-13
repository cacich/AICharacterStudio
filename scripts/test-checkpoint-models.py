"""Downloaded checkpoints are generation models, and LoRA compatibility follows the model family.

Backend (disposable workspace, synthetic safetensors headers, no ComfyUI):
1. Family detection from file headers (SD 1.x / SDXL checkpoints, SD 1.x / SDXL / Anima LoRAs, unknown and broken
   files) and from Civitai base strings.
2. The `checkpoints` desktop op lists installed files with their family and fills the family into old Civitai records.
3. Enqueue plus the real worker up to the point it would talk to ComfyUI (stubbed the way the regression audit does)
   for text, img2img and inpaint with LoRAs and clip skip: the graph loads the checkpoint, skips CLIP layers, chains
   the LoRAs on model and CLIP, uses the checkpoint's VAE and builds the alpha-mask inpaint path.
4. A LoRA of another architecture is refused with a message naming both families; an unknown-family LoRA is allowed;
   paths outside shared_models/checkpoints and missing files are refused.

Desktop UI (built `desktop/ui/dist`, Edge headless, same harness as test-generation-loras.py):
5. A checkpoint appears in the manual recipe's model list after it is "installed" and the catalogue refreshes;
   selecting it and submitting queues a checkpoint request with its file, family and clip skip.
6. The LoRA picker offers only compatible LoRAs (switching the filter off shows the rest).
7. Carrying in an artwork whose model is the installed checkpoint selects it and keeps compatible LoRAs on.
8. 參考資源 tags a LoRA only when no installed model shares its family, and drops the tag once one is installed.
9. An old saved conversation without checkpoint settings still loads and can switch to the checkpoint.

Set STUDIO_CHECKPOINT_SCREENSHOTS to a folder to keep zh-TW screenshots (1287x880).
"""
import json
import mimetypes
import os
from pathlib import Path
import shutil
import sys
import tempfile
import traceback
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"
ORIGIN = "http://localhost:19497/"
SHOTS = os.environ.get("STUDIO_CHECKPOINT_SCREENSHOTS")
SHA = "ab" * 32
XL_KEY = f"Civitai/{SHA}/fixture-xl.safetensors"
SD15_KEY = "sd15-dropped.safetensors"
ARTWORK = "fixture-xl-artwork.png"


def safetensors(path, shapes, meta=None):
    """A tiny but valid safetensors file: the header names the tensors, the data is a few bytes."""
    header = {key: {"dtype": "F16", "shape": shape, "data_offsets": [0, 2]} for key, shape in shapes.items()}
    if meta:
        header["__metadata__"] = meta
    raw = json.dumps(header).encode()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(len(raw).to_bytes(8, "little") + raw + b"\0\0")


SDXL_CKPT = {"conditioner.embedders.1.model.ln_final.weight": [4], "model.diffusion_model.out.0.weight": [4]}
SD15_CKPT = {"cond_stage_model.transformer.text_model.final_layer_norm.weight": [4], "model.diffusion_model.out.0.weight": [4]}
SDXL_LORA = {"lora_te1_text_model_encoder_layers_0_mlp_fc1.lora_down.weight": [4, 768],
             "lora_unet_input_blocks_4_1_transformer_blocks_0_attn2_to_k.lora_down.weight": [4, 2048]}
SD15_LORA = {"lora_te_text_model_encoder_layers_0_mlp_fc1.lora_down.weight": [4, 768],
             "lora_unet_down_blocks_0_attentions_0_transformer_blocks_0_attn2_to_k.lora_down.weight": [4, 768]}
ANIMA_LORA = {"lora_unet_blocks_0_self_attn_q_proj.lora_down.weight": [4, 2048]}


def workspace(root):
    (root / "backend").mkdir(parents=True)
    for path in (ROOT / "backend").glob("*.py"):
        shutil.copyfile(path, root / "backend" / path.name)
    (root / "configs").mkdir()
    for path in (ROOT / "configs").glob("*.json"):
        shutil.copyfile(path, root / "configs" / path.name)
    # paths.yaml tells the reference index where shared_models/checkpoints and loras are (relative to configs)
    shutil.copyfile(ROOT / "configs/paths.yaml", root / "configs/paths.yaml")
    (root / "scripts").mkdir()
    for name in ("workflow.py", "gpu_lock.py"):
        shutil.copyfile(ROOT / "scripts" / name, root / "scripts" / name)
    (root / "shared_models/loras").mkdir(parents=True)
    (root / "shared_models/checkpoints").mkdir(parents=True)
    (root / "external_artworks").mkdir()
    sys.path.insert(0, str(root / "backend"))
    import studio
    studio.initialize()
    assert studio.WORK.parent == root, studio.WORK
    return studio


def install_xl(studio, root, aliases=()):
    """What the 參考資源 download leaves behind: the file plus a Civitai record (base and name, no family yet)."""
    safetensors(root / "shared_models/checkpoints" / XL_KEY, SDXL_CKPT)
    studio.db.execute("insert or replace into desktop_meta values('civitaiCheckpoint',?,?)", (XL_KEY, json.dumps(dict(
        file=XL_KEY, aliases=list(aliases), sha256=SHA, page="https://civitai.com/models/1?modelVersionId=2", hashes=[SHA],
        base="Illustrious", name="Fixture XL v1"))))
    studio.db.commit()


# ------------------------------------------------------------------------------------------------ backend
def backend_checks(root):
    studio = workspace(root)
    import model_families as mf
    from desktop_api import dispatch

    # 1. family detection from headers and from Civitai base strings
    probe = root / "probe"
    cases = [("checkpoint", SDXL_CKPT, None, "sdxl"), ("checkpoint", SD15_CKPT, None, "sd15"),
             ("lora", SDXL_LORA, None, "sdxl"), ("lora", SD15_LORA, None, "sd15"), ("lora", ANIMA_LORA, None, "anima"),
             ("lora", {"x": [1]}, {"ss_base_model_version": "sd_v1"}, "sd15"), ("lora", {"mystery.weight": [4]}, None, "unknown")]
    for i, (kind, shapes, meta, expected) in enumerate(cases):
        safetensors(probe / f"{i}.safetensors", shapes, meta)
        found = mf.detect(root, mf.read_header(probe / f"{i}.safetensors"), kind)[0]
        assert found == expected, (kind, shapes, found, expected)
    (probe / "broken.safetensors").write_bytes(b"not a header")
    assert mf.detect(root, mf.read_header(probe / "broken.safetensors"), "lora")[0] == "unknown"
    for base, expected in (("SD 1.5", ("sd15", None)), ("SDXL 1.0", ("sdxl", None)), ("Pony", ("sdxl", "pony")),
                           ("Illustrious", ("sdxl", "illustrious")), ("NoobAI", ("sdxl", "noobai")),
                           ("Flux.1 D", ("flux1", None)), ("Anima", ("anima", None)), ("whatever", ("unknown", None))):
        assert mf.family_of_base(root, base) == expected, (base, mf.family_of_base(root, base))
    assert mf.compatible(root, "sdxl", "unknown") and mf.compatible(root, "unknown", "sd15")
    assert not mf.compatible(root, "sdxl", "sd15")
    print("PASS families are read from synthetic safetensors headers and from Civitai base strings; unknown stays unknown")

    # 2. the checkpoints op lists installed files with family, variant and display name, and fills old records
    install_xl(studio, root)
    safetensors(root / "shared_models/checkpoints" / SD15_KEY, SD15_CKPT)
    (root / "shared_models/checkpoints/notes.txt").write_text("not a model")
    listed = {item["id"]: item for item in dispatch(dict(op="checkpoints"), studio)}
    assert set(listed) == {XL_KEY, SD15_KEY}, listed
    assert (listed[XL_KEY]["family"], listed[XL_KEY]["variant"], listed[XL_KEY]["name"]) == ("sdxl", "illustrious", "Fixture XL v1")
    assert listed[XL_KEY]["civitai"] and not listed[SD15_KEY]["civitai"]
    assert (listed[SD15_KEY]["family"], listed[SD15_KEY]["name"]) == ("sd15", "sd15-dropped")
    record = json.loads(studio.db.execute("select data from desktop_meta where kind='civitaiCheckpoint' and id=?", (XL_KEY,)).fetchone()[0])
    assert (record["family"], record["variant"]) == ("sdxl", "illustrious"), record
    print("PASS the checkpoints op lists downloaded and dropped-in files with family, variant and name, and records the family")

    # LoRAs: SDXL, SD 1.5 and one whose family cannot be read
    loras = root / "shared_models/loras"
    safetensors(loras / "Civitai/xl-style.safetensors", SDXL_LORA)
    safetensors(loras / "sd15-style.safetensors", SD15_LORA)
    (loras / "mystery.safetensors").write_bytes(b"mystery lora fixture")
    families = {f["id"]: f["family"] for f in dispatch(dict(op="loras"), studio)}
    assert families == {"Civitai/xl-style.safetensors": "sdxl", "sd15-style.safetensors": "sd15", "mystery.safetensors": "unknown"}, families

    # 3. enqueue + the real worker up to ComfyUI
    from PIL import Image
    char = studio.action("character", dict(name="Fixture", game="Fixture", trigger="fixture"))
    masked = Image.new("RGBA", (96, 64), (120, 120, 120, 255))
    masked.paste((0, 0, 0, 0), (16, 16, 48, 48))
    masked.save(root / "masked.png")
    source = studio.image_record(char, root / "masked.png", "masked.png", "Others", "fixture")
    studio.db.commit()

    import worker
    import requests as real_requests

    class Fake:
        ok = True

        def __init__(self, data):
            self.data = data

        def raise_for_status(self):
            return None

        def json(self):
            return self.data

    class FakeRequests:
        RequestException = real_requests.RequestException

        def post(self, url, files=None, **_):
            return Fake({"name": files["image"][0]} if url.endswith("/upload/image") else {})

        def get(self, url, **_):
            return Fake({})

    worker.db = studio.db
    worker.requests = FakeRequests()
    worker.Job.service = lambda self, action: None
    verified = []
    worker.Job.verify = lambda self, sources: verified.append(sources)
    captured = {}

    def fake_run(self, api, canvas, lineage, seed=None):
        captured["api"] = api
        return ["RAN"]

    worker.Job.run = fake_run

    def run(**request):
        key = studio.action("enqueue", dict(request, task="generate", character=char), use_character_defaults=False)
        studio.db.commit()
        captured.clear()
        assert worker.Job(key).generate() == ["RAN"]
        api = captured["api"]
        return api, {node["class_type"]: node for node in api.values()}, [n for n in api.values() if n["class_type"] == "LoraLoader"]

    xl_loras = [dict(name="Civitai/xl-style.safetensors", strength=0.8, clipStrength=0.6), dict(name="mystery.safetensors", strength=0.5, clipStrength=0.5)]
    api, nodes, chain = run(baseModel="checkpoint", checkpoint=XL_KEY, mode="text", prompt="fixture subject", negative="low quality",
                            width=832, height=1216, steps=28, cfg=6, sampler="euler_ancestral", scheduler="normal", clipSkip=2, loras=xl_loras)
    assert nodes["CheckpointLoaderSimple"]["inputs"]["ckpt_name"] == str(Path(XL_KEY))
    assert nodes["CLIPSetLastLayer"]["inputs"]["stop_at_clip_layer"] == -2
    assert [(n["inputs"]["lora_name"], n["inputs"]["strength_model"], n["inputs"]["strength_clip"]) for n in chain] == [
        (str(Path("Civitai/xl-style.safetensors")), 0.8, 0.6), ("mystery.safetensors", 0.5, 0.5)]
    sampler = nodes["KSampler"]["inputs"]
    assert (sampler["steps"], sampler["cfg"], sampler["sampler_name"], sampler["scheduler"], sampler["denoise"]) == (28, 6, "euler_ancestral", "normal", 1.0)
    assert sampler["model"] == [api_key(api, chain[-1]), 0]
    assert all(n["inputs"]["clip"] == [api_key(api, chain[-1]), 1] for n in api.values() if n["class_type"] == "CLIPTextEncode")
    assert nodes["EmptyLatentImage"]["inputs"] == {"width": 832, "height": 1216, "batch_size": 1}
    assert nodes["VAEDecode"]["inputs"]["vae"] == [api_key(api, nodes["CheckpointLoaderSimple"]), 2]
    assert verified[-1] == [dict(path="checkpoints/" + XL_KEY, sha256=SHA)], verified[-1]  # dropped-in LoRAs have no hash to check

    api, nodes, chain = run(baseModel="checkpoint", checkpoint=XL_KEY, mode="img2img", prompt="fixture", reference=source, denoise=0.55, loras=xl_loras[:1])
    assert nodes["VAEEncode"]["inputs"]["vae"] == [api_key(api, nodes["CheckpointLoaderSimple"]), 2]
    assert nodes["KSampler"]["inputs"]["denoise"] == 0.55 and "CLIPSetLastLayer" not in nodes  # Illustrious: no clip skip by default
    assert "SetLatentNoiseMask" not in nodes and len(chain) == 1

    api, nodes, chain = run(baseModel="checkpoint", checkpoint=SD15_KEY, mode="inpaint", prompt="fixture", reference=source, denoise=0.7)
    assert nodes["CLIPSetLastLayer"]["inputs"]["stop_at_clip_layer"] == -2  # the SD 1.5 default
    sampler = nodes["KSampler"]["inputs"]
    assert (sampler["steps"], sampler["cfg"], sampler["sampler_name"], sampler["scheduler"]) == (25, 7, "dpmpp_2m", "karras")
    for kind in ("GrowMask", "SetLatentNoiseMask", "MaskToImage", "ImageBlur", "ImageToMask", "ImageCompositeMasked"):
        assert kind in nodes, kind
    assert nodes["GrowMask"]["inputs"]["mask"] == [api_key(api, nodes["LoadImage"]), 1]
    print("PASS enqueue and the worker build checkpoint graphs for text, img2img and inpaint with LoRAs, clip skip and the checkpoint's VAE")

    # A renamed Krea 2 diffusion-only download has no CLIP/VAE outputs on the checkpoint loader.
    key = "Civitai/k2/renamed.safetensors"
    weights = root / "shared_models/checkpoints" / key
    signature = {"txtfusion.projector.weight": [4]}
    safetensors(weights, signature)
    stat = weights.stat()
    studio.db.execute("insert into model_family values(?,?,?,?,?)",
                      ("checkpoints/" + key, stat.st_size, stat.st_mtime_ns, "unknown", 0))
    studio.db.commit()
    req = dict(baseModel="checkpoint", checkpoint=key, mode="text", prompt="fixture",
               loras=[dict(name="mystery.safetensors")], clipSkip=2)
    try:
        run(**req)
    except ValueError as exc:
        assert "Krea 2" in str(exc) and "text_encoders/" in str(exc), exc
        studio.db.rollback()
    else:
        raise AssertionError("missing Krea 2 encoder accepted")
    helpers = [item for item in worker.GENERATION_MODELS["krea2-turbo"]["files"]
               if item["path"].startswith(("text_encoders/", "vae/"))]
    for item in helpers:
        safetensors(root / "shared_models" / item["path"], {"fixture": [4]})
    api, nodes, chain = run(**req)
    assert nodes["CheckpointLoaderSimple"]["inputs"]["ckpt_name"] == str(Path(key))
    assert nodes["CLIPLoader"]["inputs"]["type"] == "krea2"
    assert nodes["CLIPSetLastLayer"]["inputs"]["clip"] == [api_key(api, nodes["CLIPLoader"]), 0]
    assert chain[0]["inputs"]["clip"] == [api_key(api, nodes["CLIPSetLastLayer"]), 0]
    assert nodes["VAEDecode"]["inputs"]["vae"] == [api_key(api, nodes["VAELoader"]), 0]
    assert all(item in verified[-1] for item in helpers)
    # Even old recipes with a strength must keep the model chain intact.
    api, nodes, chain = run(**dict(req, negative="bad hands", cfg=1, negativeStrength=6))
    assert "Krea2NormalizedAttentionGuidance" not in nodes
    assert nodes["KSampler"]["inputs"]["model"] == [api_key(api, chain[-1]), 0]
    assert all(n["inputs"].get("text") != "bad hands" for n in api.values())
    assert api[nodes["KSampler"]["inputs"]["negative"][0]]["class_type"] == "ConditioningZeroOut"
    api, nodes, _ = run(**dict(req, negative="bad hands", cfg=3))
    assert "Krea2NormalizedAttentionGuidance" not in nodes
    assert api[nodes["KSampler"]["inputs"]["negative"][0]]["inputs"]["text"] == "bad hands"
    api, nodes, _ = run(**dict(req, cfg=1))
    assert "Krea2NormalizedAttentionGuidance" not in nodes
    import workflow
    stage = dict(seed=1, width=1024, height=1024, steps=8, denoise=0.4)
    for refinement in (None, stage):
        api, _ = workflow.build(prompt="p", base_model="krea2-turbo", negative="bad hands", cfg=1, steps=8, sampler="euler",
                                width=1024, height=1024, refinement=refinement)
        samplers = [n["inputs"] for n in api.values() if n["class_type"] == "KSampler"]
        assert len(samplers) == (2 if refinement else 1)
        assert all(n["inputs"].get("text") != "bad hands" for n in api.values())
        assert all(api[s["model"][0]]["class_type"] == "UNETLoader" for s in samplers)
        assert all(api[s["negative"][0]]["class_type"] == "ConditioningZeroOut" for s in samplers)
    print("PASS Krea 2 uses only the positive at CFG 1 in both stages and supports plain CFG otherwise")
    for embedded in ({"text_encoders.qwen3vl_4b.transformer.fixture": [4]}, {"vae.decoder.fixture": [4]},
                     {"text_encoders.qwen3vl_4b.transformer.fixture": [4], "vae.decoder.fixture": [4]}):
        safetensors(weights, {**signature, **embedded})
        api, nodes, _ = run(**dict(req, mode="img2img", reference=source))
        assert ("CLIPLoader" in nodes) == (not any(k.startswith("text_encoders.") for k in embedded))
        assert ("VAELoader" in nodes) == (not any(k.startswith("vae.") for k in embedded))
        assert nodes["VAEEncode"]["inputs"]["vae"] == nodes["VAEDecode"]["inputs"]["vae"]
    print("PASS Krea 2 downloads resolve missing components, reject a missing companion and preserve embedded ones")

    # 4. refusals: another architecture's LoRA, a path outside the folder, a missing file; unknown family allowed
    def refused(**request):
        try:
            studio.action("enqueue", dict(request, task="generate", character=char, prompt="fixture"), use_character_defaults=False)
        except ValueError as exc:
            studio.db.rollback()
            return str(exc)
        raise AssertionError(("accepted", request))

    message = refused(baseModel="checkpoint", checkpoint=XL_KEY, loras=[dict(name="sd15-style.safetensors")])
    assert "SD 1.5" in message and "SDXL" in message and "sd15-style" in message, message
    message = refused(baseModel="checkpoint", checkpoint=SD15_KEY, loras=[dict(name="Civitai/xl-style.safetensors")])
    assert "SD 1.5" in message and "SDXL" in message, message
    assert "找不到" in refused(baseModel="checkpoint", checkpoint=SD15_KEY, loras=[dict(name="not-there.safetensors")])
    assert "位置無效" in refused(baseModel="checkpoint", checkpoint="../loras/sd15-style.safetensors")
    assert "位置無效" in refused(baseModel="checkpoint", checkpoint="C:/Windows/x.safetensors")
    assert "找不到模型檔" in refused(baseModel="checkpoint", checkpoint="gone.safetensors")
    assert "請選擇" in refused(baseModel="checkpoint")
    assert "超出範圍" in refused(baseModel="checkpoint", checkpoint=SD15_KEY, width=2048)  # SD 1.5 stops at 1536
    studio.action("enqueue", dict(baseModel="checkpoint", checkpoint=SD15_KEY, task="generate", character=char, prompt="fixture",
                                  loras=[dict(name="mystery.safetensors")]), use_character_defaults=False)
    studio.db.rollback()
    print("PASS another family's LoRA is refused naming both families; unknown-family LoRAs pass; bad or missing files are refused")

    # 5. the assistant gets the checkpoint's family, its prompt style and the cross-family rule
    from desktop_assistant import CAPABILITY_RULES, generation_facts
    facts = generation_facts({"baseModel": "checkpoint", "checkpoint": XL_KEY}, studio)
    assert facts["model"] == "Fixture XL v1 (Illustrious)" and facts["family"]["family"] == "SDXL", facts
    assert facts["promptStyle"]["source"] == "https://arxiv.org/html/2409.19946v1" and facts["lora"], facts["promptStyle"]
    assert set(facts["modes"]) == {"text", "img2img", "inpaint"} and facts["ranges"]["width"] == [128, 2048]
    assert "Checkpoint" not in facts["otherModels"] and "Anima Base v1.0" in facts["otherModels"]
    facts = generation_facts({"baseModel": "checkpoint", "checkpoint": SD15_KEY}, studio)
    assert facts["promptStyle"]["negativeDefault"] == "worst quality, low quality" and facts["ranges"]["width"] == [128, 1536]
    assert generation_facts({"baseModel": "anima"}, studio)["promptStyle"]["source"] == "https://huggingface.co/circlestone-labs/Anima"
    assert "never use the quality, score, aesthetic or year tags of another family" in CAPABILITY_RULES
    print("PASS the assistant is given the checkpoint's family, its prompt style and limits; built-in models are unchanged")
    studio.db.close()
    for module in ("studio", "worker", "desktop_api", "desktop_assistant", "model_families", "generation_check", "model_config", "workflow"):
        sys.modules.pop(module, None)
    sys.path.pop(0)


def api_key(api, node):
    return next(key for key, value in api.items() if value is node)


# ------------------------------------------------------------------------------------------------ desktop UI
def reference_artwork(path):
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo
    graph = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "fixture-xl.safetensors"}},
        "8": {"class_type": "LoraLoader", "inputs": {"lora_name": "xl-style.safetensors", "strength_model": 0.7, "strength_clip": 0.7, "model": ["1", 0], "clip": ["1", 1]}},
        "9": {"class_type": "LoraLoader", "inputs": {"lora_name": "sd15-style.safetensors", "strength_model": 1, "strength_clip": 1, "model": ["8", 0], "clip": ["8", 1]}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": "1girl, solo, fixture subject", "clip": ["9", 1]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"text": "worst quality", "clip": ["9", 1]}},
        "4": {"class_type": "EmptyLatentImage", "inputs": {"width": 832, "height": 1216, "batch_size": 1}},
        "5": {"class_type": "KSampler", "inputs": {"seed": 11, "steps": 24, "cfg": 5.5, "sampler_name": "euler_ancestral",
              "scheduler": "normal", "denoise": 1, "model": ["9", 0], "positive": ["2", 0], "negative": ["3", 0], "latent_image": ["4", 0]}},
        "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
        "7": {"class_type": "SaveImage", "inputs": {"images": ["6", 0], "filename_prefix": "fixture"}},
    }
    info = PngInfo()
    info.add_text("prompt", json.dumps(graph))
    image = Image.new("RGB", (208, 304), (60, 90, 140))
    image.paste((220, 170, 90), (52, 76, 156, 228))
    image.save(path, pnginfo=info)


OLD_SETTINGS = dict(mode="text", stage2=False, steps=30, cfg=4.5, sampler="er_sde", scheduler="simple", width=832, height=1216,
                    denoise=0.65, guidance=4.5, referenceStrength=1, loras=[])
OLD_SESSION = dict(
    id="old-session", title="old conversation", kind="text", assistant="codex", createdAt=1, updatedAt=2,
    recipe=dict(model="anima", settings=dict(anima=OLD_SETTINGS, moss=dict(OLD_SETTINGS, steps=25, cfg=3), krea=dict(OLD_SETTINGS, steps=8, cfg=1)),
                characterId=None, workflow="", positive="old saved prompt", negative="", seed=-1, batch=1,
                images=dict(style=None, pose=None, character=None, outfit=None, source=None),
                builder={key: "" for key in ("quality", "identity", "appearance", "outfit", "expression", "action", "environment",
                                             "camera", "shot", "lighting", "style", "negative")}, variants=[]),
    items=[], versions=[], current=None, rounds=[], thinking=False)


def ui_checks(root, desktop):
    from playwright.sync_api import expect, sync_playwright
    studio = workspace(root)
    from desktop_api import dispatch
    dispatch(dict(op="meta", kind="assistants", id="all", patch={"items": [
        dict(id="codex", name="Codex", via="cli", target="codex", connected=True)]}), studio)
    dispatch(dict(op="meta", kind="sessions", id=OLD_SESSION["id"], patch={"session": OLD_SESSION}), studio)
    loras = root / "shared_models/loras"
    safetensors(loras / "xl-style.safetensors", SDXL_LORA)
    safetensors(loras / "sd15-style.safetensors", SD15_LORA)
    (loras / "mystery.safetensors").write_bytes(b"mystery lora fixture")
    for name, base in (("xl-style.safetensors", "Illustrious"), ("sd15-style.safetensors", "SD 1.5")):
        studio.db.execute("insert or replace into desktop_meta values('lora',?,?)", (name, json.dumps(dict(
            name=Path(name).stem, base=base, organized=True, sourceVersion="v1", type="style"))))
    reference_artwork(root / "external_artworks" / ARTWORK)
    studio.db.commit()
    queued, errors = [], []

    def handle(route):
        url = urlsplit(route.request.url)
        path = url.path
        try:
            if path.startswith("/api/artworks/"):
                file = root / "external_artworks" / parse_qs(url.query).get("name", [""])[0]
                if not file.is_file() or file.parent != root / "external_artworks":
                    return route.fulfill(status=404)
                if path.endswith("/metadata"):
                    from PIL import Image
                    from artwork_metadata import inspect
                    with Image.open(file) as im:
                        return route.fulfill(json=inspect(im))
                return route.fulfill(path=file, content_type="image/png")
            if path == "/api/records":
                params = parse_qs(url.query)
                records = [studio.get(r[0]) for r in studio.db.execute("select id from records order by created desc")]
                if params.get("sync") == ["1"]:
                    cursor = studio.db.execute("select coalesce(max(seq),0) from record_changes").fetchone()[0]
                    since, deleted = params.get("since", [None])[0], []
                    if since:
                        changed = {r[0] for r in studio.db.execute("select id from record_changes where seq>?", (int(since),))}
                        records = [r for r in records if r["id"] in changed]
                        deleted = sorted(changed.difference(r["id"] for r in records))
                    return route.fulfill(json=dict(cursor=str(cursor), reset=since is None, records=records, deleted=deleted))
                if params.get("scope") == ["activeJobs"]:
                    records = [r for r in records if r["kind"] == "job" and r["status"] in ("queued", "running")]
                if params.get("kind"):
                    records = [r for r in records if r["kind"] in params["kind"]]
                return route.fulfill(json=records)
            if path == "/api/desktop":
                data = route.request.post_data_json
                if data["op"] == "queueRound":
                    queued.append(data)
                result = dispatch(data, studio)
                studio.db.commit()
                return route.fulfill(json={"result": result})
            if path.startswith("/files/"):
                return route.fulfill(status=204)
            if not path.startswith("/desktop/"):
                return route.fulfill(status=404)
            file = desktop / (path.removeprefix("/desktop/") or "index.html")
            if file.is_file():
                return route.fulfill(path=file, content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
            return route.fulfill(status=404)
        except Exception as exc:
            studio.db.rollback()
            errors.append((path, str(exc), traceback.format_exc()))
            return route.fulfill(status=400, body=str(exc))

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=EDGE, headless=True)
        ctx = browser.new_context(viewport={"width": 1287, "height": 880}, reduced_motion="reduce", locale="zh-TW")
        ctx.set_default_timeout(9000)
        ctx.route("**/*", handle)
        ctx.route_web_socket("**/events", lambda ws: None)
        script_errors = []

        def page_at(path):
            page = ctx.new_page()
            page.on("pageerror", lambda err: script_errors.append(str(err)))
            page.goto(ORIGIN + path)
            return page

        def shot(page, name):
            if SHOTS:
                Path(SHOTS).mkdir(parents=True, exist_ok=True)
                page.wait_for_timeout(400)
                page.screenshot(path=str(Path(SHOTS) / f"{name}.png"))

        way = lambda page, name: page.locator(".rseg").get_by_role("button", name=name).click()
        ckpts = lambda page: page.locator(".gman__checkpoints [role=radio]")

        def tag_of(page, name):
            return page.locator(".ref-resource").filter(has=page.locator(".ref-resource__name", has_text=name)).locator(".ref-resource__base")

        # ---- 8a. 參考資源 before any SDXL model: the SD 1.5 and SDXL LoRAs are tagged, the unknown one is not ----
        refs = page_at("desktop/#/references")
        refs.locator(".rtile").first.click()
        expect(tag_of(refs, "sd15-style")).to_have_text("SD 1.5 的 LoRA・沒有相容的模型")
        expect(tag_of(refs, "xl-style")).to_have_text("SDXL 的 LoRA・沒有相容的模型")
        refs.close()

        # ---- 5. the checkpoint appears after it is installed and the catalogue refreshes ----
        gen = page_at("desktop/#/generate")
        way(gen, "手動配方")
        expect(gen.locator(".gman__models").first).to_be_visible()
        expect(ckpts(gen)).to_have_count(0)
        install_xl(studio, root, aliases=["fixture-xl.safetensors"])
        gen.evaluate("window.dispatchEvent(new Event('studio-refresh'))")  # what the download watcher does when a download finishes
        expect(ckpts(gen)).to_have_count(1)
        expect(ckpts(gen).first).to_contain_text("Fixture XL v1")
        expect(ckpts(gen).first).to_contain_text("Illustrious")
        ckpts(gen).first.click()
        expect(ckpts(gen).first).to_have_attribute("aria-checked", "true")
        expect(gen.locator(".gman__modes [role=radio]")).to_have_count(3)  # text, img2img, inpaint
        expect(gen.locator(".gman__submit b")).to_contain_text("Fixture XL v1")
        expect(gen.get_by_text("CLIP 跳過層數")).to_be_visible()
        gen.locator(".gman__positive").fill("1girl, solo, fixture subject")
        shot(gen, "1-manual-checkpoint")

        # ---- 6. the LoRA picker offers only LoRAs of a compatible family ----
        gen.get_by_role("button", name="加入 LoRA").click()
        picker = gen.locator(".glora")
        expect(picker.get_by_role("button", name="只看相容於 SDXL 的")).to_have_attribute("aria-pressed", "true")
        names = picker.locator(".glora__list li strong")
        expect(names).to_have_count(2)
        assert sorted(names.all_inner_texts()) == ["mystery", "xl-style"], names.all_inner_texts()
        shot(gen, "2-lora-picker-family")
        picker.get_by_role("button", name="只看相容於 SDXL 的").click()
        expect(names).to_have_count(3)
        picker.get_by_role("button", name="只看相容於 SDXL 的").click()
        picker.locator(".glora__list li").filter(has_text="xl-style").get_by_role("button").click()
        picker.get_by_role("button", name="關閉").first.click()
        expect(gen.locator(".gman__loras > li:not(.gman__lorahead)")).to_have_count(1)
        expect(gen.locator("#gman-issues")).to_have_count(0)
        print("PASS the LoRA picker lists only LoRAs whose family fits the selected checkpoint")

        before = len(queued)
        gen.locator(".gman__submit .btn--solid").click()
        expect(gen.locator(".gman__submit .btn--solid")).to_be_enabled(timeout=8000)
        gen.wait_for_timeout(500)
        assert len(queued) == before + 1, queued
        item = queued[-1]["items"][0]
        assert (item["baseModel"], item["checkpoint"], item["family"], item["variant"], item["clipSkip"]) == ("checkpoint", XL_KEY, "sdxl", "illustrious", 1), item
        assert (item["steps"], item["cfg"], item["sampler"], item["scheduler"], item["width"], item["height"]) == (28, 6, "euler_ancestral", "normal", 832, 1216), item
        assert [l["name"] for l in item["loras"] if l.get("enabled") is not False] == ["xl-style.safetensors"], item["loras"]
        job = studio.db.execute("select data from records where kind='job' order by created desc").fetchone()[0]
        assert json.loads(job)["checkpoint"] == XL_KEY
        print("PASS an installed checkpoint appears in the model list and the manual recipe queues it with its family defaults")

        # turning on an SD 1.5 LoRA is reported before queueing, naming both families, with the one-click fix
        gen.get_by_role("button", name="加入 LoRA").click()
        picker.get_by_role("button", name="只看相容於 SDXL 的").click()
        picker.locator(".glora__list li").filter(has_text="sd15-style").get_by_role("button").click()
        picker.get_by_role("button", name="關閉").first.click()
        issues = gen.locator("#gman-issues")
        expect(issues).to_contain_text("SD 1.5")
        expect(issues).to_contain_text("Fixture XL v1")
        issues.get_by_role("button", name="停用不能用的 LoRA").click()
        expect(issues).to_have_count(0)
        gen.close()

        # ---- 7. carrying in an artwork whose model is the installed checkpoint selects it ----
        refs = page_at("desktop/#/references")
        refs.locator(".rtile").first.click()
        # 8b. now an SDXL model is installed: the SDXL LoRA loses its tag, the SD 1.5 LoRA keeps it
        expect(tag_of(refs, "xl-style")).to_have_count(0)
        expect(tag_of(refs, "sd15-style")).to_have_text("SD 1.5 的 LoRA・沒有相容的模型")
        expect(tag_of(refs, "mystery")).to_have_count(0)
        tag_of(refs, "sd15-style").scroll_into_view_if_needed()
        shot(refs, "4-references-family-tag")
        refs.get_by_role("button", name="帶入圖片生成").click()
        refs.wait_for_url("**/#/generate")
        banner = refs.locator(".gen__carried")
        expect(banner).to_contain_text("改用已下載的模型 Fixture XL v1")
        expect(banner).to_contain_text("已停用 1 個這個模型不能用的 LoRA")
        way(refs, "手動配方")
        expect(ckpts(refs).first).to_have_attribute("aria-checked", "true")
        rows = refs.locator(".gman__loras > li:not(.gman__lorahead)")
        expect(rows).to_have_count(2)
        expect(rows.filter(has_text="xl-style").locator("input[type=checkbox]")).to_be_checked()
        expect(rows.filter(has_text="sd15-style").locator("input[type=checkbox]")).not_to_be_checked()
        expect(rows.filter(has_text="sd15-style").locator("input[type=checkbox]")).to_be_disabled()
        shot(refs, "3-carried-checkpoint")
        refs.close()
        print("PASS carrying in an artwork made with the installed checkpoint selects it and keeps only compatible LoRAs on")

        # 8c. installing an SD 1.5 model removes the last tag
        safetensors(root / "shared_models/checkpoints" / SD15_KEY, SD15_CKPT)
        refs = page_at("desktop/#/references")
        refs.locator(".rtile").first.click()
        expect(refs.locator(".ref-resource__base")).to_have_count(0)
        refs.close()
        print("PASS 參考資源 tags a LoRA only while no installed model (built-in or checkpoint) shares its family")

        # ---- 9. an old saved conversation without checkpoint settings still loads and can switch models ----
        ctx.add_init_script("sessionStorage.setItem('studio-generation-session','old-session')")
        old = page_at("desktop/#/generate")
        way(old, "手動配方")
        expect(old.locator(".gman__positive")).to_have_value("old saved prompt")
        expect(old.locator(".gman__models").first.get_by_role("radio", name="Anima Base v1.0")).to_have_attribute("aria-checked", "true")
        ckpts(old).filter(has_text="sd15-dropped").click()
        expect(old.locator(".gman__submit b")).to_contain_text("sd15-dropped")
        expect(old.locator(".gman__models").first.get_by_role("radio", name="Anima Base v1.0")).to_have_attribute("aria-checked", "false")
        old.locator(".gman__models").first.get_by_role("radio", name="Anima Base v1.0").click()
        expect(old.locator(".gman__submit b")).to_contain_text("Anima")
        print("PASS an old saved conversation without checkpoint settings loads and switches between built-in and downloaded models")

        old.locator(".gman__models").first.get_by_role("radio", name="Krea 2 Turbo").click()
        expect(old.locator(".gman__negoff")).to_contain_text("CFG")
        expect(old.locator(".gman__neg")).to_have_count(0)
        old.locator(".gman__stage2").click()
        expect(old.locator(".gman__neg")).to_have_count(0)
        cfg = old.get_by_role("spinbutton", name="CFG", exact=True)
        cfg.fill("3")
        cfg.blur()
        expect(old.locator(".gman__neg")).to_be_visible()
        cfg.fill("1")
        cfg.blur()
        expect(old.locator(".gman__neg")).to_have_count(0)
        expect(old.get_by_text("負向強度")).to_have_count(0)
        print("PASS Krea 2 negative UI follows CFG across both stages")

        assert not script_errors, script_errors
        assert not errors, errors
        browser.close()
    studio.db.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        try:
            backend_checks(Path(tmp) / "backend-root")
        finally:
            module = sys.modules.get("studio")
            if module is not None and getattr(module, "db", None) is not None:
                module.db.close()
    with tempfile.TemporaryDirectory() as tmp:
        try:
            ui_checks(Path(tmp), ROOT / "desktop/ui/dist")
        finally:
            module = sys.modules.get("studio")
            if module is not None and getattr(module, "db", None) is not None:
                module.db.close()
