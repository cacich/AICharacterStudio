"""Exercise workflow export against a running local Studio and a temporary artwork."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, PngImagePlugin
from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parents[1] / "external_artworks"
seed = 18446744073709551615
graph = {"1": {"class_type": "KSampler", "inputs": {"seed": seed, "steps": 17}}}
workflow = {"nodes": [{"id": 1, "type": "KSampler", "widgets_values": [seed]}], "links": []}


def fixture(path, records):
    info = PngImagePlugin.PngInfo()
    for key, value in records.items():
        info.add_text(key, json.dumps(value))
    Image.new("RGB", (2, 3)).save(path, pnginfo=info)


with TemporaryDirectory(prefix="qa-copy-", dir=root) as folder, sync_playwright() as p:
    folder = Path(folder)
    fixture(folder / "graph.png", {"prompt": graph, "workflow": workflow})
    fixture(folder / "no-data.png", {})
    fixture(folder / "embedded.png", {"prompt": graph, "workflow": dict(workflow, image="data:image/png;base64,AA==")})
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page()
    # Capture exactly what the UI sends to the clipboard without overwriting the user's clipboard.
    page.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:{
        writeText: async text => { if (window.denyCopy) throw Error('clipboard denied'); window.copiedText=text; }
    }});""")
    page.goto("http://127.0.0.1:8190/#/artworks")
    summary = page.get_by_role("button", name="複製給 Codex", exact=True)
    copy_api = page.get_by_role("button", name="複製API Prompt JSON", exact=True)
    copy_workflow = page.get_by_role("button", name="複製工作流 JSON", exact=True)

    def select(name):
        page.get_by_role("button", name=name, exact=True).click()
        summary.wait_for()

    def copied(button):
        page.evaluate("window.copiedText=null")
        button.click()
        page.wait_for_function("window.copiedText !== null")
        return page.evaluate("window.copiedText")

    def handoff():
        return json.loads(copied(summary).split("\n\n", 1)[1])

    select(folder.name + "/graph.png")
    assert json.loads(copied(copy_api)) == graph
    assert json.loads(copied(copy_workflow)) == workflow
    assert handoff()["生成參數"]["seed · #1"] == str(seed)
    page.evaluate("window.denyCopy=true")
    copy_api.click()
    field = page.get_by_role("textbox", name="手動複製內容")
    assert json.loads(field.input_value()) == graph
    assert field.evaluate("e=>e.selectionStart===0 && e.selectionEnd===e.value.length")
    page.evaluate("window.denyCopy=false")
    select(folder.name + "/no-data.png")
    assert copy_workflow.is_disabled() and copy_api.is_disabled() and not field.is_visible()
    assert handoff()["成品尺寸"] == [2, 3]
    select(folder.name + "/embedded.png")
    assert copy_workflow.is_disabled() and not copy_api.is_disabled()
    assert "base64" not in copied(summary)
    ref = root / "1d21a693c9362b20586ebf26b1d3236a1522948414.png"
    if ref.exists():
        select(ref.name)
        with Image.open(ref) as im:
            assert json.loads(copied(copy_api)) == json.loads(im.text["prompt"])
            assert json.loads(copied(copy_workflow)) == json.loads(im.text["workflow"])
            data = handoff()
            assert data["檔案"] == ref.name and data["成品尺寸"] == list(im.size)
            assert data["Positive Prompt"] and data["LoRA"] and data["生成參數"]
            print("Reference LoRAs:", len(data["LoRA"]), "settings:", len(data["生成參數"]))
    browser.close()
print("Workflow JSON, API prompt, numeric precision, clipboard fallback and missing metadata passed.")
