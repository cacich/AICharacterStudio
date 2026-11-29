"""Disposable workspace and connection for Studio tests that use installed model manifests."""

from contextlib import closing, contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch


@contextmanager
def isolated_catalog(studio):
    with TemporaryDirectory() as folder:
        work = Path(folder)
        with (
            patch.object(studio, "WORK", work),
            patch.object(studio, "DB", work / "catalog.sqlite"),
            patch.object(studio, "db", None, create=True),
            closing(studio.initialize(":memory:")),
        ):
            yield work
