"""Imported Krea 2 workflows get NAG inserted at run time so the recipe negative takes effect at CFG 1."""

import copy
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from desktop_workflow import NAG_NODES, attach_nag

SCHEMA = {NAG_NODES[0]: {}}


def krea_graph(cfg=1):
    # 兩段採樣共用同一個 LoRA 後的模型，負向接 ConditioningZeroOut（Krea 2 Turbo 工作流的常見寫法）
    return {
        "1": dict(class_type="UNETLoader", inputs=dict(unet_name="krea2.safetensors")),
        "2": dict(class_type="CLIPLoader", inputs=dict(clip_name="qwen.safetensors", type="krea2")),
        "3": dict(class_type="LoraLoader", inputs=dict(model=["1", 0], clip=["2", 0], lora_name="style.safetensors")),
        "4": dict(class_type="CLIPTextEncode", inputs=dict(clip=["3", 1], text="scene")),
        "5": dict(class_type="ConditioningZeroOut", inputs=dict(conditioning=["4", 0])),
        "6": dict(class_type="KSampler", inputs=dict(model=["3", 0], positive=["4", 0], negative=["5", 0],
                                                     latent_image=["9", 0], cfg=cfg, seed=1)),
        "7": dict(class_type="KSamplerAdvanced", inputs=dict(model=["3", 0], positive=["4", 0], negative=["5", 0],
                                                             latent_image=["6", 0], cfg=cfg, noise_seed=1)),
        "9": dict(class_type="EmptyLatentImage", inputs=dict(width=1024, height=1024, batch_size=1)),
    }


def inserted():
    api = krea_graph()
    assert attach_nag(api, dict(negative="lettering, watermark", nag_scale=6), SCHEMA)
    nags = [k for k, n in api.items() if n["class_type"] == NAG_NODES[0]]
    assert len(nags) == 1, "samplers sharing one model source share one NAG node"
    nag = api[nags[0]]["inputs"]
    assert nag["model"] == ["3", 0] and nag["phi"] == 6, nag
    encoder = api[nag["nag_negative"][0]]
    assert encoder["class_type"] == "CLIPTextEncode" and encoder["inputs"] == dict(text="lettering, watermark", clip=["3", 1])
    assert api["6"]["inputs"]["model"] == [nags[0], 0] and api["7"]["inputs"]["model"] == [nags[0], 0]
    assert api["6"]["inputs"]["negative"] == ["5", 0], "the sampler negative stays zeroed"


def guider():
    api = krea_graph()
    api["6"] = dict(class_type="BasicGuider", inputs=dict(model=["3", 0], conditioning=["4", 0]))
    del api["7"]
    assert attach_nag(api, dict(negative="text"), SCHEMA)
    nag = next(n for n in api.values() if n["class_type"] == NAG_NODES[0])
    assert nag["inputs"]["phi"] == 4.0 and api["6"]["inputs"]["model"][0] != "3"


def untouched():
    for graph, recipe in [
        (krea_graph(), dict(negative="")),                      # 沒有負向文字
        (krea_graph(cfg=3.5), dict(negative="text")),           # CFG 不是 1，一般 CFG 已經會用負向
        (krea_graph(), dict(negative="text", nag_scale=0)),     # 強度 0 表示關閉
    ]:
        before = copy.deepcopy(graph)
        assert not attach_nag(graph, recipe, SCHEMA) and graph == before, recipe
    other = krea_graph()
    other["2"]["inputs"]["type"] = "sdxl"
    assert not attach_nag(other, dict(negative="text"), SCHEMA), "non-Krea graphs are left alone"
    assert attach_nag(other, dict(negative="text", base_model="krea2-turbo"), SCHEMA), "the recipe can mark the graph as Krea"


def existing():
    api = krea_graph()
    api["10"] = dict(class_type="CLIPTextEncode", inputs=dict(clip=["3", 1], text="old"))
    api["11"] = dict(class_type=NAG_NODES[0], inputs=dict(model=["3", 0], nag_negative=["10", 0], phi=2))
    api["6"]["inputs"]["model"] = ["11", 0]
    assert attach_nag(api, dict(negative="new words", nag_scale=5), SCHEMA)
    assert api["10"]["inputs"]["text"] == "new words" and api["11"]["inputs"]["phi"] == 5
    assert sum(n["class_type"] == NAG_NODES[0] for n in api.values()) == 1, "an existing NAG node is reused"


def missing_node():
    try:
        attach_nag(krea_graph(), dict(negative="text"), {})
    except ValueError as error:
        assert "ComfyUI-Krea2-NAG" in str(error)
    else:
        raise AssertionError("a missing NAG node must stop the job instead of silently ignoring the negative")


inserted()
guider()
untouched()
existing()
missing_node()
print("Workflow NAG passed for shared samplers, guiders, skipped graphs, existing NAG nodes and a missing node pack.")
