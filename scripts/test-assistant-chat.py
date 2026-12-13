"""Isolated regression checks for assistant evidence, replies, and retryable batch submission."""
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from assistant_evidence import graph_evidence
from desktop_api import dispatch
from desktop_assistant import invoke


class Catalog:
    def __init__(self, root):
        self.ROOT = root
        self.db = sqlite3.connect(":memory:")
        from catalog_schema import ensure_schema
        ensure_schema(self.db)
        self.rows = {}

    def inside(self, path):
        return self.ROOT / path

    def get(self, key, kind=None):
        info = self.rows[key]
        assert kind is None or info["kind"] == kind
        return info

    def action(self, op, params, **options):
        assert op == "enqueue"
        cur = self.db.execute("insert into jobs values(?)", (json.dumps(params),))
        return str(cur.lastrowid)


class CollaborationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.studio = Catalog(Path(tmp.name))
        self.addCleanup(self.studio.db.close)
        self.studio.db.execute("create table jobs(params text)")
        self.graph = {
            "1": {"class_type":"LoadImage","inputs":{"image":"source.png"}},
            "2": {"class_type":"LoadImage","inputs":{"image":"unconnected.png"}},
            "3": {"class_type":"KSampler","inputs":{"latent_image":["1",0],"seed":35}},
            "4": {"class_type":"SaveImage","inputs":{"images":["3",0]}},
        }

    def test_connected_inputs_on_saved_path(self):
        inputs = graph_evidence(self.graph)
        self.assertEqual([x["toSamplers"] for x in inputs], [["3"], []])
        self.assertFalse(inputs[1]["toSavedOutput"])
        self.graph["9"] = {"class_type":"KSampler","inputs":{"latent_image":["2",0]}}
        self.assertEqual(graph_evidence(self.graph)[1]["toSamplers"], [])

    def test_both_providers_answer_and_inspect_finished_job(self):
        studio = self.studio
        source = studio.ROOT / "external_artworks/ref.jpg"
        source.parent.mkdir()
        Image.new("RGB",(30,20),"blue").save(source)
        Image.new("RGB",(30,20),"green").save(studio.ROOT / "out.jpg")
        studio.rows.update(job={"kind":"job","status":"completed","data":{"result":["out"]}},
                           out={"kind":"image","data":{"path":"out.jpg"}})
        jobdir = studio.ROOT / "jobs/job"
        jobdir.mkdir(parents=True)
        (jobdir / "recipe.json").write_text(json.dumps({"api":self.graph}), encoding="utf8")
        for provider in ("codex","claude"):
            payload = {"op":"assistant","assistant":{"id":provider,"via":"cli"},
                       "context":{"protocol":"studio-chat-v1","roundIndex":[{"job":"job","round":2,"number":1,
                                 "original":{"ref":"ref.jpg"}}]}}
            def adapter(cfg, model, effort, text, images, server):
                context = json.loads(text.splitlines()[-1])
                if not context.get("lookupComplete"):
                    return json.dumps({"kind":"lookup","queries":[{"type":"job","round":2,"number":1}]})
                self.assertEqual(len(images), 2)
                evidence = context["evidence"][0]["result"]
                self.assertEqual(evidence["actualSamplers"]["3"]["seed"], 35)
                self.assertTrue(evidence["outputAvailable"])
                return json.dumps({"kind":"answer","note":"Checked output","brief":"keep framing"})
            with patch("desktop_assistant.run_provider", side_effect=adapter):
                self.assertEqual(invoke(payload, studio)["kind"],"answer")

    def test_swap_uses_selected_library_image(self):
        for key, color in [("source", "white"), ("outfit", "blue")]:
            path = self.studio.ROOT / (key + ".png")
            Image.new("RGB", (8, 8), color).save(path)
            self.studio.rows[key] = {"kind":"reference", "data":{"path":path.name}}
        payload = {"op":"assistant", "assistant":{"id":"codex","via":"cli"},
                   "context":{"protocol":"studio-chat-v1","characterSwap":{"wardrobe":"gallery","outfitImageId":"outfit"}},
                   "images":[{"id":"source","label":"原圖"},{"id":"outfit","label":"服裝庫參考"}]}
        with patch("desktop_assistant.run_provider", return_value='{"kind":"answer","note":"ok"}') as cli:
            invoke(payload, self.studio)
            request, media = cli.call_args.args[3:5]
            self.assertEqual(json.loads(request.splitlines()[-1])["imageOrder"], ["原圖", "服裝庫參考"])
            self.assertEqual(len(media), 2)
            (self.studio.ROOT / "outfit.png").unlink()
            with self.assertRaisesRegex(ValueError, "服裝庫圖片已無法讀取"):
                invoke(payload, self.studio)
            self.assertEqual(cli.call_count, 1)

    def test_single_pass_and_task_specific_context(self):
        from assistant_context import compact_context, dedupe_prompts, turn_topics
        image = self.studio.ROOT / "image.png"
        Image.new("RGB", (8, 8), "blue").save(image)
        for key in ("main", "pose", "marked"):
            self.studio.rows[key] = {"kind":"reference", "data":{"path": "image.png"}}
        prompt = "portrait lit by the open window, " * 120
        source = {"id":"art", "positive":[prompt], "negative":[]}
        ctx = {"protocol":"studio-chat-v1", "message":"把光線調暖", "current":{"positive":prompt},
               "originalArtwork":source, "referenceArtwork":source, "latestPlan":{"positive":prompt},
               "availableLoras":[{"file":"installed.safetensors"}], "turnAttachments":[]}
        media = [{"id":"main","label":"風格／參考原圖"},{"id":"pose","label":"姿勢參考"}]
        direction = {"preserved":"姿勢", "changed":"光影", "expanded":"色溫"}
        for provider in ("claude","codex"):
            request = {"op":"assistant","assistant":{"id":provider,"via":"cli"},"context":ctx,"images":media}
            with patch("desktop_assistant.run_provider", return_value=json.dumps(
                {"kind":"plan","positive":"warm rim light","direction":direction})) as cli:
                self.assertEqual(invoke(request,self.studio)["direction"], direction)
                cli.assert_called_once()
                body = json.loads(cli.call_args.args[3].splitlines()[-1])
                self.assertNotIn("availableLoras", body)
                self.assertNotIn("originalArtwork", body)
                self.assertEqual(body["imageOrder"], ["風格／參考原圖"])
                self.assertEqual(body["latestPlan"]["positive"], {"sameAs":"current.positive"})
            inventory = dict(ctx, message="列出已安裝的 LoRA")
            with patch("desktop_assistant.run_provider", return_value='{"kind":"answer","note":"ok"}') as cli:
                invoke(dict(request, context=inventory),self.studio)
                body = json.loads(cli.call_args.args[3].splitlines()[-1])
                self.assertEqual(body["availableLoras"],ctx["availableLoras"])
                self.assertNotIn("positive",body["current"])
                self.assertEqual(cli.call_args.args[4],[])
            marked = {"id":"marked","label":"修改位置標記"}
            with patch("desktop_assistant.run_provider", return_value='{"kind":"answer","note":"ok"}') as cli:
                invoke(dict(request,context=dict(ctx,turnAttachments=[marked])),self.studio)
                self.assertIn(marked["label"],json.loads(cli.call_args.args[3].splitlines()[-1])["imageOrder"])
        styled = dict(ctx,message="沿用原圖風格")
        view = dedupe_prompts(compact_context(styled,turn_topics(styled)))
        self.assertEqual(view["referenceArtwork"],{"sameAs":"originalArtwork"})
        self.assertEqual(view["originalArtwork"]["positive"],{"sameAs":"current.positive"})

    def test_missing_context_can_be_requested_without_sending_catalog_on_every_turn(self):
        payload = {"op":"assistant","assistant":{"id":"claude","via":"cli"},
                   "context":{"protocol":"studio-chat-v1","message":"那個適合嗎","availableLoras":[{"file":"sample"}]}}
        with patch("desktop_assistant.run_provider", side_effect=[
                '{"kind":"lookup","queries":[{"type":"context","id":"loras"}]}',
                '{"kind":"answer","note":"ok"}']) as cli:
            invoke(payload,self.studio)
        first, follow = [json.loads(call.args[3].splitlines()[-1]) for call in cli.call_args_list]
        self.assertNotIn("availableLoras", first)
        self.assertEqual(follow["evidence"][0]["result"]["availableLoras"],[{"file":"sample"}])

    def test_both_assistants_review_source_instead_of_reusing_sparse_previous_plan(self):
        source = {"id":"original.png","positive":"printed postcard, narrow white border"}
        draft = {"kind":"plan","positive":"beach walk","negative":"postcard border","params":{"seed":42}}
        revised = {"decision":"revise","positive":"The tide curves into a printed postcard. A walker overlaps its lower border.",
                   "negative":"", "note":"沿用原稿白框", "direction":{"preserved":"明信片白框","changed":"沿海散步","expanded":"潮線引導視線"}}
        for provider in ("codex","claude"):
            payload = {"op":"assistant","assistant":{"id":provider,"via":"cli"},
                       "context":{"protocol":"studio-chat-v1","deepReview":True,"originalArtwork":source,
                                  "latestPlan":{"positive":"train carriage"},"message":"用原稿風格畫海邊散步"}}
            with patch("desktop_assistant.run_provider", side_effect=[json.dumps(draft),json.dumps(revised)]) as cli:
                result = invoke(payload, self.studio)
            audit = json.loads(cli.call_args.args[3].splitlines()[-1])
            self.assertEqual((audit["draft"],audit["originalArtwork"]),(draft,source))
            self.assertEqual(audit["latestPlan"]["positive"],"train carriage")
            self.assertEqual((result["positive"],result["negative"],result["direction"]),
                             (revised["positive"],"",revised["direction"]))
            self.assertEqual(result["params"],{"seed":42})
            with patch("desktop_assistant.run_provider",side_effect=[json.dumps(draft),'{"decision":"accept"}']):
                with self.assertRaises(ValueError):
                    invoke(payload,self.studio)

    def test_reference_discussion_can_clarify_or_offer_reviewed_plan(self):
        answer = json.dumps({"kind":"answer","note":"你想換成什麼場景？"})
        plan = json.dumps({"kind":"plan","positive":"A traveler walks along the beach at dusk.","note":"側面取景，斜陽映在濕沙上。"})
        review = json.dumps({"decision":"accept","direction":{"preserved":"水彩","changed":"海灘","expanded":"濕沙反光"}})
        for provider in ("codex", "claude"):
            payload = {"op":"assistant","assistant":{"id":provider,"via":"cli"},
                       "context":{"protocol":"studio-chat-v1","deepReview":True,"referenceDiscussion":{"preset":"camera","stage":"discuss"}}}
            with patch("desktop_assistant.run_provider", return_value=answer) as cli:
                self.assertEqual(invoke(payload, self.studio)["kind"], "answer")
                self.assertIn("camera position", cli.call_args.args[3])
            payload["context"]["message"] = "旅人在海灘散步"
            with patch("desktop_assistant.run_provider", side_effect=[plan, review]):
                self.assertEqual(invoke(payload, self.studio)["kind"], "plan")

    def test_delegation_retries_a_question_and_reviews_the_plan(self):
        payload = {"op":"assistant","assistant":{"id":"claude","via":"cli"},
                   "context":{"protocol":"studio-chat-v1","delegatePlan":True,"deepReview":True,"brief":"車站"}}
        question = json.dumps({"kind":"answer","note":"要選哪個鏡位？"})
        plan = json.dumps({"kind":"plan","positive":"A low angle view of a station."})
        review = json.dumps({"decision":"accept","direction":{"preserved":"車站","changed":"機位","expanded":"側逆光"}})
        with patch("desktop_assistant.run_provider", side_effect=[question,plan,review]) as cli:
            self.assertEqual(invoke(payload, self.studio)["kind"], "plan")
            self.assertEqual(cli.call_count, 3)
        with patch("desktop_assistant.run_provider", side_effect=[question,question]):
            with self.assertRaisesRegex(ValueError, "未依委託提供方案卡"):
                invoke(payload, self.studio)

    def collaborate(self, replies, **context):
        payload = {"op":"assistant","assistant":{"id":"claude","via":"cli"},
                   "context":{"protocol":"studio-chat-v1","message":"畫一張海邊","baseModel":"anima", **context},
                   "images":context.pop("images", [])}
        payload["context"].pop("images", None)
        with patch("desktop_assistant.run_provider", side_effect=[json.dumps(r) for r in replies]) as cli:
            result = invoke(payload, self.studio)
        return result, [call.args[3] for call in cli.call_args_list]

    def test_model_capability_and_purpose_reach_the_assistant(self):
        purpose = {"intent":"on-image","mode":"img2img","fidelity":"pixel","denoise":0.4}
        result, sent = self.collaborate([{"kind":"plan","positive":"a quiet shore"}], purpose=purpose)
        body = json.loads(sent[0].splitlines()[-1])
        self.assertEqual(body["purpose"], purpose)
        capability = body["capability"]
        self.assertEqual(capability["modes"]["img2img"]["requires"], ["source image"])
        self.assertEqual(capability["modes"]["reference"]["requires"], ["character image"])
        self.assertEqual(capability["ranges"]["width"], [128, 1536])
        self.assertFalse(capability["textOnly"])
        self.assertEqual(capability["promptStyle"]["prefix"], "masterpiece, best quality, score_7, safe, ")
        self.assertIn("Krea 2 Turbo", capability["otherModels"])
        self.assertIn("A text-only model cannot take any image input", sent[0])
        # a plan without the three card rows is still a plan when deep review is off
        self.assertEqual((result["kind"], result["direction"], result["reissued"]), ("plan", None, False))
        result, sent = self.collaborate([{"kind":"plan","positive":"a quiet shore","negative":"legacy"}], baseModel="krea2-turbo")
        self.assertEqual(result["negative"], "")
        krea = json.loads(sent[0].splitlines()[-1])["capability"]
        self.assertFalse(krea["textOnly"])
        self.assertEqual(krea["modes"]["img2img"]["requires"], ["source image"])
        self.assertEqual(krea["negativePrompt"], "not used")
        self.assertEqual(krea["promptStyle"]["negativeDefault"], "")
        _, sent = self.collaborate([{"kind":"plan","positive":"a quiet shore"}], baseModel="krea2-turbo", current={"cfg":3})
        self.assertEqual(json.loads(sent[0].splitlines()[-1])["capability"]["negativePrompt"], "used")
        # without a model the request is unchanged: no capability, no extra rules
        _, plain = self.collaborate([{"kind":"answer","note":"ok"}], baseModel=None)
        self.assertNotIn("capability", json.loads(plain[0].splitlines()[-1]))
        self.assertNotIn("text-only model", plain[0])

    def test_edit_plan_keeps_the_selected_workflow(self):
        for change in ({"builtin": "anima:img2img"}, {"workflowId": "other-version"}):
            result, _ = self.collaborate([dict(kind="plan", positive="edited scene", **change)],
                                         baseModel="krea2-turbo", purpose={"intent": "edit", "mode": "img2img"})
            self.assertIsNone(result["builtin"])
            self.assertIsNone(result["workflowId"])

    def test_out_of_range_params_are_requested_again_once(self):
        wild = {"kind":"plan","positive":"a quiet shore","params":{"steps":999,"width":4096,"denoise":0.3}}
        fixed = {"kind":"plan","positive":"a quiet shore, low sun","params":{"steps":40,"width":1024,"denoise":0.3}}
        result, sent = self.collaborate([wild, fixed])
        self.assertEqual(len(sent), 2)
        self.assertIn("steps=999 (allowed 1 to 150, whole numbers)", sent[1])
        self.assertIn("width=4096 (allowed 128 to 1536, whole numbers)", sent[1])
        self.assertNotIn("denoise=", sent[1].split("These params are outside")[1].splitlines()[0])
        self.assertEqual((result["params"], result["positive"], result["reissued"]), (fixed["params"], fixed["positive"], True))
        # still out of range after one retry: no third call, the plan card will flag it
        result, sent = self.collaborate([wild, wild])
        self.assertEqual((len(sent), result["params"]["steps"], result["reissued"]), (2, 999, True))
        # valid params are not questioned
        _, sent = self.collaborate([fixed])
        self.assertEqual(len(sent), 1)

    def test_second_lookup_is_answered_from_available_evidence(self):
        lookup = {"kind":"lookup","queries":[{"type":"context","id":"loras"}]}
        result, sent = self.collaborate([lookup, lookup, {"kind":"answer","note":"用現有資料回答"}], availableLoras=[])
        self.assertEqual((result["kind"], len(sent)), ("answer", 3))
        self.assertIn("Evidence lookup is finished for this turn", sent[2])
        with self.assertRaisesRegex(ValueError, "未回傳討論或生成方案"):
            self.collaborate([lookup, lookup, lookup], availableLoras=[])

    def test_plan_inputs_and_intent_are_validated(self):
        self.studio.rows["main"] = {"kind":"reference", "data":{"path":"missing.png"}}
        images = [{"id":"main","label":"風格／參考原圖"}]
        plan = {"kind":"plan","positive":"a quiet shore","inputs":{"source":"風格／參考原圖"},"intent":"on-image"}
        result, _ = self.collaborate([plan], images=images)
        self.assertEqual((result["inputs"], result["intent"]), ({"source":"風格／參考原圖"}, "on-image"))
        result, _ = self.collaborate([dict(plan, inputs={"source":"不存在的圖"}, intent="whatever")], images=images)
        self.assertEqual((result["inputs"], result["intent"]), ({}, None))

    def test_search_and_reopen_indexed_reference(self):
        from assistant_evidence import lookup
        studio = self.studio
        for name in ("a.png","b.png"):
            studio.db.execute("insert into desktop_art(id,payload) values(?,?)",
                              (name,json.dumps({"positive":["railway station"]})))
        folder = studio.ROOT / "external_artworks"
        folder.mkdir()
        Image.new("RGB",(32,32),"white").save(folder / "a.png")
        result, images = lookup(studio,{},{"type":"searchReferences","query":"railway"})
        self.assertEqual(result["file"],"a.png")
        self.assertEqual(images[0]["ref"],"a.png")
        with self.assertRaises(ValueError):
            lookup(studio,{},{"type":"attachment","id":"unlisted"})
        index = {"attachmentIndex":[{"key":"user-0","label":"marked","id":"image"}]}
        _, media = lookup(studio,index,{"type":"attachment","number":1})
        self.assertEqual(media[0]["id"],"image")
        with self.assertRaises(ValueError):
            lookup(studio,index,{"type":"attachment","id":"unknown","number":1})

    def test_same_workflow_example_prefers_matching_settings_and_existing_file(self):
        from assistant_evidence import workflow_info
        from artwork_groups import classify
        self.graph["5"] = {"class_type":"CLIPTextEncode","inputs":{"text":"print texture"}}
        self.graph["3"]["inputs"]["positive"] = ["5",0]
        studio = self.studio
        studio.rows["wf"] = {"kind":"workflow","data":{"path":"workflow.json"}}
        (studio.ROOT / "workflow.json").write_text(json.dumps(self.graph))
        family, _, setting, _ = classify(self.graph)
        folder = studio.ROOT / "external_artworks"
        folder.mkdir()
        for name, match in (("missing.png",setting),("sample.png",setting),("other.png","different")):
            studio.db.execute("insert into desktop_art(id,payload) values(?,?)",(name,json.dumps(
                {"positive":["reference prompt"],"fingerprint":family,"setting":match})))
            if name != "missing.png":
                Image.new("RGB",(8,8)).save(folder/name)
        def info():
            return workflow_info(studio,"wf",style_context=True,find_example=True)
        self.assertEqual(info()["templatePrompts"]["positive"], ["print texture"])
        self.assertEqual(info()["libraryExample"]["file"],"sample.png")
        (folder/"sample.png").unlink()
        self.assertEqual(info()["libraryExample"]["match"],"wiringOnly")

    def test_queue_receipt_is_atomic_and_repeatable(self):
        payload = {"op":"queueRound","session":"session-A","character":"char","submissionId":"click-1",
                   "items":[{"seed":12},{"seed":13}]}
        self.assertEqual(dispatch(payload,self.studio), ["1","2"])
        self.assertEqual(dispatch(payload,self.studio), ["1","2"])
        with self.assertRaises(ValueError):
            dispatch(dict(payload,items=[{"seed":14}]),self.studio)
        self.assertEqual(self.studio.db.execute("select count(*) from jobs").fetchone()[0],2)

    def test_gemini_cli_uses_antigravity_stream_json_and_options(self):
        import subprocess
        from desktop_assistant import assistant_options, cli_command, run_provider

        agy = self.studio.ROOT / "agy/bin/agy.exe"
        agy.parent.mkdir(parents=True)
        agy.write_bytes(b"")
        with patch.dict("os.environ", {"LOCALAPPDATA": str(self.studio.ROOT)}), patch("shutil.which", return_value=None):
            self.assertEqual(cli_command("gemini", "agy", self.studio.ROOT), [str(agy)])
            self.assertEqual(cli_command("gemini", "gemini", self.studio.ROOT), [str(agy)])
            self.assertEqual(cli_command("gemini", str(agy), self.studio.ROOT), [str(agy)])
        with self.assertRaises(ValueError):
            cli_command("gemini", "C:/nonexistent/gemini.exe", self.studio.ROOT)

        self.assertEqual(assistant_options({"id": "gemini", "via": "cli", "model": "gemini-4-neon", "effort": "xhigh"}), ("gemini-4-neon", "xhigh"))
        with self.assertRaises(ValueError):
            assistant_options({"id": "gemini", "via": "api", "model": "gemini-2.5-flash", "effort": "xhigh"})

        captured = {}
        def fake_run(args, input, cwd, env, encoding, errors, capture_output, timeout, creationflags):
            captured["args"] = args
            captured["input"] = input
            captured["files"] = sorted(p.name for p in Path(cwd).iterdir())
            out = "\n".join([
                json.dumps({"event": "init", "init": {"model": "gemini-4-neon"}}),
                json.dumps({"event": "result", "result": {"status": "SUCCESS", "response": '{"kind":"answer","note":"ok"}'}}),
            ])
            return subprocess.CompletedProcess(args, 0, stdout=out, stderr="")

        with patch("desktop_assistant.cli_command", return_value=[str(agy)]), patch("subprocess.run", side_effect=fake_run):
            reply = run_provider({"id": "gemini", "via": "cli", "target": "agy"}, "gemini-4-neon-high", "xhigh", "hello", [b"imgbytes"], self.studio)
        self.assertEqual(reply, '{"kind":"answer","note":"ok"}')
        self.assertIn("--input-format", captured["args"])
        self.assertIn("stream-json", captured["args"])
        self.assertIn("--disable-slash-commands", captured["args"])
        idx = captured["args"].index("--model")
        self.assertEqual(captured["args"][idx + 1], "gemini-4-neon")
        eidx = captured["args"].index("--effort")
        self.assertEqual(captured["args"][eidx + 1], "xhigh")
        self.assertEqual(captured["files"], ["ref0.jpg"])
        sent = json.loads(captured["input"])
        self.assertEqual(sent["event"], "user")
        self.assertIn("ref0.jpg", sent["message"]["content"])
        self.assertIn("read_file", sent["message"]["content"])

        # Orchestrator omits --effort even when effort is passed
        with patch("desktop_assistant.cli_command", return_value=[str(agy)]), patch("subprocess.run", side_effect=fake_run):
            run_provider({"id": "gemini", "via": "cli", "target": "agy"}, "gemini-pro-orchestrator-neon", "high", "hello", [], self.studio)
        self.assertNotIn("--effort", captured["args"])

        # Auth error from stream-json result envelope
        def fake_auth_error(args, **kwargs):
            out = json.dumps({"event": "result", "result": {"status": "ERROR", "error": "authentication required"}})
            return subprocess.CompletedProcess(args, 1, stdout=out, stderr="")
        with patch("desktop_assistant.cli_command", return_value=[str(agy)]), patch("subprocess.run", side_effect=fake_auth_error):
            with self.assertRaisesRegex(ValueError, "尚未通過帳戶驗證"):
                run_provider({"id": "gemini", "via": "cli", "target": "agy"}, "gemini-4-neon", "low", "hi", [], self.studio)


if __name__ == "__main__":
    unittest.main()
