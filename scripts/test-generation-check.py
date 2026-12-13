"""The desktop UI and the backend must agree on which generation requests can be queued.

Three checks:
1. Hand-written requests produce the expected issue codes.
2. The TypeScript and Python implementations return identical issue lists for every combination of
   model, mode, image inputs, LoRAs, refinement, negative prompt and a set of out-of-range values.
3. The real enqueue path in a disposable workspace accepts a request exactly when the checker
   reports no blocking issue, and rejects with the checker's message otherwise.
"""
import itertools
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
MODES = ("text", "reference", "img2img", "inpaint", "bogus")
CKPT = "Fixture/fixture-checkpoint.safetensors"


def expected_cases():
    ok = dict(prompt="fixture")
    return [
        ("text is the default and needs nothing", ok, []),
        ("img2img without a source", dict(ok, mode="img2img"), ["input-missing"]),
        ("inpaint without a source", dict(ok, mode="inpaint"), ["input-missing"]),
        ("reference without a character image", dict(ok, mode="reference"), ["input-missing"]),
        ("reference with everything", dict(ok, mode="reference", reference="a", outfit="b", pose="c", poseDenoise=0.5), []),
        ("pose is not an img2img input", dict(ok, mode="img2img", reference="a", pose="c"), ["input-unsupported"]),
        # the worker has always used an outfit image outside reference mode and ignored a stray reference in text mode
        ("an outfit in text mode is accepted as before", dict(ok, outfit="b"), []),
        ("an outfit in img2img is accepted as before", dict(ok, mode="img2img", reference="a", outfit="b"), []),
        ("a reference in text mode is ignored as before", dict(ok, reference="a"), []),
        ("unknown mode", dict(ok, mode="bogus"), ["mode-unsupported"]),
        ("unknown model", dict(ok, baseModel="nope"), ["model-unknown"]),
        ("text-only model in another mode", dict(ok, baseModel="moss-heal", mode="img2img"), ["mode-unsupported"]),
        ("text-only model with an image", dict(ok, baseModel="krea2-turbo", pose="c"), ["input-unsupported"]),
        ("model without LoRA support", dict(ok, baseModel="moss-heal", loras=[dict(name="x")]), ["lora-unsupported"]),
        ("disabled LoRAs do not count", dict(ok, baseModel="moss-heal", loras=[dict(name="x", enabled=False)]), []),
        ("a blank prompt still runs; only the desktop UI refuses it", dict(prompt="  "), []),
        ("missing prompt", dict(mode="text"), ["prompt-empty"]),
        ("size above the model limit", dict(ok, width=1537), ["out-of-range"]),
        ("the larger model allows it", dict(ok, baseModel="krea2-turbo", width=2304), []),
        # same conversion as the worker: int() for whole-number fields, float() for the rest
        ("a decimal in a whole-number field is truncated", dict(ok, steps=20.5, width=1000.5, batch=2.5), []),
        ("booleans and underscores convert like Python does", dict(ok, steps=True, width="1_024"), []),
        ("a decimal string is not a whole number", dict(ok, steps="20.5"), ["out-of-range"]),
        ("null is not a number", dict(ok, cfg=None), ["out-of-range"]),
        ("numeric strings are numbers", dict(ok, steps="30", cfg="4.5"), []),
        ("non-numeric values are out of range", dict(ok, cfg="high"), ["out-of-range"]),
        ("LoRA strength", dict(ok, loras=[dict(name="x", strength=4)]), ["out-of-range"]),
        ("each Krea 2 LoRA has its own strength range, checked against the registry", dict(ok, baseModel="krea2-turbo", loras=[dict(name="x", strength=4)]), []),
        ("a LoRA switched off with null or 0 does not count", dict(ok, baseModel="moss-heal", loras=[dict(name="x", enabled=None), dict(name="y", enabled=0)]), []),
        ("refinement on a model without it", dict(ok, refinement=dict(steps=8)), ["refinement-ignored"]),
        ("refinement limits", dict(ok, baseModel="krea2-turbo", refinement=dict(width=4000)), ["out-of-range"]),
        ("Krea 2 defaults to positive only", dict(ok, baseModel="krea2-turbo", negative="blurry"), ["negative-ignored"]),
        ("refinement stays positive only", dict(ok, baseModel="krea2-turbo", cfg=1, negative="blurry", refinement=dict(steps=8)), ["negative-ignored"]),
        ("obsolete strength ignored", dict(ok, baseModel="krea2-turbo", negative="blurry", negativeStrength=25), ["negative-ignored"]),
        ("standard CFG uses negative", dict(ok, baseModel="krea2-turbo", negative="blurry", cfg=3), []),
        ("checkpoint uses family CFG by default", dict(ok, baseModel="checkpoint", checkpoint=CKPT, family="krea2", negative="blurry"), []),
        ("Krea 2 checkpoint", dict(ok, baseModel="checkpoint", checkpoint=CKPT, family="krea2", negative="blurry", cfg=1), ["negative-ignored"]),
        ("a custom workflow with enough image nodes", dict(ok, mode="reference", reference="a", outfit="b", workflowImageSlots=2), []),
        ("a custom workflow with too few image nodes", dict(ok, mode="reference", reference="a", outfit="b", workflowImageSlots=1), ["workflow-inputs-short"]),
        ("a custom workflow without image nodes", dict(ok, mode="img2img", reference="a", workflowImageSlots=0), ["workflow-inputs-short"]),
        ("no images to place needs no image nodes", dict(ok, workflowImageSlots=0), []),
        # downloaded checkpoints: text, img2img and inpaint; the size limit and defaults follow the family
        ("a checkpoint in text mode", dict(ok, baseModel="checkpoint", checkpoint=CKPT), []),
        ("a checkpoint img2img needs a source", dict(ok, baseModel="checkpoint", checkpoint=CKPT, mode="img2img"), ["input-missing"]),
        ("a checkpoint has no reference mode", dict(ok, baseModel="checkpoint", checkpoint=CKPT, mode="reference"), ["mode-unsupported"]),
        ("a checkpoint takes no outfit image", dict(ok, baseModel="checkpoint", checkpoint=CKPT, outfit="b"), ["input-unsupported"]),
        ("an SD 1.5 checkpoint stops at its own size", dict(ok, baseModel="checkpoint", checkpoint=CKPT, family="sd15", width=2048), ["out-of-range"]),
        ("an SDXL checkpoint goes larger", dict(ok, baseModel="checkpoint", checkpoint=CKPT, family="sdxl", variant="pony", width=2048), []),
        ("an unknown family keeps wide limits", dict(ok, baseModel="checkpoint", checkpoint=CKPT, family="bogus", width=2048), []),
        ("clip skip is range checked for checkpoints", dict(ok, baseModel="checkpoint", checkpoint=CKPT, clipSkip=13), ["out-of-range"]),
        ("clip skip is ignored by the built-in models as before", dict(ok, clipSkip=99), []),
        ("checkpoint LoRAs have generous ranges", dict(ok, baseModel="checkpoint", checkpoint=CKPT, loras=[dict(name="x", strength=8, clipStrength=-8)]), []),
        ("checkpoint LoRA strength beyond them", dict(ok, baseModel="checkpoint", checkpoint=CKPT, loras=[dict(name="x", strength=11)]), ["out-of-range"]),
    ]


def combinations(models):
    variants = [dict(), dict(steps=0), dict(width=4096), dict(cfg=31), dict(batch=9), dict(denoise=1.5),
                dict(guidance=-1), dict(reference_strength=3.5), dict(prompt=""), dict(prompt="  "), dict(prompt=None), dict(height="abc"), dict(steps=None),
                dict(steps=20.9), dict(steps=True), dict(width="1_024"), dict(width="1024.5"), dict(cfg="1e0"), dict(batch=2.5), dict(denoise=None)]
    loras = [None, [dict(name="x", strength=1, clipStrength=1)], [dict(name="x", enabled=False)], [dict(name="x", strength=-4)],
             [dict(name="x", enabled=None)], [dict(name="x", strength=None)]]
    for model, mode, reference, outfit, pose, lora, refinement, negative in itertools.product(
            models, MODES, (False, True), (False, True), (False, True), loras,
            (None, dict(steps=8), dict(steps=500)), ("", "blurry")):
        base = dict(baseModel=model, mode=mode, prompt="fixture", negative=negative)
        if model == "checkpoint": base["checkpoint"] = CKPT
        if reference: base["reference"] = "ref"
        if outfit: base["outfit"] = "outfit"
        if pose: base.update(pose="pose", poseDenoise=0.78)
        if lora is not None: base["loras"] = lora
        if refinement is not None: base["refinement"] = refinement
        yield base
    for model, variant in itertools.product(models, variants):
        yield dict(dict(baseModel=model, mode="text", prompt="fixture", **({"checkpoint": CKPT} if model == "checkpoint" else {})), **variant)
    # downloaded checkpoints: every family and variant spelling against the size limit and clip skip
    for family, variant, width, clip in itertools.product(
            (None, "sd15", "sdxl", "unknown", "bogus", "constructor", 5), (None, "pony", "noobai-vpred", "illustrious", "__proto__"),
            (1536, 1537, 2048, 2049), (None, 1, 2, 12, 13, 2.5, "3", "x", None)):
        item = dict(baseModel="checkpoint", checkpoint=CKPT, mode="text", prompt="fixture", width=width)
        if family is not None: item["family"] = family
        if variant is not None: item["variant"] = variant
        if clip is not None: item["clipSkip"] = clip
        yield item
    for model, clip in itertools.product(models, (None, 0, 13, "x")):
        yield dict(baseModel=model, mode="text", prompt="fixture", **({"checkpoint": CKPT} if model == "checkpoint" else {}),
                   **({} if clip is None else {"clipSkip": clip}))
    for mode, reference, outfit, pose, slots in itertools.product(MODES, (False, True), (False, True), (False, True), (0, 1, 2, 3, "2", None)):
        base = dict(baseModel="anima", mode=mode, prompt="fixture", workflowImageSlots=slots)
        if reference: base["reference"] = "ref"
        if outfit: base["outfit"] = "outfit"
        if pose: base.update(pose="pose", poseDenoise=0.78)
        yield base


def frontend(cases, folder):
    file = Path(folder) / "cases.json"
    file.write_text(json.dumps(cases), encoding="utf8")
    done = subprocess.run(["node", "scripts/generation-check-cli.mjs", str(file)], cwd=ROOT / "desktop/ui",
                          capture_output=True, text=True, encoding="utf8", check=True, shell=sys.platform == "win32")
    return json.loads(done.stdout)


def enqueue_parity(root, cases, check, message, blocking):
    backend = root / "backend"
    backend.mkdir()
    for path in (ROOT / "backend").glob("*.py"):
        shutil.copyfile(path, backend / path.name)
    shutil.copytree(ROOT / "configs", root / "configs", ignore=shutil.ignore_patterns("licenses", "reference-galleries", "*.txt", "*.yaml"))
    (root / "shared_models/loras").mkdir(parents=True)
    (root / "external_artworks").mkdir()
    sys.path.insert(0, str(backend))
    import studio
    from model_config import model_config
    studio.initialize()
    assert studio.WORK.parent == root
    capabilities, models = model_config(root, "generation-capabilities.json"), model_config(root, "generation-models.json")
    for profile in models.values():  # enqueue only checks that the model files exist
        for item in profile["files"]:
            file = root / "shared_models" / item["path"]
            file.parent.mkdir(parents=True, exist_ok=True)
            file.touch()
    # a downloaded checkpoint whose header cannot be read: the scheduler takes its family as unknown
    checkpoint = root / "shared_models/checkpoints" / CKPT
    checkpoint.parent.mkdir(parents=True, exist_ok=True)
    checkpoint.write_bytes(b"not a safetensors header")
    families = model_config(root, "model-families.json")

    from PIL import Image
    char = studio.action("character", dict(name="Fixture", game="Fixture", trigger="fixture"))
    masked = Image.new("RGBA", (64, 64), (120, 120, 120, 255))
    masked.paste((0, 0, 0, 0), (16, 16, 48, 48))  # transparent where inpaint should repaint
    files = {}
    for name in ("ref", "outfit", "pose"):
        files[name] = studio.WORK / f"incoming-{name}.png"
        files[name].parent.mkdir(parents=True, exist_ok=True)
        masked.save(files[name])
    ids = {  # every image input in a request is replaced by a real record of the right kind
        "reference": studio.image_record(char, files["ref"], "ref.png", "Others", "fixture"),
        "outfit": studio.save_reference(files["outfit"], "outfit", "outfit.png"),
        "pose": studio.save_reference(files["pose"], "pose", "pose.png"),
    }
    studio.db.commit()

    checked = 0
    try:
        for item in cases:
            loras = [lora for lora in item.get("loras") or [] if lora.get("enabled", True)]
            if loras and item.get("baseModel") != "moss-heal":
                continue  # LoRA registration needs installed weights; covered by the catalog tests
            if "workflowImageSlots" in item:
                continue  # enqueue counts the nodes of the saved workflow itself; covered by test-generation-inputs.py
            request = {key: ids[key] if key in ids and value else value for key, value in item.items()}
            expected = item
            if item.get("baseModel") == "checkpoint":
                # the scheduler re-derives the family from the file itself (here: unknown) and drops the client's variant
                expected = {key: value for key, value in item.items() if key != "variant"} | {"family": "unknown"}
            found = blocking(check(expected, capabilities, models, families))
            try:
                studio.action("enqueue", dict(request, task="generate", character=char), use_character_defaults=False)
                error = None
            except ValueError as exc:
                error = str(exc)
            studio.db.rollback()
            if found is None:
                assert error is None, (item, error)
            else:
                assert error == message(found, models), (item, error, message(found, models))
            checked += 1
    finally:
        studio.db.close()  # Windows cannot remove the temporary workspace while the database is open
    return checked


def main():
    sys.path.insert(0, str(ROOT / "backend"))
    from generation_check import blocking, check, message
    capabilities = json.loads((ROOT / "configs/generation-capabilities.json").read_text("utf8"))
    models = json.loads((ROOT / "configs/generation-models.json").read_text("utf8"))
    families = json.loads((ROOT / "configs/model-families.json").read_text("utf8"))
    codes = lambda issues: [issue["code"] for issue in issues]

    for name, item, expected in expected_cases():
        found = codes(check(item, capabilities, models, families))
        assert found == expected, (name, found, expected)
    print(f"PASS {len(expected_cases())} hand-written requests produce the expected issues")

    cases = [item for _, item, _ in expected_cases()] + list(combinations(list(models) + ["nope"]))
    with tempfile.TemporaryDirectory() as tmp:
        theirs = frontend(cases, tmp)
    for item, front in zip(cases, theirs, strict=True):
        back = check(item, capabilities, models, families)
        assert front == back, (item, front, back)
    print(f"PASS the desktop UI and the backend return identical issues for {len(cases)} requests")

    sys.path.pop(0)
    for module in ("generation_check", "studio", "model_config"):
        sys.modules.pop(module, None)
    with tempfile.TemporaryDirectory() as tmp:
        checked = enqueue_parity(Path(tmp), cases, check, message, blocking)
    print(f"PASS enqueue accepts exactly the requests without a blocking issue, with the same message ({checked} requests)")


if __name__ == "__main__":
    main()
