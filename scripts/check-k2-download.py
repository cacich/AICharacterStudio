"""Exercise both K2 download sources using a local safetensors fixture."""
from contextlib import nullcontext
import hashlib
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from safetensors.numpy import save

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import studio
import reference_download
import civitai_lora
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
        api.assert_called_once_with("/model-versions/by-hash/ABCDEF123456", allow_missing=True)
        assert source["matchedBy"] == "hash" and source["file"] == file["name"] and not source["installable"]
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
    version = {"modelId":2,"baseModel":"Krea 2","files":[{"name":name,"hashes":{"SHA256":sha}}]}
    with (patch.object(reference_download, "k2_sources", return_value={name:entry}),
          patch("lora_aliases.civitai_names", return_value=["alias.safetensors"]),
          patch.object(civitai_lora, "_get", return_value=version),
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
    for table in ("downloaded_k2", "desktop_meta"):
        assert not studio.db.execute(f"select 1 from {table}").fetchone()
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
        check(Path(temp))
    print("K2 verified publication, same-file reuse and differing-file protection passed.")
