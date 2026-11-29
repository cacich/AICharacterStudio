"""Windows file locks are released by the OS even if a process exits unexpectedly."""

from contextlib import contextmanager
from pathlib import Path
import msvcrt
import time

RUNTIME = Path(__file__).resolve().parents[1] / "runtime"


@contextmanager
def local_lock(name, wait=0):
    deadline = time.monotonic() + wait
    with (RUNTIME / (name + ".lock")).open("a+b") as fp:
        if fp.tell() == 0:
            fp.write(b"0")
            fp.flush()
        while True:
            fp.seek(0)
            try:
                msvcrt.locking(fp.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError as exc:
                if time.monotonic() >= deadline:
                    raise RuntimeError("GPU 或服務正在由另一項本機工作使用") from exc
                time.sleep(0.25)
        try:
            yield
        finally:
            fp.seek(0)
            msvcrt.locking(fp.fileno(), msvcrt.LK_UNLCK, 1)
