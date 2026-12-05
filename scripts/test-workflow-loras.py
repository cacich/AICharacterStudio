"""Removing chosen LoRAs from API and canvas workflows keeps the graph connected."""

import io
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from artwork_metadata import canvas_graph, read_graph
from workflow_loras import strip_loras


def parsed(graph):
    result = dict(positive=[], negative=[], otherText=[], models=[], loras=[], triggers=[], settings={})
    read_graph(result, graph)
    return [l["name"] for l in result["loras"]]


def api_case():
    doc = {
        "1": dict(class_type="CheckpointLoaderSimple", inputs=dict(ckpt_name="base.safetensors")),
        "2": dict(class_type="LoraLoader", inputs=dict(model=["1", 0], clip=["1", 1], lora_name="chars\\amber.safetensors", strength_model=1, strength_clip=1)),
        "3": dict(class_type="LoraLoader", inputs=dict(model=["2", 0], clip=["2", 1], lora_name="style.safetensors", strength_model=0.6, strength_clip=0.6)),
        "4": dict(class_type="CLIPTextEncode", inputs=dict(clip=["3", 1], text="scene")),
        "5": dict(class_type="KSampler", inputs=dict(model=["3", 0], positive=["4", 0], seed=1)),
        "6": dict(class_type="SaveImage", inputs=dict(images=["5", 0])),
        "7": dict(class_type="Power Lora Loader (rgthree)", inputs=dict(model=["1", 0], lora_1=dict(on=True, lora="chars/bob.safetensors", strength=1))),
    }
    out, removed = strip_loras(doc, ["chars/amber.safetensors", "chars\\bob.safetensors"])
    assert removed == ["chars/bob.safetensors", "chars\\amber.safetensors"], removed
    assert "2" not in out and out["3"]["inputs"]["model"] == ["1", 0] and out["3"]["inputs"]["clip"] == ["1", 1]
    assert out["7"]["inputs"]["lora_1"]["on"] is False
    assert parsed(out) == ["style.safetensors"]
    assert doc["2"]["inputs"]["lora_name"].endswith("amber.safetensors"), "the source document is untouched"
    # 只存在中繼資料、不在節點圖裡的名稱不算錯誤
    same, none = strip_loras(doc, ["missing.safetensors"])
    assert none == [] and same == doc


def canvas_case():
    doc = {
        "nodes": [
            dict(id=1, type="CheckpointLoaderSimple", widgets_values=["base.safetensors"],
                 outputs=[dict(name="MODEL", links=[1]), dict(name="CLIP", links=[2])]),
            dict(id=2, type="LoraLoader", widgets_values=["amber.safetensors", 1, 1],
                 inputs=[dict(name="model", link=1), dict(name="clip", link=2)],
                 outputs=[dict(name="MODEL", links=[3]), dict(name="CLIP", links=[4])]),
            dict(id=3, type="CLIPTextEncode", widgets_values=["scene"], inputs=[dict(name="clip", link=4)], outputs=[dict(name="CONDITIONING", links=[5])]),
            dict(id=4, type="KSampler", widgets_values=[1, "fixed", 20, 5, "euler", "normal", 1],
                 inputs=[dict(name="model", link=3), dict(name="positive", link=5)], outputs=[dict(name="LATENT", links=[6])]),
            dict(id=5, type="SaveImage", inputs=[dict(name="images", link=6)]),
        ],
        "links": [[1, 1, 0, 2, 0, "MODEL"], [2, 1, 1, 2, 1, "CLIP"], [3, 2, 0, 4, 0, "MODEL"],
                  [4, 2, 1, 3, 0, "CLIP"], [5, 3, 0, 4, 1, "CONDITIONING"], [6, 4, 0, 5, 0, "LATENT"]],
    }
    out, removed = strip_loras(doc, ["amber.safetensors"])
    assert removed == ["amber.safetensors"]
    assert [n["id"] for n in out["nodes"]] == [1, 3, 4, 5]
    assert sorted(l[0] for l in out["links"]) == [3, 4, 5, 6]
    graph = canvas_graph(out)
    assert graph["4"]["inputs"]["model"] == ["1", 0] and graph["3"]["inputs"]["clip"] == ["1", 1]
    assert out["nodes"][0]["outputs"][0]["links"] == [3] and out["nodes"][0]["outputs"][1]["links"] == [4]
    assert parsed(graph) == []


def broken_case():
    doc = {
        "1": dict(class_type="LoraLoader", inputs=dict(lora_name="amber.safetensors", strength_model=1)),
        "2": dict(class_type="KSampler", inputs=dict(model=["1", 0])),
    }
    try:
        strip_loras(doc, ["amber.safetensors"])
    except ValueError:
        return
    raise AssertionError("a loader without an input to reconnect must be refused")


def embedded(prompt, workflow):
    """Parse a PNG carrying both ComfyUI records, the way the reference library reads it."""
    from PIL import Image
    from PIL.PngImagePlugin import PngInfo
    from artwork_metadata import inspect
    info = PngInfo()
    info.add_text("prompt", json.dumps(prompt))
    info.add_text("workflow", json.dumps(workflow))
    data = io.BytesIO()
    Image.new("RGB", (8, 8)).save(data, "PNG", pnginfo=info)
    data.seek(0)
    with Image.open(data) as im:
        return inspect(im)["loras"]


def stack_case():
    """rgthree Lora Loader Stack：四列名稱與強度；None、強度 0 與沒接到輸出的節點都不算。"""
    rows = dict(lora_01="style\\anime.safetensors", strength_01=0.6, lora_02="detail.safetensors", strength_02=0.3,
                lora_03="None", strength_03=1, lora_04="off.safetensors", strength_04=0)
    api = {
        "1": dict(class_type="UNETLoader", inputs=dict(unet_name="base.safetensors")),
        "2": dict(class_type="CLIPLoader", inputs=dict(clip_name="te.safetensors")),
        "3": dict(class_type="Lora Loader Stack (rgthree)", inputs=dict(rows, model=["1", 0], clip=["2", 0])),
        "4": dict(class_type="Lora Loader Stack (rgthree)", inputs=dict(lora_01="unused.safetensors", strength_01=1)),
        "5": dict(class_type="CLIPTextEncode", inputs=dict(clip=["3", 1], text="scene")),
        "6": dict(class_type="KSampler", inputs=dict(model=["3", 0], positive=["5", 0], seed=1)),
        "7": dict(class_type="SaveImage", inputs=dict(images=["6", 0])),
    }
    result = dict(positive=[], negative=[], otherText=[], models=[], loras=[], triggers=[], settings={})
    read_graph(result, api)
    assert result["loras"] == [dict(name="style\\anime.safetensors", model=0.6, clip=0.6),
                               dict(name="detail.safetensors", model=0.3, clip=0.3)], result["loras"]
    out, removed = strip_loras(api, ["style/anime.safetensors"])
    assert removed == ["style\\anime.safetensors"] and out["3"]["inputs"]["lora_01"] == "None"
    assert parsed(out) == ["detail.safetensors"]

    widgets = ["style\\anime.safetensors", 0.6, "detail.safetensors", 0.3, "None", 1, "off.safetensors", 0]
    canvas = {
        "nodes": [
            dict(id=1, type="UNETLoader", widgets_values=["base.safetensors"], outputs=[dict(name="MODEL", links=[1])]),
            dict(id=3, type="Lora Loader Stack (rgthree)", widgets_values=widgets,
                 inputs=[dict(name="model", link=1)], outputs=[dict(name="MODEL", links=[2])]),
            dict(id=6, type="KSampler", widgets_values=[1, "fixed", 20, 5, "euler", "normal", 1],
                 inputs=[dict(name="model", link=2)], outputs=[dict(name="LATENT", links=[3])]),
            dict(id=7, type="SaveImage", inputs=[dict(name="images", link=3)]),
        ],
        "links": [[1, 1, 0, 3, 0, "MODEL"], [2, 3, 0, 6, 0, "MODEL"], [3, 6, 0, 7, 0, "LATENT"]],
    }
    assert parsed(canvas_graph(canvas)) == ["style\\anime.safetensors", "detail.safetensors"]
    out, removed = strip_loras(canvas, ["detail.safetensors"])
    assert removed == ["detail.safetensors"] and out["nodes"][1]["widgets_values"][2] == "None"


def studio_case():
    """LoRA Studio 的清單只存在畫布，API 圖要依節點 ID 從畫布補回。"""
    config = [dict(name="chars/amber.safetensors", model=0.65, clip=1, enabled=True),
              dict(name="style.safetensors", model=0.45, clip=0.8, enabled=True),
              dict(name="off.safetensors", model=1, clip=1, enabled=False)]
    api = {
        "1": dict(class_type="UNETLoader", inputs=dict(unet_name="base.safetensors")),
        "3": dict(class_type="LoRAStudio_Manager", inputs={"enabled": True, "panel": None, "model": ["1", 0]}),
        "6": dict(class_type="KSampler", inputs=dict(model=["3", 0], seed=1)),
        "7": dict(class_type="SaveImage", inputs=dict(images=["6", 0])),
    }
    canvas = {
        "nodes": [
            dict(id=1, type="UNETLoader", widgets_values=["base.safetensors"], outputs=[dict(name="MODEL", links=[1])]),
            dict(id=3, type="LoRAStudio_Manager", properties=dict(lora_studio_config=config),
                 widgets_values=[True, json.dumps(config), None],
                 inputs=[dict(name="model", link=1)], outputs=[dict(name="model", links=[2])]),
            dict(id=6, type="KSampler", widgets_values=[1, "fixed", 20, 5, "euler", "normal", 1],
                 inputs=[dict(name="model", link=2)], outputs=[dict(name="LATENT", links=[3])]),
            dict(id=7, type="SaveImage", inputs=[dict(name="images", link=3)]),
        ],
        "links": [[1, 1, 0, 3, 0, "MODEL"], [2, 3, 0, 6, 0, "MODEL"], [3, 6, 0, 7, 0, "LATENT"]],
    }
    expected = [dict(name="chars/amber.safetensors", model=0.65, clip=1), dict(name="style.safetensors", model=0.45, clip=0.8)]
    assert embedded(api, canvas) == expected, embedded(api, canvas)
    assert parsed(canvas_graph(canvas)) == ["chars/amber.safetensors", "style.safetensors"]
    off = dict(api, **{"3": dict(class_type="LoRAStudio_Manager", inputs={"enabled": False, "model": ["1", 0]})})
    assert embedded(off, canvas) == [], "the node's master switch turns every row off"
    out, removed = strip_loras(canvas, ["chars\\amber.safetensors"])
    assert removed == ["chars/amber.safetensors"]
    assert out["nodes"][1]["properties"]["lora_studio_config"][0]["enabled"] is False
    assert json.loads(out["nodes"][1]["widgets_values"][1])[0]["enabled"] is False
    assert parsed(canvas_graph(out)) == ["style.safetensors"]


api_case()
canvas_case()
broken_case()
stack_case()
studio_case()
print("Workflow LoRA removal passed for API, canvas, unconnected loaders, rgthree stacks and LoRA Studio.")
