"""Read-only evidence for a Studio conversation. All file access uses catalog records."""
import json
import requests

from artwork_metadata import canvas_graph, read_graph
from artwork_groups import classify


def graph_evidence(graph):
    """Trace LoadImage dependencies to sampling nodes on a saved output path."""
    parents = {}
    for key, node in graph.items():
        parents[key] = [str(v[0]) for v in node.get("inputs", {}).values()
                        if isinstance(v, list) and len(v) == 2 and str(v[0]) in graph]

    def upstream(keys):
        seen = set()
        todo = list(keys)
        while todo:
            key = todo.pop()
            if key not in seen:
                seen.add(key)
                todo.extend(parents.get(key, ()))
        return seen

    outputs = upstream(k for k, n in graph.items() if n.get("class_type") == "SaveImage")
    samplers = {k: upstream([k]) for k in outputs if "sampler" in graph[k].get("class_type", "").lower()}
    return [{"node": k, "image": n.get("inputs", {}).get("image"),
             "toSamplers": sorted(s for s, ancestors in samplers.items() if k in ancestors),
             "toSavedOutput": k in outputs}
            for k, n in graph.items() if n.get("class_type") == "LoadImage"]


def workflow_info(studio, key, *, style_context=False, find_example=False):
    data = studio.get(key, "workflow")["data"]
    from desktop_workflow import strip_guidance
    doc = json.loads(studio.inside(data["path"]).read_text("utf8"))
    strip_guidance(doc)
    graph = canvas_graph(doc) if isinstance(doc.get("nodes"), list) else doc
    info = {"name": data.get("name"), "version": data.get("version"), "sha256": data.get("sha256"),
            "models": {k: {field: value for field, value in n.get("inputs", {}).items()
                           if field.endswith("_name") and isinstance(value, str)}
                       for k, n in graph.items() if "loader" in str(n.get("class_type", "")).lower()},
            "inputs": graph_evidence(graph), "nodes": {k: n.get("class_type") for k, n in graph.items()}}
    if style_context:
        prompts = dict(positive=[], negative=[], otherText=[], models=[], loras=[], triggers=[], settings={})
        read_graph(prompts, graph)
        info["templatePrompts"] = {k: prompts[k] for k in ("positive", "negative", "triggers")}
        family = classify(graph) if find_example else None
        if family:
            from desktop_api import managed
            # Prefer the same settings; wiring alone can also be used by unrelated styles.
            candidates = studio.db.execute(
                "select id,payload from desktop_art where json_extract(payload,'$.fingerprint')=? "
                "and json_array_length(payload,'$.positive')>0 "
                "order by (json_extract(payload,'$.setting')=?) desc, id", (family[0], family[2]))
            for name, raw in candidates:
                try:
                    managed(studio.ROOT / "external_artworks", name)
                except ValueError:
                    continue
                art = json.loads(raw)
                info["libraryExample"] = {"file": name, "positive": art["positive"],
                                          "match": "settings" if art.get("setting") == family[2] else "wiringOnly"}
                break
    return info


def lookup(studio, context, request):
    kind, key = request.get("type"), request.get("id")
    if kind == "attachment":
        attachments = context.get("attachmentIndex", [])
        ordinal = request.get("number")
        image = next((item for item in attachments if item["key"] == key), None)
        if not key and type(ordinal) is int and 1 <= ordinal <= len(attachments):
            image = attachments[ordinal - 1]
        if not image:
            raise ValueError("此對話沒有該附件")
        return {"label":image["label"]}, [image]
    if kind in ("searchReferences", "reference"):
        from desktop_api import managed
        words = str(request.get("query") or "").casefold().split()
        if kind == "searchReferences" and not words:
            raise ValueError("請提供要查詢的檔名或畫面描述")
        rows = studio.db.execute("select id,payload from desktop_art where id=?", (key,)) if kind == "reference" else studio.db.execute("select id,payload from desktop_art order by id")
        matches = []
        for name, raw in rows:
            data = json.loads(raw)
            corpus = " ".join([name, *(data.get("positive") or []), *(data.get("models") or [])]).casefold()
            if kind == "searchReferences" and not all(word in corpus for word in words):
                continue
            try:
                managed(studio.ROOT / "external_artworks", name)
            except ValueError:
                continue
            matches.append((name,data))
            if len(matches) >= 9:
                break
        if len(matches) == 1:
            name, data = matches[0]
            return {"file":name, "positive":data.get("positive"), "negative":data.get("negative"),
                    "models":data.get("models")}, [{"ref":name,"label":"查閱參考作品 " + name}]
        return {"candidates":[name for name,_ in matches[:8]], "more":len(matches)>8}, []
    if kind == "workflow" and key in context.get("workflowCatalog", {}).values():
        info = workflow_info(studio, key)
        try:
            response = requests.get("http://127.0.0.1:8189/object_info", timeout=4)
            response.raise_for_status()
            schema = response.json()
            info["missingNodes"] = sorted(set(info["nodes"].values()) - set(schema))
            choices = []
            for node, fields in info["models"].items():
                required = schema.get(info["nodes"][node], {}).get("input", {}).get("required", {})
                for field, value in fields.items():
                    spec = required.get(field) or []
                    options = spec[0] if spec else None
                    if options == "COMBO" and len(spec) > 1 and isinstance(spec[1], dict):
                        options = spec[1].get("options")
                    if isinstance(options, list):
                        choices.append({"node":node, "field":field, "file":value,
                                        "listed":value.replace(chr(92), "/") in [str(v).replace(chr(92), "/") for v in options]})
            info["catalogMatches"] = choices
            info["availability"] = "exact catalog matches; worker resolves aliases and validates overrides at execution"
        except (requests.RequestException, ValueError):
            info["availability"] = "ComfyUI unavailable; installation unknown"
        return info, []
    for item in context.get("roundIndex", []):
        if kind != "job" or not item.get("job"):
            continue
        if key:
            if item["job"] != key:
                continue
        elif (item.get("round"), item.get("number")) != (request.get("round"), request.get("number")):
            continue
        key = item["job"]
        row = studio.get(key, "job")
        data = row["data"]
        info = {k: data[k] for k in ("baseModel","workflowLabel","mode","seed","steps","cfg","width",
                "height","sampler","scheduler","denoise","loras","reference","outfit","pose","error") if k in data}
        info.update(status=row["status"], round=item["round"], image=item["number"])
        path = studio.inside("jobs/" + key + "/recipe.json")
        if path.is_file():
            saved = json.loads(path.read_text("utf8"))
            graph = saved.get("api", {})
            info["actualVisualReferences"] = saved.get("visualReferences", {})
            info["actualImageInputs"] = graph_evidence(graph)
            info["actualSamplers"] = {k:n["inputs"] for k,n in graph.items() if "sampler" in n.get("class_type","").lower()}
        log = studio.inside("jobs/" + key + "/console.log")
        if data.get("error") and log.is_file():
            with log.open("rb") as stream:
                stream.seek(max(0, log.stat().st_size - 3000))
                info["logTail"] = stream.read().decode("utf8", errors="replace")
        images = []
        original = item.get("original")
        if isinstance(original, dict) and original.get("ref"):
            from desktop_api import managed
            try:
                managed(studio.ROOT / "external_artworks", original["ref"])
                images.append({"ref": original["ref"], "label": f"第{item['round']}輪參考原圖"})
            except ValueError:
                info["originalUnavailable"] = True
        for image_id in data.get("result") or []:
            try:
                art = studio.get(image_id, "image")
                if studio.inside(art["data"]["path"]).is_file():
                    images.append({"id": image_id, "label": f"第{item['round']}輪 第{item['number']}張成品"})
            except (ValueError, OSError):
                continue
        info["outputAvailable"] = any(im.get("id") for im in images)
        return info, images
    raise ValueError("查詢項目不在此對話的工作流或任務清單中")
