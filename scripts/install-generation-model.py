"""Install one pinned ComfyUI model bundle into the workstation's shared model store."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess


MODELS = Path(__file__).resolve().parents[1] / "shared_models"
BUNDLES = json.loads((MODELS.parent / "configs/generation-models.json").read_text(encoding="utf8"))


def install(bundle):
    for file in BUNDLES[bundle]["files"]:
        target = MODELS / file["path"]
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_suffix(".partial")
        candidate = target if target.exists() else partial
        if candidate == partial:
            print(f"Downloading {target.name}", flush=True)
            subprocess.run(["curl.exe", "--fail", "--silent", "--show-error", "--location",
                            "--retry", "4", "--connect-timeout", "20", "--continue-at", "-",
                            "--output", str(partial), file["url"]], check=True)
        with candidate.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != file["sha256"]:
                raise ValueError(f"SHA-256 mismatch: {candidate}")
        if candidate == partial:
            partial.rename(target)
        print(f"Verified {target.name}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", choices=[key for key, profile in BUNDLES.items() if profile["files"]])
    install(parser.parse_args().bundle)
