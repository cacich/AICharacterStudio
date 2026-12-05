"""Exercise both K2 download sources using a local safetensors fixture."""
from contextlib import nullcontext
from io import BytesIO
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from PIL import Image
from safetensors.numpy import save

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import studio
import reference_download
import civitai_lora
import civitai_credentials
import civitai_cover
import lora_delete
import desktop_api
from artwork_metadata import record_parameters
from model_config import model_config


def check_source_lookup():
    result = dict(settings={}, positive=[], negative=[], loras=[], models=[])
    record_parameters(result, '<lora:renamed:1>\nSteps: 12, Lora hashes: "renamed: abcdef123456, other: 123456abcdef", Seed: 2')
    assert [(v["name"], v["hash"]) for v in result["loras"]] == [
        ("renamed", "abcdef123456"), ("other", "123456abcdef")]
    assert result["settings"]["Seed"] == "2" and "other" not in result["settings"]
    p = dict(name="renamed", art="sample.png")
    file = dict(name="release.safetensors", hashes={"SHA256": "abcdef123456" + "0" * 52})
    version = dict(id=2, modelId=1, model={"name": "Official title"}, baseModel="Anima", files=[file])
    with (patch.object(civitai_lora, "_reference_lora", return_value=result["loras"][0]),
          patch.object(civitai_lora, "_get", return_value=version) as api):
        source, = civitai_lora.find(p, None)
        api.assert_called_once_with("/model-versions/by-hash/ABCDEF123456", allow_missing=True, headers=civitai_lora._auth())
        assert source["matchedBy"] == "hash" and source["file"] == file["name"] and source["installable"]
        api.side_effect = ValueError("HTTP 429")
        try:
            civitai_lora.find(p, None)
        except ValueError as exc:
            assert str(exc) == "HTTP 429" and api.call_count == 2
        else:
            raise AssertionError("API error treated as a missing hash")
    version.update(baseModel="Krea 2", files=[dict(name="renamed.safetensors", hashes={"SHA256": "f"*64})])
    listing = {"items": [dict(id=1, name="Official title", modelVersions=[version])]}
    for lora in [result["loras"][0], {"name": "renamed"}]:
        responses = [None, listing] if lora.get("hash") else [listing]
        with (patch.object(civitai_lora, "_reference_lora", return_value=lora),
              patch.object(civitai_lora, "_get", side_effect=responses) as api):
            source, = civitai_lora.find(p, None)
            assert source["matchedBy"] == "name" and source["installable"] == ("hash" not in lora)
            assert api.call_count == len(responses)


def check(root):
    check_source_lookup()
    studio.initialize(":memory:")
    config_dir = root / "configs"
    config_dir.mkdir()
    manifest = config_dir / "fixture.json"
    manifest.write_text('{"files":[{"path":"original"}]}', encoding="utf8")
    model_config(root, manifest.name)["files"][0]["path"] = "changed by caller"
    assert model_config(root, manifest.name)["files"][0]["path"] == "original"
    manifest.write_text('{"files":[{"path":"updated on disk"}]}', encoding="utf8")
    assert model_config(root, manifest.name)["files"][0]["path"] == "updated on disk"
    studio.ROOT = root
    studio.WORK = root / "workspace"
    (root / "shared_models/loras").mkdir(parents=True)
    content = save({"fixture": np.ones(1, dtype=np.float32)})
    sha = hashlib.sha256(content).hexdigest()
    name = "fixture.safetensors"
    studio.db.execute("insert into desktop_art values(?,?,?)",
                      ("sample.png","1", json.dumps({"loras":[{"name":name}]})))
    studio.db.commit()
    response = SimpleNamespace(status_code=200, raise_for_status=lambda:None, iter_content=lambda _: [content])
    params = {"art":"sample.png","name":name,"civitaiVersion":"1"}
    entry = {"name":name,"url":"https://example.invalid/fixture","sha256":sha}
    version = {"modelId":2,"baseModel":"Krea 2","name":"v2","trainedWords":["fixture"],"files":[{"name":name,"hashes":{"SHA256":sha}}]}
    model = {"type":"LORA","name":"Fixture","creator":{"username":"test"},"tags":["style"]}
    def metadata(path, **kwargs):
        return model if path == "/models/2" else version
    with (patch.object(reference_download, "k2_sources", return_value={name:entry}),
          patch("lora_aliases.civitai_names", return_value=["alias.safetensors"]),
          patch.object(civitai_lora, "_get", side_effect=metadata),
          patch("requests.get", return_value=nullcontext(response)) as download):
        installed = reference_download.install(params,studio)
        target = Path(installed["path"])
        assert target.read_bytes() == content
        key = "K2/" + name
        profile = json.loads(studio.db.execute("select profile from downloaded_k2 where name=?", (key,)).fetchone()[0])
        profile.update(strength=0, clipStrength=0.25, source="fixture")
        with studio.db:
            studio.db.execute("update downloaded_k2 set profile=? where name=?", (json.dumps(profile),key))
        assert civitai_lora.install(params,studio)["sha256"] == sha
        reused = json.loads(studio.db.execute("select profile from downloaded_k2 where name=?", (key,)).fetchone()[0])
        for field in ("aliases","strength","clipStrength","source"):
            assert reused.get(field) == profile[field], field
        assert download.call_count == 1
        def concurrent_delete(_):
            target.unlink()
            with studio.db:
                studio.db.execute("delete from downloaded_k2 where name=?", (key,))
            return []

        with patch("lora_aliases.civitai_names", side_effect=concurrent_delete):
            try:
                reference_download.install(params,studio)
            except ValueError as exc:
                assert "已變更" in str(exc)
                assert not target.exists()
                assert not studio.db.execute("select 1 from downloaded_k2").fetchone()
            else:
                raise AssertionError("deleted weight registered after verification")
        target.write_bytes(b"existing different file")
        try:
            civitai_lora.install(params,studio)
        except ValueError:
            assert target.read_bytes() == b"existing different file"
        else:
            raise AssertionError("existing file was overwritten")
    for base in ("SD 1.5", "Anima"):
        version["baseModel"] = base
        payload = save({"fixture": np.ones(1, dtype=np.float32)}, metadata={"ss_base_model_version":"anima"})
        digest = hashlib.sha256(payload).hexdigest()
        version["files"][0]["hashes"]["SHA256"] = digest
        gated = SimpleNamespace(status_code=401)
        good = SimpleNamespace(status_code=200, raise_for_status=lambda:None, iter_content=lambda _: [payload])
        image_url = "https://image.civitai.com/fixture/cover.png"
        model["modelVersions"] = [{"images":[{"type":"video","url":""}, {"type":"image","url":image_url}]}]
        version["images"] = [{"type":"image","url":"https://image.civitai.com/fixture/other.png"}]
        picture = BytesIO()
        Image.new("RGB", (8, 12)).save(picture, "PNG")
        image_response = SimpleNamespace(status_code=200, iter_content=lambda _: [picture.getvalue()])
        with (patch.object(civitai_lora, "_get", side_effect=metadata),
              patch("requests.get", side_effect=[nullcontext(gated), nullcontext(good), nullcontext(image_response)]) as download):
            assert civitai_lora.install(params,studio) == {"authRequired":True}
            if os.name == "nt":
                credential = dict(op="civitaiCredential")
                assert desktop_api.dispatch(credential, studio) == {"source":"none"}
                saved = desktop_api.dispatch(dict(credential,action="set",apiKey="fixture-key"),studio)
                assert saved == {"source":"saved"}
                assert b"fixture-key" not in civitai_credentials.credential_path().read_bytes()
                result = civitai_lora.install(params,studio)
                with patch.object(civitai_lora, "_find", return_value=[]) as lookup:
                    civitai_lora.find(params, studio)
                    assert lookup.call_args.args[2]["Authorization"] == "Bearer fixture-key"
                assert desktop_api.dispatch(dict(credential,action="clear"),studio) == {"source":"none"}
            else:
                result = civitai_lora.install(dict(params,apiKey="fixture-key"),studio)
            assert download.call_args_list[1].kwargs["headers"]["Authorization"] == "Bearer fixture-key"
            assert download.call_args.args == (image_url,) and "headers" not in download.call_args.kwargs
            assert result["coverStatus"] == "saved"
        installed_key = Path(result["path"]).relative_to(root / "shared_models/loras").as_posix()
        assert Path(result["path"]).read_bytes() == payload
        assert result["catalogOnly"] == (base != "Anima")
        stored = json.loads(studio.db.execute("select data from desktop_meta where kind='lora' and id=?", (installed_key,)).fetchone()[0])
        cover = studio.get(stored["cover"])["data"]
        assert cover["path"].startswith("references/lora-covers/") and studio.inside(cover["path"]).read_bytes() == picture.getvalue()
        assert studio.inside(cover["thumb"]).is_file()
        with patch("requests.get") as fetch:
            assert civitai_cover.install(studio, result, model, version, result["page"]) == "existing"
            fetch.assert_not_called()
        if base == "Anima":
            assert studio.db.execute("select count(*) from records where kind='reference'").fetchone()[0] == 1
            with studio.db:
                studio.db.execute("update desktop_meta set data=json_remove(data,'$.cover') where kind='lora' and id=?", (installed_key,))
            bad_cover = {"modelVersions":[{"images":[{"url":"https://example.invalid/preview"}]}]}
            with patch("requests.get") as fetch:
                assert civitai_cover.install(studio, result, bad_cover, version, result["page"]) == "unavailable"
                fetch.assert_not_called()
            assert Path(result["path"]).is_file()
            # 圖片 CDN 會 301 轉到 blobs-b2.civitai.com：civitai.com 子網域照跟，其他主機不跟
            blob = "https://blobs-b2.civitai.com/file/fixture"
            moved = lambda target: SimpleNamespace(status_code=301, headers={"Location": target})
            with patch("requests.get", side_effect=[nullcontext(moved("https://example.invalid/x"))]) as fetch:
                assert civitai_cover.install(studio, result, model, version, result["page"]) == "unavailable"
                assert fetch.call_count == 1
            with patch("requests.get", side_effect=[nullcontext(moved(blob)), nullcontext(image_response)]) as fetch:
                assert civitai_cover.install(studio, result, model, version, result["page"]) == "saved"
                assert [c.args[0] for c in fetch.call_args_list] == [image_url, blob]
                assert all(c.kwargs["allow_redirects"] is False and "headers" not in c.kwargs for c in fetch.call_args_list)
            with patch("requests.get", side_effect=[nullcontext(moved(blob))] * 5) as fetch:
                with studio.db:
                    studio.db.execute("update desktop_meta set data=json_remove(data,'$.cover') where kind='lora' and id=?", (installed_key,))
                assert civitai_cover.install(studio, result, model, version, result["page"]) == "unavailable"
                assert fetch.call_count == civitai_cover.MAX_REDIRECTS + 1
        assert (stored["base"], stored["author"], stored["triggers"], stored["organized"]) == (base, "test", ["fixture"], True)
        assert stored["sourceVersion"] == "v2" and "fixture-key" not in str(stored)
        assert not studio.db.execute("select 1 from downloaded_k2 where name=?", (installed_key,)).fetchone()
    # The filename supplied by an older client may use an equivalent relative spelling.
    with studio.db:
        studio.save("model","owner",{"registered":key})
    with patch.object(lora_delete, "_recycle") as recycle:
        try:
            lora_delete.delete({"id":"./"+key}, studio)
        except ValueError as exc:
            assert "自己訓練" in str(exc)
        else:
            raise AssertionError("trained weight was accepted for deletion")
        recycle.assert_not_called()
    studio.KREA_LORAS[key] = profile
    with studio.db:
        studio.db.execute("delete from records where kind='model'")
        job = studio.save("job","owner",{"task":"generate","baseModel":"krea2-turbo","loras":[{"name":"fixture"}]},"queued")
    with patch.object(lora_delete, "_recycle") as recycle:
        try:
            lora_delete.delete({"id":key}, studio)
        except ValueError as exc:
            assert "任務" in str(exc)
        else:
            raise AssertionError("active job lost its K2 weight")
        recycle.assert_not_called()
    legacy = key.upper().replace("/", "\\")
    with studio.db:
        studio.db.execute("delete from records where id=?", (job,))
        studio.db.execute("insert into downloaded_k2 values(?,?)", (legacy,json.dumps(profile)))
        studio.db.execute("insert into desktop_meta values('lora',?,'{}')", (legacy,))
    with patch.object(lora_delete, "_recycle", side_effect=lambda path: path.unlink()):
        assert lora_delete.delete({"id":key}, studio)
    assert not studio.db.execute("select 1 from downloaded_k2").fetchone()
    assert not studio.db.execute("select 1 from desktop_meta where lora_path_key(id)=lora_path_key(?)", (key,)).fetchone()
    assert key not in studio.KREA_LORAS

    # Organize a manually placed weight through the same operation used by the desktop form.
    target.write_bytes(content)
    with (patch.object(desktop_api, "model_config", return_value=[]),
          patch("lora_aliases.civitai_names", return_value=[])):
        desktop_api.dispatch(dict(op="meta",kind="lora",id=key,
                             patch=dict(organized=True,base="Krea 2",strength=0,clip=0)), studio)
    manual = json.loads(studio.db.execute("select profile from downloaded_k2 where name=?", (key,)).fetchone()[0])
    assert manual["strength"] == manual["clipStrength"] == 0
    with studio.db:
        studio.save("character","owner",dict(name="Owner",generationLoras={"krea2-turbo":[{"name":"fixture"}]}))
    with patch.object(lora_delete, "_recycle") as recycle:
        try:
            lora_delete.delete({"id":key}, studio)
        except ValueError as exc:
            assert "角色的預設" in str(exc)
        else:
            raise AssertionError("character preset lost its K2 weight")
        recycle.assert_not_called()
    studio.db.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp:
        with (patch.object(civitai_credentials, "credential_path", return_value=Path(temp) / "civitai.bin"),
              patch.dict(os.environ, {"CIVITAI_API_TOKEN":""})):
            check(Path(temp))
    print("K2 verified publication, same-file reuse and differing-file protection passed.")
