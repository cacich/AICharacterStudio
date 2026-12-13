"""Legacy graphs must run without any NAG nodes or plug-in schemas."""

import copy
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import studio
from catalog_fixture import isolated_catalog
from desktop_api import dispatch
from desktop_workflow import bind
from assistant_evidence import workflow_info

RECIPE = dict(base_model="krea2-turbo", cfg=1, negative="stale negative", nag_scale=6,
              mode="text", width=1024, height=1024, batch=1, seed=1, prompt="scene",
              output="test", loras=[["style.safetensors", 1, 1]])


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
        "8": dict(class_type="SaveImage", inputs=dict(images=["7", 0])),
        "9": dict(class_type="EmptyLatentImage", inputs=dict(width=1024, height=1024, batch_size=1)),
    }


SCHEMA = {n["class_type"]: {} for n in krea_graph().values()}
SCHEMA["BasicGuider"] = {}


def check(doc, **overrides):
    original = copy.deepcopy(doc)
    api, canvas = bind(doc, dict(RECIPE, **overrides), SCHEMA)
    assert original == doc and canvas is None
    assert all(n["class_type"] in SCHEMA for n in api.values())
    return api


def legacy_graph():
    graph = krea_graph()
    graph["10"] = dict(class_type="CLIPTextEncode", inputs=dict(clip=["3", 1], text="unused"))
    upstream = "3"
    for idx, kind in enumerate(("Krea2NormalizedAttentionGuidance", "Krea2EditNormalizedAttentionGuidance",
                                "NAGuidance", "WanVideoNAG", "LTX2_NAG"), 11):
        graph[str(idx)] = dict(class_type=kind, inputs=dict(model=[upstream, 0], nag_negative=["10", 0]))
        upstream = str(idx)
    graph["6"]["inputs"]["model"] = [upstream, 0]
    graph["7"]["inputs"]["model"] = ["11", 0]
    graph["16"] = dict(class_type="BasicGuider", inputs=dict(model=[upstream, 0], conditioning=["4", 0]))
    return graph


def as_canvas(graph):
    nodes, links = [], []
    for key, node in graph.items():
        ports = []
        for name, value in node["inputs"].items():
            if isinstance(value, list):
                links.append([len(links)+1, int(value[0]), value[1], int(key), len(ports)])
                ports.append(dict(name=name, link=len(links)))
        nodes.append(dict(type=node["class_type"], id=int(key), inputs=ports, mode=4 if key=="11" else 0))
    for node in nodes:
        node["outputs"] = [dict(links=[l[0] for l in links if l[1:3] == [node["id"], slot]]) for slot in (0, 1)]
    return dict(nodes=nodes, links=links)


clean = check(krea_graph())
assert set(clean) == set(krea_graph()) and "stale negative" not in str(clean)
for old in (legacy_graph(), as_canvas(legacy_graph())):
    api = check(old)
    assert "10" not in api and "4" in api
    assert all(api[k]["inputs"]["model"] == ["3", 0] for k in ("6", "7", "16"))
    assert api["6"]["inputs"]["negative"] == ["5", 0]

shared = legacy_graph()
shared["6"]["inputs"]["negative"] = ["10", 0]
assert check(shared)["10"]["inputs"]["text"] == ""
assert check(shared, cfg=3)["10"]["inputs"]["text"] == RECIPE["negative"]
shared["2"]["inputs"]["type"] = "other"
assert check(shared, base_model="anima")["10"]["inputs"]["text"] == RECIPE["negative"]
for bad in (["15", 0], ["nonexistent", 0], None):
    broken = legacy_graph()
    broken["11"]["inputs"]["model"] = bad
    try:
        check(broken)
    except ValueError as e:
        assert "無法接回原模型" in str(e)
    else:
        raise AssertionError("a broken model chain must fail before sampling")
with isolated_catalog(studio) as tmp:
    for fmt, old in (("api", legacy_graph()), ("canvas", as_canvas(legacy_graph()))):
        # Simulate a version already referenced by history, then import the same graph as a new version.
        path = tmp / (fmt + ".json")
        raw = json.dumps(old)
        path.write_text(raw, "utf8")
        with studio.db:
            key = studio.save("workflow", "", dict(name=fmt, version="old", path=path.name,
                                                    format=fmt, sha256=studio.digest(path)))
        saved = next(v for v in dispatch(dict(op="flowList"), studio) if v["id"] == key)
        preview = dispatch(dict(op="inspectFlow", json=raw), studio)
        assert saved["graph"] == preview["graph"]
        assert saved["graph"]["6"]["inputs"]["model"] == ["3", 0]
        cleaned = json.loads(saved["exportJson"])
        assert bind(cleaned, RECIPE, SCHEMA)[0]["7"]["inputs"]["model"] == ["3", 0]
        if fmt == "canvas":
            assert all(l[1] < 10 and l[3] not in range(10, 16) for l in cleaned["links"])
            loader = next(n for n in cleaned["nodes"] if n["id"] == 3)
            assert len(loader["outputs"][0]["links"]) == 3
        assert "11" not in workflow_info(studio, key)["nodes"]
        new = dispatch(dict(op="workflowSave", name=fmt, version="new", json=raw), studio)
        written = studio.inside(studio.get(new, "workflow")["data"]["path"])
        assert json.loads(written.read_text("utf8")) == cleaned
        assert path.read_text("utf8") == raw
print("PASS workflow inspection, export, assistant context and save preserve historical originals")
print("PASS no guidance plug-in required for fresh or legacy API and canvas graphs, shared encoders and guiders")
