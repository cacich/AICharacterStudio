"""Remove chosen LoRAs from a ComfyUI workflow before it is stored in the library.

A LoraLoader node is bypassed: everything that read its MODEL/CLIP output is
reconnected to the node's own inputs, then the node is deleted. Multi-LoRA nodes
(rgthree Power Lora Loader, LoRA Manager lists, LoRA Studio) keep their row and
switch it off; rgthree Lora Loader Stack rows are set to "None".
"""
import copy
import json
import re
from pathlib import PureWindowsPath

LOADERS = ("LoraLoader", "LoraLoaderModelOnly")


def lora_key(name):
    return PureWindowsPath(str(name).strip()).as_posix().lower()


def _link(value):
    return isinstance(value, list) and len(value) == 2 and isinstance(value[0], (int, str))


STACK = "Lora Loader Stack (rgthree)"


def _switch_off(fields, drop, removed):
    """Turn off matching rows in multi-LoRA widgets."""
    if isinstance(fields, dict):
        # rgthree Lora Loader Stack 的 API 欄位：lora_01 是字串，"None" 代表這列不載入
        for key, value in fields.items():
            if re.fullmatch(r"lora_\d+", key) and isinstance(value, str) and lora_key(value) in drop:
                fields[key] = "None"
                removed.add(value)
    for value in fields.values() if isinstance(fields, dict) else fields:
        if isinstance(value, dict) and isinstance(value.get("lora"), str) and lora_key(value["lora"]) in drop:
            value["on"] = False
            removed.add(value["lora"])
        elif isinstance(value, list):
            for item in value:
                if isinstance(item, dict) and isinstance(item.get("name"), str) and lora_key(item["name"]) in drop:
                    item["active"] = False
                    removed.add(item["name"])


def _strip_api(api, drop, removed):
    while True:
        target = next((key for key, node in api.items() if isinstance(node, dict) and node.get("class_type") in LOADERS
                       and lora_key((node.get("inputs") or {}).get("lora_name", "")) in drop), None)
        if target is None:
            break
        node = api.pop(target)
        fields = node["inputs"]
        sources = {0: fields.get("model"), 1: fields.get("clip")}
        for other in api.values():
            inputs = other.get("inputs") if isinstance(other, dict) else None
            if not isinstance(inputs, dict):
                continue
            for name, value in list(inputs.items()):
                if _link(value) and str(value[0]) == str(target):
                    source = sources.get(value[1])
                    if not _link(source):
                        raise ValueError(f"無法移除 LoRA {fields['lora_name']}：節點 #{target} 沒有可接回的輸入")
                    inputs[name] = list(source)
        removed.add(fields["lora_name"])
    for key, node in api.items():
        fields = node.get("inputs") if isinstance(node, dict) else None
        if not isinstance(fields, dict):
            continue
        _switch_off(fields, drop, removed)
        if isinstance(fields.get("lora_name"), str) and lora_key(fields["lora_name"]) in drop:
            raise ValueError(f"節點 #{key} {node.get('class_type')} 無法自動移除 LoRA，請在 ComfyUI 中調整後重新匯入")


def _strip_canvas(doc, drop, removed):
    nodes = doc["nodes"]
    links = doc.setdefault("links", [])
    by_id = {link[0]: link for link in links if isinstance(link, list) and len(link) >= 5}
    by_node = {node.get("id"): node for node in nodes if isinstance(node, dict)}

    def output_links(node_id, slot):
        outputs = by_node[node_id].get("outputs") or []
        if slot >= len(outputs):
            raise ValueError(f"節點 #{node_id} 的輸出不完整")
        if outputs[slot].get("links") is None:
            outputs[slot]["links"] = []
        return outputs[slot]["links"]

    for node in list(nodes):
        if not isinstance(node, dict):
            continue
        widgets = node.get("widgets_values")
        name = widgets[0] if isinstance(widgets, list) and widgets and isinstance(widgets[0], str) else None
        if node.get("type") in LOADERS and name and lora_key(name) in drop:
            incoming = {port.get("name"): by_id.get(port.get("link")) for port in node.get("inputs") or [] if isinstance(port, dict)}
            sources = {0: incoming.get("model"), 1: incoming.get("clip")}
            for slot, output in enumerate(node.get("outputs") or []):
                for link_id in list(output.get("links") or []):
                    link = by_id.get(link_id)
                    if not link:
                        continue
                    source = sources.get(slot)
                    if not source:
                        raise ValueError(f"無法移除 LoRA {name}：節點 #{node.get('id')} 沒有可接回的輸入")
                    link[1], link[2] = source[1], source[2]
                    output_links(source[1], source[2]).append(link_id)
            for source in sources.values():
                if source:
                    feeding = output_links(source[1], source[2])
                    if source[0] in feeding:
                        feeding.remove(source[0])
                    links.remove(source)
                    by_id.pop(source[0], None)
            nodes.remove(node)
            by_node.pop(node.get("id"), None)
            removed.add(name)
        elif node.get("type") == STACK and isinstance(widgets, list):
            for i in range(0, len(widgets), 2):
                if isinstance(widgets[i], str) and lora_key(widgets[i]) in drop:
                    removed.add(widgets[i])
                    widgets[i] = "None"
        elif node.get("type") == "LoRAStudio_Manager":
            _switch_off_studio(node, drop, removed)
        elif isinstance(widgets, (list, dict)):
            _switch_off(widgets, drop, removed)


def _switch_off_studio(node, drop, removed):
    """LoRA Studio 的清單同時存在 properties 與第二個 widget 的 JSON，兩處一起關閉。"""
    def apply(config):
        changed = False
        for item in config if isinstance(config, list) else ():
            if isinstance(item, dict) and isinstance(item.get("name"), str) and lora_key(item["name"]) in drop:
                item["enabled"] = False
                removed.add(item["name"])
                changed = True
        return changed

    apply((node.get("properties") or {}).get("lora_studio_config"))
    widgets = node.get("widgets_values")
    if isinstance(widgets, list) and len(widgets) > 1 and isinstance(widgets[1], str):
        try:
            config = json.loads(widgets[1])
        except ValueError:
            return
        if apply(config):
            widgets[1] = json.dumps(config, ensure_ascii=False, separators=(",", ":"))


def strip_loras(doc, names):
    """Return (new document, removed names). Raise when a LoRA in the graph cannot be removed safely."""
    drop = {lora_key(name) for name in names or () if isinstance(name, str) and name.strip()}
    if not drop:
        return doc, []
    doc = copy.deepcopy(doc)
    removed = set()
    if isinstance(doc.get("nodes"), list):
        _strip_canvas(doc, drop, removed)
    else:
        _strip_api(doc, drop, removed)
    # 名稱只出現在圖片中繼資料（不在節點圖裡）的 LoRA，本來就不會存進工作流
    return doc, sorted(removed)
