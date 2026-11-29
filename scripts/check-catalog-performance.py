"""Integration fixture for Go TestCatalogIntegration. All writes target its disposable database."""

from io import BytesIO
import json
import os
from pathlib import Path
import sqlite3
from secrets import randbelow
from statistics import median
import subprocess
import sys
from time import perf_counter, sleep
from urllib.parse import parse_qs, urlsplit

import requests


def check(root, url):
    if (root / ".catalog-test-fixture").read_text() != "disposable":
        raise ValueError("Expected a disposable Go integration fixture")
    db = sqlite3.connect(root / "workspace/database/studio.sqlite")
    http = requests.Session()
    http.trust_env = False

    def sync(cursor="", owner=None):
        params = {
            "scope": "all" if owner is None else "project",
            "sync": "1",
            "since": cursor,
        }
        if owner is not None:
            params["character"] = owner
        start = perf_counter()
        res = http.get(url + "/api/records", params=params, timeout=30)
        res.raise_for_status()
        return res.json(), len(res.content), (perf_counter() - start) * 1000

    def post(op, data):
        return http.post(url + "/api/" + op, json=data, timeout=20)

    try:
        characters = [f"{n:032x}" for n in range(1, 101)]
        owner, other = characters[:2]
        data = json.dumps(
            dict(
                name="fixture",
                caption="catalog fixture caption " * 12,
                source="Official",
                width=512,
                height=512,
            )
        )
        with db:
            db.executemany(
                "insert into records values(?,?,?,?,?,?)",
                (
                    (
                        c,
                        "character",
                        c,
                        json.dumps(
                            dict(
                                name=f"Fixture {i}",
                                game="Fixture",
                                trigger=f"fixture{i}",
                            )
                        ),
                        i,
                        "",
                    )
                    for i, c in enumerate(characters)
                ),
            )
            db.executemany(
                "insert into records values(?,?,?,?,?,?)",
                (
                    (f"img{i}", "image", characters[i % 100], data, i, "Pending Review")
                    for i in range(9900)
                ),
            )
        full, size, elapsed = sync()
        assert full["reset"] and len(full["records"]) == 10000
        cursor = full["cursor"]
        project = sync(owner=owner)[0]
        destination = sync(owner=other)[0]
        lengths, timings = [], []
        for n in range(11):
            with db:
                db.execute(
                    "update records set status=? where id='img0'", (f"review{n}",)
                )
            delta, length, ms = sync(cursor)
            assert not delta["reset"] and [r["id"] for r in delta["records"]] == [
                "img0"
            ]
            assert not delta["deleted"]
            lengths.append(length)
            timings.append(ms)
            cursor = delta["cursor"]
        print(
            f"10,000 records: full {size:,} bytes / {elapsed:.1f} ms; single change median {median(lengths):,.0f} bytes / {median(timings):.1f} ms"
        )
        with db:
            db.execute("update records set character=? where id='img0'", (other,))
        assert sync(project["cursor"], owner)[0]["deleted"] == ["img0"]
        assert [r["id"] for r in sync(destination["cursor"], other)[0]["records"]] == [
            "img0"
        ]
        with db:
            db.execute("delete from records where id='img0'")
        assert sync(cursor)[0]["deleted"] == ["img0"]
        cursor = sync()[0]["cursor"]
        db.execute("delete from records where id='img1'")
        db.rollback()
        assert sync(cursor)[0] == dict(
            cursor=cursor, reset=False, records=[], deleted=[]
        )
        with db:
            db.execute("update records set status='new' where kind='image'")
        assert sync(cursor)[0]["reset"] and sync("other:3")[0]["reset"]
        assert db.execute("select count(*) from record_changes").fetchone()[0] == 4096

        # A conflict on a warm process must not poison its next transaction.
        for _ in range(3):
            assert (
                post(
                    "character",
                    dict(id=owner, name="New", expectedFields={"name": "stale"}),
                ).status_code
                == 409
            )
            assert post("desktop", dict(op="state")).ok
        sample = []
        for _ in range(7):
            start = perf_counter()
            post("desktop", {"op": "state"}).raise_for_status()
            sample.append((perf_counter() - start) * 1000)
        cli = []
        for _ in range(3):
            start = perf_counter()
            subprocess.run(
                [sys.executable, root / "backend/studio.py", "desktop"],
                input=b'{"op":"state"}',
                capture_output=True,
                check=True,
            )
            cli.append((perf_counter() - start) * 1000)
        print(
            f"state read median: fresh CLI {median(cli):.1f} ms; warm HTTP {median(sample):.1f} ms"
        )
        if os.environ.get("STUDIO_TEST_BROWSER") == "1":
            browser_check(db, url, owner)
        if os.environ.get("STUDIO_TEST_GPU") == "1":
            gpu_check(root, url, owner, http)
    finally:
        db.close()
        http.close()


def gpu_check(root, url, owner, http):
    from PIL import Image, ImageStat

    project = Path(__file__).resolve().parents[1]
    # Use the installed models, interpreter and GPU lock; isolate all catalog writes.
    # Only the entry script in the temporary Go fixture is replaced.
    assert (
        root.resolve() != project
        and (root / "workspace/database/studio.sqlite").is_file()
    )
    (root / "backend/worker.py").write_text(
        "from pathlib import Path\nimport sys\n"
        f"sys.path.insert(0,{str(project / 'backend')!r})\n"
        "import studio, worker\n"
        f"worker.WORK=studio.WORK=Path({str(root / 'workspace')!r})\n"
        "worker.db=studio.initialize(studio.WORK/'database/studio.sqlite')\n"
        "worker.execute(sys.argv[1])\n",
        encoding="utf8",
    )
    subprocess.run(
        [sys.executable, project / "scripts/comfy-service.py", "start"], check=True
    )
    queue = http.get("http://127.0.0.1:8189/queue", timeout=5).json()
    if queue["queue_running"] or queue["queue_pending"]:
        raise RuntimeError("ComfyUI queue is busy")
    devices = http.get("http://127.0.0.1:8189/system_stats", timeout=5).json()[
        "devices"
    ]
    assert any(device["type"] == "cuda" for device in devices)
    for _ in range(2):
        start = perf_counter()
        response = http.post(
            url + "/api/enqueue",
            json=dict(
                character=owner,
                task="generate",
                baseModel="anima",
                mode="text",
                seed=randbelow(2**32),
                prompt="a small blue clockwork robot in a garden",
                width=512,
                height=512,
                steps=8,
            ),
            timeout=30,
        )
        response.raise_for_status()
        job = response.json()["result"]
        while perf_counter() - start < 240:
            response = http.get(
                url + "/api/records",
                params={"scope": "activeJobs", "previous": job},
                timeout=5,
            )
            response.raise_for_status()
            record = next(r for r in response.json() if r["id"] == job)
            if record["status"] == "done":
                break
            if record["status"] not in ("queued", "running"):
                raise RuntimeError(record["data"].get("error", record["status"]))
            sleep(0.1)
        else:
            raise TimeoutError("GPU measurement did not complete")
        res = http.get(url + "/files/" + record["data"]["result"][0], timeout=15)
        res.raise_for_status()
        with Image.open(BytesIO(res.content)) as image:
            assert (
                image.size == (512, 512)
                and max(ImageStat.Stat(image.convert("RGB")).stddev) > 1
            )
        print(
            f"real GPU HTTP enqueue to decoded image: {perf_counter() - start:.2f} s; peak {record['data'].get('peakVramMiB')} MiB"
        )


def browser_check(db, url, owner):
    from playwright.sync_api import expect, sync_playwright

    with (
        sync_playwright() as pw,
        pw.chromium.launch(channel="msedge", headless=True) as browser,
    ):
        desktop = browser.new_page(reduced_motion="reduce")
        web = browser.new_page(reduced_motion="reduce")
        web.add_init_script(
            f"localStorage.setItem('studio.character', {json.dumps(owner)})"
        )
        web.add_init_script("""window.WebSocket = class extends WebSocket {
            constructor(...args) { super(...args); window.testSocket = this }
        }""")
        desktop.goto(url + "/desktop/#/characters")
        expect(desktop.get_by_text("Fixture 0", exact=True).first).to_be_attached(
            timeout=60000
        )
        web.goto(url + "/#/jobs")
        expect(web.locator(".empty-panel").first).to_be_visible()
        # An independent database writer sends no browser notification.
        with db:
            db.execute(
                "update records set data=json_set(data,'$.name','Changed fixture') where id=?",
                (owner,),
            )
            db.execute(
                "insert into records values('benchJob','job',?,?,99999,'done')",
                (owner, '{"task":"tag"}'),
            )
        start = perf_counter()
        milliseconds = []
        for page, selector in [
            (desktop, "text=Changed fixture"),
            (web, ".job-state .tone-success"),
        ]:
            limit = page.locator(selector).first
            expect(limit).to_be_attached(timeout=15000)
            milliseconds.append((perf_counter() - start) * 1000)
        print(
            f"external commit to both views: {max(milliseconds):.0f} ms (desktop character + web job status)"
        )

        # No second write or focus event will wake the page after this failed delta.
        cursors = []

        def interrupt_once(route):
            params = parse_qs(urlsplit(route.request.url).query)
            if params.get("scope") != ["project"]:
                return route.continue_()
            cursors.append(params.get("since"))
            if len(cursors) == 1:
                return route.fulfill(status=503, body="temporary catalog read failure")
            route.continue_()

        web.route("**/api/records?**", interrupt_once)
        with db:
            db.execute("update records set status='cancelled' where id='benchJob'")
        expect(web.locator(".job-state .badge").first).to_have_text("cancelled", timeout=15000)
        assert len(cursors) >= 2 and cursors[0] and cursors[0] == cursors[1], cursors
        print("one failed records read recovered on the same cursor without a second write")

        web.evaluate("window.testSocket.close()")
        with db:
            previous = db.execute("select version from catalog_revision where domain='job'").fetchone()[0]
            db.execute("update records set status='stopped' where id='benchJob'")
            db.execute("update catalog_revision set version=? where domain='job'", (previous,))
            db.execute("update catalog_identity set epoch=lower(hex(randomblob(16)))")
        expect(web.locator(".job-state .badge").first).to_have_text("stopped", timeout=15000)
        print("reconnection detected a replaced catalog with matching revision numbers")


if __name__ == "__main__":
    check(Path(sys.argv[1]), sys.argv[2])
