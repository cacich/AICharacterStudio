"""Exercise both built interfaces with real catalog transactions in a disposable workspace."""
import argparse
import json
import mimetypes
import os
from pathlib import Path
import re
import shutil
import socket
import sqlite3
from types import SimpleNamespace
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import sys
import tempfile
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EDGE = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft/Edge/Application/msedge.exe"


def native_check(root, pw, handle, studio, image_id, deletions):
    # Keep both the application's port and WebView2 profile separate from the installed workstation.
    lock = threading.Lock()

    class Bootstrap(BaseHTTPRequestHandler):
        def serve(self):
            if self.path == "/api/status":
                return self.fulfill(json={"service":"AICharacterStudio"})
            if self.path == "/events":
                return self.fulfill(status=404)
            length = int(self.headers.get("Content-Length", 0))
            payload = json.loads(self.rfile.read(length)) if length else None
            self.request_info = SimpleNamespace(url=self.path, method=self.command, post_data_json=payload)
            with lock:
                handle(SimpleNamespace(request=self.request_info, fulfill=self.fulfill))

        do_GET = do_POST = serve

        def fulfill(self, **response):
            if "path" in response:
                data = Path(response["path"]).read_bytes()
            elif "json" in response:
                data = json.dumps(response["json"]).encode()
                response["content_type"] = "application/json"
            else:
                data = response.get("body", "").encode()
            self.send_response(response.get("status", 200))
            self.send_header("Content-Type",response.get("content_type","text/plain"))
            self.send_header("Content-Length",str(len(data)))
            self.end_headers()
            try:
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass

        def log_message(self, *_):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Bootstrap) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        port = server.server_port
        host = root / "host"
        host.mkdir()
        for path in (ROOT / "desktop/host").iterdir():
            if path.is_file():
                shutil.copy(path, host)
        program = host / "Program.cs"
        program.write_text(program.read_text(encoding="utf8").replace("8190", str(port)), encoding="utf8")
        packages = str(ROOT / "desktop/packages")
        subprocess.run(["dotnet","restore","Studio.csproj","--packages",packages,"--source",packages],cwd=host,check=True)
        subprocess.run(["dotnet","build","Studio.csproj","--no-restore","-c","Release"],cwd=host,check=True)
        with socket.socket() as port_socket:
            port_socket.bind(("127.0.0.1",0))
            debugger = port_socket.getsockname()[1]
        env = dict(os.environ,WEBVIEW2_USER_DATA_FOLDER=str(root/"browser-profile"),
                   WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=f"--remote-debugging-port={debugger}")
        executable = next((host/"bin/Release").rglob("AI Image Studio.exe"))
        (executable.parent / "web").mkdir(exist_ok=True)
        process=subprocess.Popen([str(executable)],env=env)
        bar = None
        try:
            for attempt in range(80):
                try:
                    with socket.create_connection(("127.0.0.1",debugger),timeout=.2):
                        break
                except OSError:
                    if process.poll() is not None: raise RuntimeError("test host exited")
                    time.sleep(.25)
            browser=pw.chromium.connect_over_cdp(f"http://127.0.0.1:{debugger}")
            ctx=browser.contexts[0]
            ctx.set_default_timeout(10000)
            url=f"http://127.0.0.1:{port}/desktop/"
            deadline=time.monotonic()+20
            while not any(page.url.startswith(url) for page in ctx.pages):
                if time.monotonic()>=deadline:
                    raise RuntimeError(f"native host did not navigate: {[p.url for p in ctx.pages]}")
                if ctx.pages: ctx.pages[0].wait_for_timeout(100)
                else: ctx.wait_for_event("page")
            a=next(page for page in ctx.pages if page.url.startswith(url))
            from native_title_bar import NativeTitleBar
            bar = NativeTitleBar(process.pid)
            # Releasing outside the menu cancels the first press. The next click must open it once.
            bar.click(0, release_outside=True)
            bar.check_window_buttons()
            bar.click(0)
            expect(a.get_by_role("dialog", name="工作室導覽")).to_be_visible()
            bar.click(0)
            expect(a.locator("studio-desktop-nav")).to_have_count(0)
            eye = a.get_by_role("button", name="隱藏首頁介面", exact=False)
            eye.click()
            initial_size = a.evaluate("[innerWidth,innerHeight]")
            a.keyboard.press("F11")
            a.wait_for_function("() => Math.abs(innerWidth-screen.width)<=1 && Math.abs(innerHeight-screen.height)<=1")
            a.keyboard.press("F11")
            a.wait_for_function("size => innerWidth===size[0] && innerHeight===size[1]", arg=initial_size)
            expect(a.get_by_role("button", name="顯示首頁介面", exact=True)).to_be_focused()
            a.keyboard.press("Escape")
            expect(eye).to_be_focused()
            bar.check_window_buttons()
            print("PASS native F11 fills the display and restores the original viewport during background viewing")
            a.evaluate("location.hash='/assets/outputs'")
            tile=a.locator(".otile").first
            expect(tile).to_be_visible()
            with ctx.expect_page(timeout=10000) as created:
                bar.click(-4)
            b=created.value
            b.wait_for_url("**/desktop/**")
            b.evaluate("location.hash='/assets/outputs'")
            bt=b.locator(".otile").first
            bt.hover()
            bt.locator("button.is-trash").click()
            b.locator(".abar__go").click()
            bar.click(1)
            a.wait_for_function("() => !document.hidden")
            expect(tile).to_have_class(re.compile("is-trash"))
            tile.hover()
            tile.locator("button.is-keep").click()
            expect(tile).to_have_class(re.compile("is-keep"))
            bar.click(3)
            b.wait_for_function("() => !document.hidden")
            with b.expect_response(lambda response: urlsplit(response.url).path == "/api/deleteImages") as deletion:
                b.locator(".acf__go").click()
            assert deletion.value.ok, deletion.value.text()
            expect(bt).to_have_class(re.compile("is-keep"))
            assert deletions==[0] and studio.get(image_id)["data"]["cull"]=="keep", deletions
            with pw.chromium.launch(executable_path=EDGE,headless=True) as edge:
                web=edge.new_page()
                web.goto(f"http://127.0.0.1:{port}/#/projects")
                name=web.get_by_label("角色名稱",exact=True)
                expect(name).to_have_value("Before")
                name.fill("Separate browser")
                web.get_by_role("button",name="儲存角色").click()
                b.evaluate("location.hash='/characters'")
                expect(b.get_by_text("Separate browser",exact=True).first).to_be_visible(timeout=20000)
                web.evaluate("location.hash='/gallery'")
                web.locator(f'input[value="{image_id}"]').check()
                b.evaluate("location.hash='/assets/outputs'")
                bt.hover()
                bt.locator("button.is-star").click()
                expect(web.get_by_label("收藏",exact=True).last).to_be_checked(timeout=20000)
            print("PASS native WebView2 and independent browser synchronize in both directions")
            print("PASS native WebView2 tabs: switch away from confirmation, keep in other tab, switch back and safely confirm")
            with b.expect_event("close"):
                bar.click(4)
            bar.click(-1)
            assert process.wait(timeout=12) == 0
            print("PASS native title bar menu, add, switch, close tab, minimize, maximize, restore and close window")
        finally:
            if bar:
                bar.finish()
            if process.poll() is None:
                process.terminate()
            process.wait(timeout=10)
            server.shutdown()
            # The WebView2 browser process can hold the profile briefly after its host exits.
            profile=root/"browser-profile"
            for _ in range(100):
                try:
                    if profile.exists(): shutil.rmtree(profile)
                    break
                except (FileNotFoundError, PermissionError):
                    # WebView2 may remove its own lockfile during the directory walk.
                    time.sleep(.1)


def check(root, desktop, native=False):
    backend = root / "backend"
    backend.mkdir()
    for path in (ROOT / "backend").glob("*.py"):
        shutil.copyfile(path, backend / path.name)
    (root / "configs").mkdir()
    for path in (ROOT / "configs").glob("*.json"):
        shutil.copyfile(path, root / "configs" / path.name)
    (root / "shared_models/loras").mkdir(parents=True)
    (root / "external_artworks").mkdir()
    sys.path.insert(0, str(backend))
    import studio
    from desktop_api import dispatch
    from catalog_sync import merge_changes

    studio.initialize()
    assert studio.WORK.parent == root
    char = studio.action("character", dict(name="Before", game="Fixture", trigger="fixture"))
    studio.db.commit()
    dispatch(dict(op="meta", kind="assistants", id="all", patch={"items":[
        dict(id="codex", name="Codex", via="cli", target="codex", connected=True)]}), studio)
    job_id, image_id = uuid4().hex, uuid4().hex
    from PIL import Image
    original_file = studio.WORK / f"characters/{char}/synthetic/{image_id}.png"
    original_file.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB",(64,64)).save(original_file)
    caption = "original"
    reviews, deletions, errors = [], [], []

    def handle(route):
        url = urlsplit(route.request.url)
        path = url.path
        try:
            if path.startswith("/api/artworks/"):
                key = parse_qs(url.query).get("name",[""])[0]
                file = root / "external_artworks" / key
                if not file.is_file() or file.parent != root / "external_artworks":
                    return route.fulfill(status=404)
                if path.endswith("/metadata"):
                    from artwork_metadata import inspect
                    with Image.open(file) as im:
                        return route.fulfill(json=inspect(im))
                return route.fulfill(path=file,content_type="image/png")
            if path == "/api/records":
                params = parse_qs(url.query)
                rows = studio.db.execute("select id from records order by created desc").fetchall()
                records = [studio.get(r[0]) for r in rows]
                if params.get("sync") == ["1"]:
                    owner = params.get("character", [""])[0]
                    project = params.get("scope") == ["project"]
                    if project:
                        records = [r for r in records if r["kind"] in ("character","reference") or r["character"] == owner]
                    cursor = studio.db.execute("select coalesce(max(seq),0) from record_changes").fetchone()[0]
                    since = params.get("since", [None])[0]
                    deleted = []
                    if since:
                        changed = {key for key, kind, char in studio.db.execute(
                            "select id,kind,character from record_changes where seq>?",(int(since),))
                            if not project or kind in ("character","reference") or char == owner}
                        records = [r for r in records if r["id"] in changed]
                        deleted = sorted(changed.difference(r["id"] for r in records))
                    return route.fulfill(json=dict(cursor=str(cursor), reset=since is None, records=records, deleted=deleted))
                if params.get("scope") == ["activeJobs"]:
                    records = [r for r in records if r["kind"] == "job" and
                               (r["status"] in ("queued","running") or r["id"] in params.get("previous",[]))]
                elif params.get("scope") != ["all"]:
                    records = [r for r in records if r["kind"] in ("character","reference") or r["character"] == params.get("character",[""])[0]]
                if params.get("kind"):
                    records = [r for r in records if r["kind"] in params["kind"]]
                return route.fulfill(json=records)
            if path == "/api/desktop":
                data = route.request.post_data_json
                if data["op"] == "assistant":
                    result = dict(kind="plan", positive="test image", negative="", note="fixture")
                elif data["op"] == "queueRound":
                    with studio.db:
                        studio.save("job",char,dict(task="generate",result=[image_id]),"done",job_id)
                        studio.save("image",char,dict(job=job_id,name="sample.png",source="Synthetic",origin="ComfyUI",
                            caption=caption,width=64,height=64,parameters={},path=f"characters/{char}/synthetic/{image_id}.png",
                            thumb=f"characters/{char}/thumbs/{image_id}.jpg"),"Generated",image_id)
                    result = [job_id]
                else:
                    result = dispatch(data,studio)
                return route.fulfill(json={"result":result})
            if path.startswith("/api/") and route.request.method == "POST":
                op = path.rsplit("/",1)[1]
                data = route.request.post_data_json
                if op == "review":
                    reviews.append(dict(data))
                with studio.db:
                    studio.db.execute("begin immediate")
                    result = studio.action(op,data)
                if op == "deleteImages":
                    if not isinstance(result, dict):
                        result = {"deleted": result}
                    deletions.append(result["deleted"])
                    result["pendingFiles"] = studio.purge_files(studio.db,studio.WORK,root/"outputs")
                return route.fulfill(json={"result":result})
            if path.startswith("/files/"):
                return route.fulfill(status=204)
            folder = desktop if path.startswith("/desktop/") else ROOT / "frontend/dist"
            file = folder / (path.removeprefix("/desktop/").lstrip("/") or "index.html")
            if file.is_file():
                return route.fulfill(path=file,content_type=mimetypes.guess_type(file.name)[0] or "application/octet-stream")
            return route.fulfill(status=404)
        except Exception as exc:
            errors.append((path,str(exc)))
            print(path, str(exc), file=sys.stderr)
            return route.fulfill(status=409 if isinstance(exc,studio.CatalogConflict) else 400,body=str(exc))

    try:
        with sync_playwright() as pw:
            if native:
                with studio.db:
                    studio.save("job",char,{"task":"generate","result":[image_id]},"done",job_id)
                    studio.save("image",char,dict(job=job_id,name="sample.png",source="Synthetic",origin="ComfyUI",
                        width=64,height=64,path=f"characters/{char}/synthetic/{image_id}.png",
                        thumb=f"characters/{char}/thumbs/{image_id}.jpg"),"Generated",image_id)
                studio.db.close()
                studio.db = sqlite3.connect(studio.DB, timeout=20, check_same_thread=False)
                studio.db.row_factory = sqlite3.Row
                native_check(root,pw,handle,studio,image_id,deletions)
                assert not errors, errors
                return
            browser = pw.chromium.launch(executable_path=EDGE,headless=True)
            ctx = browser.new_context(viewport={"width":1440,"height":960},reduced_motion="reduce")
            ctx.set_default_timeout(9000)
            ctx.route("**/*",handle)
            ctx.route_web_socket("**/events",lambda ws: None)
            def page_at(path):
                page = ctx.new_page()
                page.on("pageerror",lambda err:errors.append(("javascript",str(err))))
                page.goto("http://localhost:19490/"+path)
                return page
            recovery=ctx.new_page()
            offline=[True]
            def fail_initial_probe(route):
                if offline[0] and route.request.post_data_json.get("op")=="catalogVersions":
                    offline[0]=False
                    return route.fulfill(status=503,body="temporarily offline")
                route.fallback()
            recovery.route("**/api/desktop",fail_initial_probe)
            recovery.goto("http://localhost:19490/desktop/#/characters")
            expect(recovery.get_by_role("button",name="重新連線")).to_be_visible()
            expect(recovery.get_by_text("Before",exact=True).first).to_be_visible(timeout=20000)
            recovery.close()
            print("PASS automatic recovery from an unavailable backend at startup")
            outputs = page_at("desktop/#/assets/outputs")
            gen = page_at("desktop/#/generate")
            def send(message):
                area = gen.locator(".gchat__composer textarea:visible")
                area.fill(message)
                area.press("Enter")
            send("請提供方案")
            expect(gen.locator(".gprop")).to_be_visible()
            send("照這個方案生成一張")
            expect(gen.locator(".ground__shot")).to_be_visible(timeout=15000)
            gen.locator(".ground__tools button").first.click()
            gen.locator("button.ground__keep").click()
            tile = outputs.locator(".otile").first
            expect(tile).to_have_class(re.compile("is-keep"))
            gen.evaluate("location.hash='/assets/outputs'")
            expect(gen.locator(".otile").first).to_have_class(re.compile("is-keep"))
            gen.evaluate("location.hash='/generate'")
            expect(gen.locator(".ground__keep.is-kept")).to_be_visible()
            tile.hover()
            tile.locator("button.is-keep").click()
            expect(gen.locator("button.ground__keep")).to_be_visible()
            tile.hover()
            tile.locator("button.is-trash").click()
            expect(tile).to_have_class(re.compile("is-trash"))
            outputs.locator(".abar__go").click()
            gen.locator("button.ground__keep").click()
            expect(gen.locator(".ground__keep.is-kept")).to_be_visible()
            outputs.locator(".acf__go").click()
            expect(tile).to_have_class(re.compile("is-keep"))
            expect(outputs.locator(".acf")).to_have_count(0)
            outputs.wait_for_function("!document.querySelector('.acf')")
            assert deletions == [0] and studio.get(image_id)["data"]["cull"] == "keep", (deletions,errors)
            assert original_file.exists()
            print("PASS same-tab navigation, cross-tab keep / undo, guarded trash confirmation")
            web = page_at("#/gallery")
            web.locator(f'input[value="{image_id}"]').check()
            area = web.locator("details textarea")
            expect(area).to_have_value(caption)
            area.fill("web edit")
            # Edit a different field through the desktop's actual UI while the web draft is dirty.
            tile.hover()
            tile.locator("button.is-star").click()
            favorite = web.get_by_label("收藏",exact=True).last
            expect(favorite).to_be_checked()
            expect(area).to_have_value("web edit")
            web.get_by_role("button",name="套用審核").click()
            expect(web.get_by_text("已儲存",exact=True)).to_be_visible()
            assert reviews[-1]["caption"] == "web edit" and "favorite" not in reviews[-1]
            web.evaluate("location.hash='/projects'")
            name=web.get_by_label("角色名稱",exact=True)
            expect(name).to_have_value("Before")
            with studio.db:
                studio.action("character",{"id":char,"name":"From CLI"})
            expect(name).to_have_value("From CLI",timeout=20000)
            outputs.evaluate("location.hash='/characters'")
            expect(outputs.get_by_text("From CLI",exact=True).first).to_be_visible(timeout=12000)
            name.fill("From web")
            web.get_by_role("button",name="儲存角色").click()
            expect(outputs.get_by_text("From web",exact=True).first).to_be_visible(timeout=10000)
            print("PASS web dirty-field reconciliation, desktop/web character updates, external SQLite write")
            outputs.evaluate("location.hash='/assets/outputs'")
            tile.hover()
            tile.locator("button.is-trash").click()
            outputs.locator(".abar__go").click()
            outputs.locator(".acf__go").click()
            expect(tile).to_have_count(0)
            expect(gen.locator(".ground__shot")).to_have_count(0)
            assert not original_file.exists()
            assert deletions == [0,1] and not errors, (deletions,errors)
            print("PASS permanent deletion reconciles the existing conversation")
            outputs.evaluate("location.hash='/generate'")
            session=outputs.locator(".gses__list li").first
            expect(session).to_be_visible()
            session.hover()
            session.locator(".gses__tools button").first.click()
            title=session.locator("input")
            title.fill("Renamed in another tab")
            title.press("Enter")
            expect(gen.locator(".gses__text strong").first).to_have_text("Renamed in another tab")
            assert not errors, errors
            print("PASS rename of an open conversation propagates to its other tab")
            # Switch the web project while the first upload is being read.
            with studio.db:
                other = studio.action("character", dict(name="Other", game="Fixture", trigger="other"))
            web.evaluate("location.hash='/gallery'")
            switch = web.get_by_label("目前專案")
            expect(switch.locator(f'option[value="{other}"]')).to_have_count(1,timeout=20000)
            web.evaluate("""() => {
              const original = FileReader.prototype.readAsDataURL;
              FileReader.prototype.readAsDataURL = function(blob) {
                FileReader.prototype.readAsDataURL = original;
                window.finishReading = () => original.call(this,blob);
              }
            }""")
            source_bytes = root / "fixture-upload.png"
            Image.new("RGB",(8,8)).save(source_bytes)
            web.locator('input[type=file]').first.set_input_files([
                {"name":name,"mimeType":"image/png","buffer":source_bytes.read_bytes()}
                for name in ("batch-first.png","batch-second.png")])
            web.wait_for_function("!!window.finishReading")
            switch.select_option(other)
            web.evaluate("finishReading()")
            expect(web.get_by_text("圖片已匯入",exact=True)).to_be_visible()
            uploaded = studio.db.execute("select character from records where kind='image' and json_extract(data,'$.name') like 'batch-%'").fetchall()
            assert [r[0] for r in uploaded] == [char,char]
            switch.select_option(char)
            print("PASS batch import retains its original character")
            outputs.evaluate("location.hash='/workflows'")
            gen.evaluate("location.hash='/references'")
            web.evaluate("location.hash='/datasets'")
            weights = page_at("desktop/#/lora")
            graph = (ROOT/"workflows/img2img.api.json").read_text("utf8")
            flow_id=dispatch(dict(op="workflowSave",name="Imported workflow",version="v1",json=graph),studio)
            art=root/"external_artworks"/"catalog-fixture.png"
            from PIL.PngImagePlugin import PngInfo
            def replace_art(marker, size):
                info=PngInfo()
                info.add_text("prompt",json.dumps({"1":{"class_type":"CLIPTextEncode","inputs":{"text":marker}}}))
                Image.new("RGB",size).save(art,pnginfo=info)
            replace_art("initial export",(32,48))
            lora_dir = root / "shared_models/loras/K2"
            lora_dir.mkdir(exist_ok=True)
            (lora_dir / "catalog-weight.safetensors").touch()
            with studio.db:
                studio.save("snapshot",char,dict(name="Available snapshot",train=1,count=1),"Ready")
                studio.save("lora",char,dict(registered="k2\\CATALOG-WEIGHT.safetensors"))
                recipe = dict(task="generate",baseModel="krea2-turbo",loras=[])
                recipe_id = studio.save("job",char,recipe,"done")
            expect(outputs.get_by_role("heading",name="Imported workflow")).to_be_visible(timeout=20000)
            dispatch(dict(op="workflowEdit",action="rename",id=flow_id,name="Renamed workflow"),studio)
            expect(outputs.get_by_role("heading",name="Renamed workflow")).to_be_visible(timeout=20000)
            expect(web.get_by_role("heading",name="Available snapshot")).to_be_visible()
            expect(weights.get_by_role("heading",name="catalog-weight")).to_be_visible(timeout=25000)
            card = weights.locator(".lcard").filter(has=weights.get_by_role("heading",name="catalog-weight"))
            expect(card.get_by_text("用過 0 次")).to_be_visible()
            with studio.db:
                studio.update(recipe_id,dict(recipe,loras=[{"name":"CATALOG-WEIGHT"}]),"done")
            expect(card.get_by_text("用過 1 次")).to_be_visible(timeout=20000)
            print("PASS LoRA usage follows a changed recipe with legacy path spelling")
            tile=gen.get_by_role("button",name=art.name,exact=True)
            expect(tile).to_be_visible(timeout=25000)
            preview=tile.locator(".rtile__img")
            style=preview.get_attribute("style")
            assert "catalog-fixture.png" in style
            gen.evaluate("Object.defineProperty(navigator, 'clipboard', {value: {writeText: async text => {window.testExport=text}}})")
            tile.click()
            def check_export(expected):
                gen.locator(".rd__more > button").click()
                gen.get_by_role("menuitem",name=re.compile("API",re.I)).click()
                gen.wait_for_function("text => window.testExport?.includes(text)",arg=expected)
            check_export("initial export")
            replace_art("replacement export",(48,32))
            expect(preview).not_to_have_attribute("style",style,timeout=25000)
            check_export("replacement export")
            assert not errors, errors
            print("PASS open workflow, snapshot, LoRA and artwork catalogs follow external edits and same-path replacement")
            browser.close()
        def versions():
            return dispatch({"op":"catalogVersions","files":True},studio)
        before=versions()
        art=root/"external_artworks"/"example.png"
        Image.new("RGB",(8,8)).save(art)
        first=versions()
        Image.new("RGB",(12,12)).save(art)
        (root/"shared_models/loras"/"test.safetensors").touch()
        second=versions()
        assert before["artFiles"]!=first["artFiles"]!=second["artFiles"] and first["loraFiles"]!=second["loraFiles"]
        # A keep followed by trash must invalidate the earlier confirmation even if the status is trash again.
        with studio.db:
            studio.save("image",char,{"job":job_id,"cull":"trash","cullVersion":"old"},"Generated",image_id)
        for state in ("keep","trash"):
            dispatch(dict(op="cull",id=image_id,state=state),studio)
        with studio.db:
            studio.db.execute("begin immediate")
            for owner in (char,uuid4().hex):
                result=studio.action("deleteImages",dict(character=owner,ids=[image_id],trashVersions={image_id:"old"}))
                assert result=={"skipped":[image_id],"deleted":0}
        assert studio.get(image_id)["data"]["cull"]=="trash"
        print("PASS same-path file replacement, installed-weight detection, old trash version and owner rejection")
        base={"items":[{"id":1,"text":"first"}]}
        with studio.db:
            studio.action("character",dict(id=char,source="other tab"))
        try:
            with studio.db:
                studio.action("character",dict(id=char,source="stale edit",expectedFields={"source":None}))
        except ValueError as error:
            assert "其他分頁" in str(error)
        else:
            raise AssertionError("a stale same-field edit overwrote the character")
        assert studio.get(char)["data"]["source"] == "other tab"
        try:
            merge_changes({"title":"base"},{"title":"one"},{"title":"two"})
        except ValueError as error:
            assert "其他分頁" in str(error)
        else:
            raise AssertionError("conflicting document fields merged silently")
        assert len(merge_changes(base,{"items":[*base["items"],{"id":2}]},{"items":[*base["items"],{"id":3}]})["items"])==3
    finally:
        studio.db.close()


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--packaged",action="store_true")
    parser.add_argument("--native",action="store_true")
    args=parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="studio-sync-") as tmp:
        check(Path(tmp), ROOT / ("Windows版/web" if args.packaged else "desktop/ui/dist"), args.native)
