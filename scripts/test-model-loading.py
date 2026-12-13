"""Run model validation, startup and completion regressions without a GPU or any service."""
from pathlib import Path
import os
import sqlite3
import sys
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import Mock, call, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import worker


class ModelLoading(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        patches = patch.multiple(worker, create=True, ROOT=self.root, db=db)
        patches.start()
        self.addCleanup(patches.stop)
        self.job = worker.Job.__new__(worker.Job)
        self.job.char = "1" * 32
        self.job.id = "2" * 32
        self.job.p = {"prompt": "fixture"}
        self.job.folder = self.root
        self.job.cancel = self.root / "cancel"
        self.job.report = Mock()
        self.weights = self.root / "shared_models"
        self.weights.mkdir()

    def model(self, filename):
        f = self.weights / filename
        f.write_bytes(filename.encode())
        return {"path": filename, "sha256": worker.digest(f)}

    def test_cold_parallel_cached_and_replaced(self):
        a, b = self.model("a"), self.model("b")
        barrier = threading.Barrier(2, timeout=4)
        digest = worker.digest

        def together(file):
            barrier.wait()
            return digest(file)

        with patch.object(worker, "digest", side_effect=together) as cold:
            self.job.verify([a, a, b])
            self.assertEqual(cold.call_count, 2)
        changes = worker.db.total_changes
        with patch.object(worker, "digest", side_effect=AssertionError("unexpected read")):
            self.job.verify([b, a])
            self.assertEqual(worker.db.total_changes, changes)
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                self.job.verify([dict(a, sha256=b["sha256"])])
        file = self.weights / "a"
        stamp = file.stat().st_mtime_ns
        file.write_bytes(b"b")
        os.utime(file, ns=(stamp, stamp + 2_000_000_000))
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            self.job.verify([a])
        self.job.verify([dict(a, sha256=b["sha256"])])
        self.assertEqual(worker.db.total_changes, changes + 1)

    def test_inconsistent_or_mutated_file_cannot_partially_commit(self):
        a, b = self.model("a"), self.model("b")
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            self.job.verify([a, dict(a, sha256=b["sha256"])])
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            self.job.verify([a, dict(b, sha256=a["sha256"])])
        digest = worker.digest

        def change(file):
            result = digest(file)
            if file.name == "a":
                file.write_bytes(b"new content")
            return result

        with patch.object(worker, "digest", side_effect=change):
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                self.job.verify([a, b])
        self.assertEqual(worker.db.execute("select count(*) from verified_models").fetchone(), (0,))

    @patch.object(worker, "anima_weights", return_value=([], {}))
    @patch.object(worker, "generation_references", return_value={})
    @patch.object(worker, "build", return_value=({}, {}))
    def test_overlap_wait_cancel_and_error(self, build, _refs, _weights):
        started, verified, ready = threading.Event(), threading.Event(), threading.Event()

        def start(action):
            self.assertEqual(action, "start")
            started.set()
            self.assertTrue(verified.wait(4))
            ready.set()

        def verify(_):
            self.assertTrue(started.wait(4))
            verified.set()

        self.job.service = start
        self.job.verify = verify
        self.job.run = Mock(side_effect=lambda *_: ready.is_set())
        self.assertTrue(self.job.generate())
        self.job.cancel.touch()
        with self.assertRaises(InterruptedError):
            self.job.generate()
        self.job.cancel.unlink()
        self.job.service = Mock(side_effect=RuntimeError("offline"))
        with self.assertRaisesRegex(RuntimeError, "offline"):
            self.job.generate()
        self.assertEqual(self.job.run.call_count, 1)
        self.assertEqual(build.call_count, 1)

    @patch.object(worker, "requests")
    @patch.object(worker.time, "sleep")
    def test_success_precedes_history_and_cancel_stops_prompt(self, sleep, http):
        def signal(ready, finished):
            finished.set()
            ready.set()

        self.job.watch_progress = signal
        self.job.register = Mock(return_value="image")
        post = http.post.return_value
        post.ok = True
        post.json.return_value = {"prompt_id": "pid"}
        img = {"type": "output", "filename": "out.png"}
        history = {"pid": {"status": {"status_str": "success"}, "outputs": {"1": {"images": [img]}}}}
        http.get.return_value.json.side_effect = [{}, {}, history]
        http.get.return_value.content = b"fixture"
        self.assertEqual(self.job.run({}, {}, []), ["image"])
        self.assertEqual(sleep.call_args_list, [call(0.04), call(0.04)])
        self.assertEqual(self.job.register.call_count, 1)
        self.job.cancel.touch()
        with self.assertRaises(InterruptedError):
            self.job.run({}, {}, [])
        self.assertEqual([arg.args[0] for arg in http.post.call_args_list[-2:]],
                         [worker.URL + "/queue", worker.URL + "/interrupt"])
        self.assertEqual(self.job.register.call_count, 1)

    @patch.object(worker, "requests")
    def test_no_websocket_still_reads_failure(self, http):
        self.job.watch_progress = lambda ready, finished: ready.set()
        http.post.return_value.json.return_value = {"prompt_id": "pid"}
        http.get.return_value.json.return_value = {
            "pid": {"status": {"status_str": "error", "messages": ["fixture error"]}}}
        with self.assertRaisesRegex(RuntimeError, "fixture error"):
            self.job.run({}, {}, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
