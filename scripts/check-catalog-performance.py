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
        if os.environ.get("STUDIO_TEST_HISTORY") == "1":
            history_check(db, url, owner, http)
    finally:
        db.close()
        http.close()


def history_check(db, url, owner, http):
    """Compare the same 5,000 finished jobs and all images, including JSON decoding."""
    job = dict(task="generate", prompt="fixture garden " * 170, negative="haze " * 80,
               seed=42, loras=[dict(name="weight", strength=1.0)], workflowId="fixture",
               completedNodes=[str(i) for i in range(20)], log="fixture.log")
    with db:
        db.executemany(
            "insert into records values(?,?,?,?,?,?)",
            ((f"history{i}", "job", owner, json.dumps(dict(job, result=[f"img{i+1}"])), i, "done")
             for i in range(5000)),
        )
        db.execute("update records set data=json_set(data,'$.parameters',json('{}'),"
                   "'$.job','history'||(cast(substr(id,4) as integer)-1)) where kind='image'")
    timings = {False: [], True: []}
    sizes = {}
    for sample in range(6):
        brief = bool(sample % 2)
        params = {"sync": "1", "scope": "all"}
        if brief:
            params["jobs"] = "summary"
        t0 = perf_counter()
        res = http.get(url + "/api/records", params=params, timeout=30)
        res.raise_for_status()
        records = res.json()["records"]
        timings[brief].append((perf_counter() - t0) * 1000)
        sizes[brief] = len(res.content)
        jobs = [r["data"] for r in records if r["id"].startswith("history")]
        assert len(jobs) == 5000 and all(bool(j.get("_catalogSummary")) == brief for j in jobs)
        assert all(j["result"] and j["workflowId"] == "fixture" and j["loras"] for j in jobs)
        assert all(("prompt" not in j if brief else j["prompt"] == job["prompt"]) for j in jobs)
    assert sizes[True] < sizes[False] * 0.55
    detail = http.get(url + "/api/records", params={"scope": "job", "id": "history1"}, timeout=10)
    detail.raise_for_status()
    assert detail.json()[0]["data"]["prompt"] == job["prompt"]
    print(f"5,000 jobs + catalog, median full {sizes[False]:,} bytes / {median(timings[False]):.1f} ms, "
          f"summary {sizes[True]:,} bytes / {median(timings[True]):.1f} ms")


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
        desktop.goto(url + "/desktop/#/characters")
        expect(desktop.get_by_text("Fixture 0", exact=True).first).to_be_attached(
            timeout=60000
        )
        # An independent database writer sends no browser notification.
        with db:
            db.execute(
                "update records set data=json_set(data,'$.name','Changed fixture') where id=?",
                (owner,),
            )
        start = perf_counter()
        expect(desktop.locator("text=Changed fixture").first).to_be_attached(timeout=15000)
        print(
            f"external commit to the desktop view: {(perf_counter() - start) * 1000:.0f} ms (character name)"
        )


if __name__ == "__main__":
    check(Path(sys.argv[1]), sys.argv[2])
