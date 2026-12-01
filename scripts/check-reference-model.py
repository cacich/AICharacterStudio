"""Exercise the reference model operations with an isolated catalog and tiny weights."""
import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile
from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from PIL import Image, PngImagePlugin
from safetensors.numpy import save

project = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(project / "backend"))
import civitai_credentials
import civitai_lora
import desktop_api
import studio


def check(root):
    studio.initialize(":memory:")
    studio.ROOT = root
    shutil.copytree(project / "configs", root / "configs")
    art = root / "external_artworks" / "test.png"
    art.parent.mkdir()
    payload = save({"tiny": np.ones(1, dtype=np.float32)})
    digest = hashlib.sha256(payload).hexdigest()
    original = "testModel_first"
    params = dict(art=art.name, name=original)
    def action(op, **fields):
        return desktop_api.dispatch(dict(params, op=op, **fields), studio)

    meta = PngImagePlugin.PngInfo()
    meta.add_text("parameters", f"test\nSteps: 5, Model: {original}, Model hash: {digest[:10]}")
    Image.new("RGB", (4, 4)).save(art, pnginfo=meta)
    def status():
        return action("references")[0]["availability"]["model"][original]
    assert status()["hash"] == digest[:10]
    file = dict(type="Model", name="release.safetensors", hashes={"SHA256":digest})
    version = dict(id=34, modelId=12, name="First", model={"type":"Checkpoint", "name":"Test Model"}, files=[file])
    model = dict(version["model"], id=12, modelVersions=[version])
    with patch.object(civitai_lora, "_get", return_value=version) as api:
        candidate, = action("findCivitaiModel")
        assert candidate["matchedBy"] == "hash" and candidate["installable"]
        assert api.call_args.args[0].endswith(digest[:10].upper())
    alternate_content = save({"tiny": np.zeros(1, dtype=np.float32)})
    alternate_hash = hashlib.sha256(alternate_content).hexdigest()
    file["hashes"]["SHA256"] = alternate_hash
    def search(path, **kw):
        if path == "/models":
            assert kw["types"] == "Checkpoint"
            return {"items":[model]}
    with patch.object(civitai_lora, "_get", side_effect=search):
        candidate, = action("findCivitaiModel")
        assert candidate["hashMismatch"] and not candidate["installable"]
        assert candidate["alternateSha256"] == alternate_hash
    with patch.object(civitai_lora, "_get", side_effect=[version, model]), patch("requests.get") as fetch:
        try:
            action("installReferenceModel", civitaiVersion=34)
        except ValueError as e:
            assert "雜湊不符" in str(e)
        else:
            raise AssertionError("mismatched file accepted")
        fetch.assert_not_called()
    with patch.object(civitai_lora, "_get", side_effect=[version, model]), patch("requests.get") as fetch:
        try:
            action("installReferenceModel", civitaiVersion=34, alternateSha256="f" * 64)
        except ValueError as exc:
            assert "已變更" in str(exc)
        else:
            raise AssertionError("stale alternate selection accepted")
        fetch.assert_not_called()
    response = SimpleNamespace(status_code=200, raise_for_status=lambda:None, iter_content=lambda _: [alternate_content])
    with patch.object(civitai_lora, "_get", side_effect=[version, model]), patch("requests.get", return_value=nullcontext(response)):
        alternate = action("installReferenceModel", civitaiVersion=34, alternateSha256=alternate_hash)
        assert Path(alternate["path"]).read_bytes() == alternate_content
    assert not status()["paths"]
    with patch.object(civitai_lora, "_get", side_effect=search):
        installed, = action("findCivitaiModel")
        assert installed["installedPath"] == alternate["path"]
    assert original not in json.loads(studio.db.execute("select data from desktop_meta where kind='civitaiCheckpoint'").fetchone()[0])["aliases"]
    file["hashes"]["SHA256"] = digest
    good = SimpleNamespace(status_code=200, raise_for_status=lambda:None, iter_content=lambda _: [payload])
    with patch.object(civitai_lora, "_get", side_effect=[version,model]), patch("requests.get", return_value=nullcontext(good)) as fetch:
        result = action("installReferenceModel", civitaiVersion=34)
        target = root / "shared_models/checkpoints/Civitai" / digest / file["name"]
        assert result["path"] == str(target) and target.read_bytes() == payload
        assert fetch.call_args.kwargs["headers"]["Authorization"] == "Bearer test"
    assert status()["paths"] == [str(target)]
    assert not studio.db.execute("select 1 from desktop_meta where kind='lora'").fetchone()
    entry = dict(path=f"diffusion_models/{original}.safetensors", sha256=digest, url="https://example.invalid/test")
    (root / "configs/models.json").write_text(json.dumps([entry]))
    assert status()["installable"]
    with patch("requests.get", return_value=nullcontext(good)) as fetch:
        result = action("installReferenceModel")
        assert Path(result["path"]).read_bytes() == payload and fetch.call_args.kwargs["headers"] is None
    studio.db.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp, patch.object(civitai_credentials, "api_key", return_value="test"):
        check(Path(tmp))
    print("Reference checkpoint lookup, mismatch, verified installation, rescan and catalog download passed.")
