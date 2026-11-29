"""Import each canvas into the installed ComfyUI frontend and check its serialized prompt."""

import json
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page()
    page.goto("http://127.0.0.1:8189")
    page.wait_for_function(
        "() => Boolean(window.comfyAPI?.app?.app?.graph && window.LiteGraph?.registered_node_types?.KSampler)",
        timeout=60000,
    )
    for path in sorted((root / "workflows").glob("*.workflow.json")):
        graph = json.loads(path.read_text(encoding="utf8"))
        expected = json.loads(
            path.with_name(path.name.replace(".workflow.", ".api.")).read_text(
                encoding="utf8"
            )
        )
        output = page.evaluate(
            """async graph => {
            const app=window.comfyAPI.app.app;
            await app.loadGraphData(graph);
            const r=await app.graphToPrompt();
            return r.output;
        }""",
            graph,
        )
        for key, n in expected.items():
            actual = output[key]
            assert actual["class_type"] == n["class_type"]
            for field, value in n["inputs"].items():
                if actual["inputs"].get(field) != value:
                    raise AssertionError(
                        (path.name, key, field, value, actual["inputs"].get(field))
                    )
        print(path.name, "passed", flush=True)
    browser.close()
