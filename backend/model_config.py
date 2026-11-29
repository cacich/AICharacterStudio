"""Read model manifests once per version within a Python process."""
from copy import deepcopy
from functools import lru_cache
import json


@lru_cache(maxsize=24)
def _read(path, modified, size):
    return json.loads(path.read_text("utf8"))


def model_config(root, name):
    path = root / "configs" / name
    stat = path.stat()
    return deepcopy(_read(path, stat.st_mtime_ns, stat.st_size))
