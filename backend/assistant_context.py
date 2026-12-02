"""Select what the provider sees. Studio retains the full context for validated lookups."""
import re


def pick(data, *keys):
    return {key: data[key] for key in keys if key in data and data[key] not in (None, "", [], {})}


def turn_topics(ctx):
    message = ctx.get("message", "")
    history = [i.get("text", "") for i in ctx.get("history", []) if i.get("kind") == "user"]
    if history and history[-1] == message:
        history.pop()
    if history and (ctx.get("delegatePlan") or re.fullmatch(r"\s*(好[的啊]?|對|繼續|可以|是|就這樣|ok|yes|sure|continue|はい|[1-9])\s*[。.!！]?", message, re.I)):
        message = history[-1] + "\n" + message
    def matches(pattern):
        return bool(re.search(pattern, message, re.I))
    return {
        "loras": matches(r"lo[ -]?ra|低秩|權重檔|权重文件|觸發詞|触发词|trigger word|safetensors"),
        "workflows": matches(r"工作流|工作流程|workflow|ワークフロー|節點|节点|node|圖生圖|图生图|img2img"),
        "source": bool(ctx.get("referenceDiscussion") or ctx.get("characterSwap")) or matches(
            r"原圖|原图|原稿|參考|参考|風格|风格|構圖|构图|original|reference|composition|style|比較|对比|對比|compare"),
        "pose": matches(r"姿勢|姿势|動作|动作|pose|gesture|ポーズ"),
        "outfit": matches(r"衣|穿|服裝|服装|outfit|costume|wardrobe|服飾"),
        "character": matches(r"角色|人物|長相|长相|外觀|外观|character|portrait|顔"),
        "results": bool(ctx.get("reviewRound")) or matches(r"第.{0,8}[輪轮張张]|成品|結果|结果|任務|任务|\b(rounds?|results?|jobs?)\b"),
        "attachments": matches(r"附件|貼的|传的|上傳|上传|attach|上[一兩两]張|earlier image|previous upload"),
        "inventory": matches(r"清單|清单|列出|已安裝哪些|有哪些已安裝|list.*installed|which.*installed")
                     and not matches(r"推薦|推荐|適合|适合|生成|畫面|画面|recommend|suggest|for this"),
    }


def turn_images(ctx, images, topics):
    if ctx.get("characterSwap"):
        return images
    # New clients explicitly identify this turn's uploads. Older clients have attach + labels.
    labels = {a.get("label") for a in ctx.get("attach", [])}
    uploads = ctx.get("turnAttachments")
    if uploads is None:
        uploads = [im for im in images if im.get("label") in labels or "修改位置標記" in im.get("label", "")]
    selected = list(uploads)
    first = not ctx.get("latestPlan") and sum(i.get("kind")=="user" for i in ctx.get("history", [])) <= 1
    for im in images:
        label = im.get("label", "")
        if topics["loras"] and not any(topics[k] for k in ("source", "pose", "outfit", "character", "results")):
            continue
        if topics["results"] and ctx.get("reviewRound"):
            continue  # Saved output and its original come from the verified job lookup.
        if first or (label in ("風格／參考原圖", "來源圖") and (topics["source"] or not selected)):
            selected.append(im)
        elif (topics["source"] or ctx.get("deepReview")) and label in ("該方案的參考原圖", "對話帶入的原稿", "風格／參考原圖"):
            selected.append(im)
        elif ((topics["pose"] and label == "姿勢參考") or (topics["outfit"] and label == "服裝參考")
              or (topics["character"] and label == "角色參考")):
            selected.append(im)
    return selected


def material(ctx, section):
    if section == "loras":
        return {"availableLoras": ctx.get("availableLoras", [])}
    if section == "workflows":
        return pick(ctx, "workflowCatalog", "builtinCatalog", "selectedGraph")
    if section == "sources":
        return pick(ctx, "originalArtwork", "referenceArtwork", "initialRecipe", "selectedGraph")
    if section == "versions":
        return pick(ctx, "previous", "latestPlan", "initialRecipe")
    if section == "indices":
        return {"roundIndex": [pick(v, "round", "number", "job", "status") for v in ctx.get("roundIndex", [])],
                "attachmentIndex": [pick(v, "key", "label") for v in ctx.get("attachmentIndex", [])]}
    raise ValueError("未知的對話資料分類")


def compact_context(ctx, topics):
    out = pick(ctx, "message", "brief", "workflow", "selectedWorkflow", "characterSwap",
               "referenceDiscussion", "generationInputs", "intent", "reviewRound", "delegatePlan", "purpose")
    current = ctx.get("current") or {}
    inventory = topics["inventory"] and topics["loras"] and not ctx.get("delegatePlan") and not ctx.get("characterSwap")
    out["current"] = pick(current, "model", "mode", "positive", "negative", "usesNegative", "width", "height",
                          "steps", "cfg", "seed", "sampler", "scheduler", "loras")
    if inventory:
        out["current"] = pick(current, "model", "mode", "loras")
    if topics["loras"]:
        out.update(material(ctx, "loras"))
        out["current"]["loraStack"] = [pick(l, "name", "weight", "clip", "on") for l in current.get("loraStack", [])]
    latest = ctx.get("latestPlan") or {}
    if latest and not inventory:
        out["latestPlan"] = pick(latest, "version", "positive", "negative", "note", "wardrobe")
    char = ctx.get("character") or {}
    if char and not inventory:
        out["character"] = pick(char, "name", "game", "trigger", "corePrompt", "negative", "bodyPromptPosition")
        out["character"]["appearance"] = {k: v for k,v in (char.get("appearance") or {}).items() if v}
    cast = [c for c in ctx.get("cast") or [] if isinstance(c, dict) and c.get("name")]
    if cast and not inventory:
        # 多人場景：所有出場角色地位相同，沒有主角；關係與構圖由使用者的描述決定
        everyone = ([char] if char else []) + cast
        out.pop("character", None)
        out["characters"] = [dict(pick(c, "name", "game", "trigger", "corePrompt", "negative", "bodyPromptPosition"),
                                  appearance={k: v for k, v in (c.get("appearance") or {}).items() if v})
                             for c in everyone[:6]]
    items = list(ctx.get("history", []))
    if items and items[-1].get("kind") == "user" and items[-1].get("text") == ctx.get("message"):
        out.update(pick(items.pop(), "target", "chips"))
    out["history"] = [pick(item, "kind", "text", "chips", "target", "round", "version", "note", "value")
                      for item in items[-(8 if ctx.get("brief") else 24):]]
    feedback = ctx.get("feedback")
    if feedback:
        out["feedback"] = pick(feedback, "note", "reasons")
    source = not inventory and (topics["source"] or ctx.get("deepReview") or (not latest and not topics["loras"]))
    if source:
        out.update(pick(ctx, "originalArtwork", "referenceArtwork"))
        if not current.get("positive") and not latest:
            out.update(pick(ctx, "initialRecipe"))
    if topics["workflows"]:
        out.update(material(ctx, "workflows"))
    elif (graph := ctx.get("selectedGraph")):
        out["selectedGraph"] = pick(graph, "name", "inputs", "error")
        if source:
            out["selectedGraph"].update(pick(graph, "templatePrompts", "libraryExample"))
    if topics["results"] or topics["attachments"]:
        indices = material(ctx, "indices")
        if topics["results"]:
            out["roundIndex"] = indices["roundIndex"]
        if topics["attachments"]:
            out["attachmentIndex"] = indices["attachmentIndex"]
    return out


def dedupe_prompts(payload):
    """Keep each long prompt once in the provider JSON; retain explicit field aliases."""
    known = {}
    def visit(value, path):
        if isinstance(value, list):
            return [visit(item, f"{path}[{index}]") for index, item in enumerate(value)]
        if not isinstance(value, dict):
            return value
        result = {}
        for key, item in value.items():
            name = f"{path}.{key}" if path else key
            if key in ("positive", "negative") and isinstance(item, (list, str)):
                text = ", ".join(item) if isinstance(item,list) and all(isinstance(x,str) for x in item) else item
                if isinstance(text,str) and len(text) >= 80:
                    normalized = tuple(x.strip() for x in re.split(r"[,\n]", text) if x.strip())
                    if normalized in known:
                        result[key] = {"sameAs":known[normalized]}
                        continue
                    known[normalized] = name
            result[key] = visit(item, name)
        return result
    output = dict(payload)
    if output.get("originalArtwork") and output["originalArtwork"] == output.get("referenceArtwork"):
        output["referenceArtwork"] = {"sameAs":"originalArtwork"}
    return visit(output, "")
