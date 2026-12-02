"""參考資源下載模型與 LoRA 的進度紀錄。

每次真正從網路下載就有一筆 records（kind='download'、character=''），由執行下載的同一個程序寫入，
各分頁經 records 同步讀到進度。下載不經任務佇列，不會擋住圖片生成。

狀態：running →（cancelling →）done | failed | cancelled。
- 進度最多每秒寫一次，每次立即提交，下載期間不留著交易。
- 取消只把狀態改成 cancelling；下載迴圈下一次寫進度時讀到就停下、刪掉暫存檔，再標成 cancelled。
- 程序被結束（服務重啟、電腦休眠）時紀錄會停在 running；超過 STALE 秒沒更新就視為已中斷，
  下次開始下載或呼叫 downloadsSweep 時改成 failed，並刪掉它留下的暫存檔。
- data 只放顯示用的資訊：來源只記網頁或主機名稱，不記下載網址、API Key 或帶憑證的網址。
"""

import json
from pathlib import Path
import re
import sqlite3
import threading
import time
import uuid

KIND = "download"
ACTIVE = ("running", "cancelling")
TICK = 1.0
STALE = 60
HEARTBEAT = 10
KEEP = 7 * 24 * 3600
PARTIAL = re.compile(r"tmp[0-9a-z_]+\.partial", re.I)
INTERRUPTED = "下載已中斷（服務重新啟動或電腦休眠），請重新下載"
BUSY = "這個檔案正在下載，請等它完成，或先在任務監控取消"
UNKNOWN = "下載失敗（{}），請重試"

# 測試替換成可控制的時鐘
now = time.time


class DownloadCancelled(Exception):
    """使用者取消了下載；安裝操作回傳 {"cancelled": True}，前端和失敗分開顯示。"""


class DownloadInterrupted(ValueError):
    """這筆紀錄已被當成中斷處理（例如電腦休眠後被別的下載清掉）；這個程序不再繼續寫入。"""


def _shared(studio):
    return (studio.ROOT / "shared_models").resolve()


def _relative(studio, path):
    try:
        return Path(path).resolve().relative_to(_shared(studio)).as_posix()
    except (OSError, ValueError):
        return None


def _remove_partial(studio, relative):
    """只刪 shared_models 底下、檔名是下載暫存格式的檔案；還開著（程序其實還活著）時刪不掉就留著。"""
    if not isinstance(relative, str) or not relative:
        return
    shared = _shared(studio)
    path = (shared / relative).resolve()
    if not path.is_relative_to(shared) or not PARTIAL.fullmatch(path.name):
        return
    try:
        if path.is_file():
            path.unlink()
    except OSError:
        pass


def _stale(data, at):
    try:
        return float(data.get("updated") or data.get("started") or 0) < at - STALE
    except (TypeError, ValueError):
        return True


def _sweep_locked(db, at):
    """在已開啟的寫入交易裡把過期的 running／cancelling 改成終止狀態；回傳要刪的暫存檔。"""
    partials = []
    for key, raw, status in db.execute(
            "select id,data,status from records where kind=? and status in ('running','cancelling')", (KIND,)).fetchall():
        data = json.loads(raw)
        if not _stale(data, at):
            continue
        # 使用者已按取消的就當作取消完成；其餘當作中斷失敗
        if status == "cancelling":
            data.pop("error", None)
            status = "cancelled"
        else:
            data["error"] = INTERRUPTED
            status = "failed"
        data["updated"] = at
        db.execute("update records set data=?,status=? where id=?", (json.dumps(data, ensure_ascii=False), status, key))
        partials.append(data.get("partial"))
    return partials


def sweep(studio):
    at = now()
    with studio.db:
        studio.db.execute("begin immediate")
        partials = _sweep_locked(studio.db, at)
    for relative in partials:
        _remove_partial(studio, relative)
    return len(partials)


def clear(studio):
    """清除已結束的下載紀錄；進行中的不動。"""
    sweep(studio)
    with studio.db:
        studio.db.execute("begin immediate")
        return studio.db.execute(
            "delete from records where kind=? and status not in ('running','cancelling')", (KIND,)).rowcount


def cancel(studio, key):
    at = now()
    with studio.db:
        studio.db.execute("begin immediate")
        row = studio.db.execute("select data,status from records where id=? and kind=?", (key, KIND)).fetchone()
        if not row:
            raise ValueError("找不到這筆下載紀錄")
        data, status = json.loads(row[0]), row[1]
        partial = None
        if status in ACTIVE and _stale(data, at):
            # 下載程序已經不在：直接標成取消，暫存檔也一起清掉
            data.update(updated=at)
            data.pop("error", None)
            studio.db.execute("update records set data=?,status='cancelled' where id=?",
                              (json.dumps(data, ensure_ascii=False), key))
            partial, status = data.get("partial"), "cancelled"
        elif status == "running":
            # 只改狀態欄，不碰 data：下載程序同時在寫進度
            studio.db.execute("update records set status='cancelling' where id=?", (key,))
            status = "cancelling"
    _remove_partial(studio, partial)
    return status


def start(studio, *, resource, art, name, file, target, source, total):
    """開始下載前登記一筆 running；同一個目標已有進行中的下載就拒絕，不平行下載。"""
    at = now()
    db = studio.db
    data = dict(resource=resource, art=art, name=name, file=file, target=target, source=source,
                received=0, total=total, speed=None, started=at, updated=at)
    key = uuid.uuid4().hex
    with db:
        db.execute("begin immediate")
        partials = _sweep_locked(db, at)
        db.execute("delete from records where kind=? and status not in ('running','cancelling') and created<?",
                   (KIND, at - KEEP))
        busy = db.execute(
            "select 1 from records where kind=? and status in ('running','cancelling') "
            "and lower(json_extract(data,'$.target'))=lower(?)", (KIND, target)).fetchone()
        if not busy:
            db.execute("insert into records values(?,?,?,?,?,?)",
                       (key, KIND, "", json.dumps(data, ensure_ascii=False), at, "running"))
    for relative in partials:
        _remove_partial(studio, relative)
    if busy:
        raise ValueError(BUSY)
    return Task(studio, key, data)


def _database_file(db):
    for _, name, file in db.execute("pragma database_list").fetchall():
        if name == "main":
            return file or None
    return None


class Task:
    def __init__(self, studio, key, data):
        self.studio, self.db, self.key, self.data = studio, studio.db, key, data
        self.written = data["started"]
        self.last = (data["started"], 0)
        # 背景執行緒看的：最後收到位元組的時間、資料庫裡的已下載量
        self.last_byte = data["started"]
        self.persisted = 0
        self.speed_cleared = False
        self.closed = False
        self.stop = threading.Event()
        self.beat = None
        file = _database_file(self.db)
        if file:
            self.beat = threading.Thread(target=self._heartbeat, args=(file,), daemon=True)
            self.beat.start()

    def _heartbeat(self, file):
        """主迴圈只在收到資料時寫進度。連線、等標頭、伺服器暫停送資料或下載後的核對都可能很久沒有新位元組，
        這裡另開連線補寫：停下前最後收到的量、停住太久時清掉速度，並定時更新 updated，紀錄才不會被誤判成中斷。
        程序結束時執行緒跟著消失，紀錄就會過期。"""
        try:
            db = sqlite3.connect(file, timeout=5)
        except sqlite3.Error:
            return
        beaten = self.written
        try:
            while not self.stop.wait(1):
                at = now()
                if at - max(self.written, beaten) < 2:
                    continue
                received = self.data.get("received", 0)
                stalled = at - self.last_byte >= HEARTBEAT and not self.speed_cleared
                if received == self.persisted and not stalled and at - max(self.written, beaten) < HEARTBEAT:
                    continue
                fields = ["'$.updated',?", "'$.received',?"] + (["'$.speed',null"] if stalled else [])
                try:
                    with db:
                        db.execute(f"update records set data=json_set(data,{','.join(fields)}) "
                                   "where id=? and status in ('running','cancelling')", (at, received, self.key))
                    beaten, self.persisted = at, received
                    self.speed_cleared = self.speed_cleared or stalled
                except sqlite3.Error:
                    pass
        finally:
            db.close()

    def _write_progress(self):
        """寫入進度並讀回狀態；使用者按了取消或紀錄已被當成中斷時停下。"""
        with self.db:
            self.db.execute("begin immediate")
            row = self.db.execute("select status from records where id=?", (self.key,)).fetchone()
            status = row[0] if row else None
            if status in ACTIVE:
                self.db.execute("update records set data=? where id=?",
                                (json.dumps(self.data, ensure_ascii=False), self.key))
        if status == "cancelling":
            raise DownloadCancelled()
        if status not in ACTIVE:
            raise DownloadInterrupted(INTERRUPTED)

    def expect(self, total):
        if total and not self.data.get("total"):
            self.data["total"] = total
            self.data["updated"] = now()
            self._write_progress()

    def attach(self, partial):
        self.data["partial"] = _relative(self.studio, partial)

    def advance(self, received, force=False):
        at = now()
        if self.data.get("total") and received > self.data["total"]:
            # 伺服器給的長度和實際內容不同（例如壓縮傳輸）：改成未知總量
            self.data["total"] = None
        if received != self.data.get("received"):
            self.last_byte = at
        self.data["received"] = received
        if not force and at - self.written < TICK:
            return
        then, before = self.last
        if at > then:
            rate = (received - before) / (at - then)
            previous = self.data.get("speed")
            self.data["speed"] = round(rate if previous is None else previous * 0.6 + rate * 0.4)
        self.last = (at, received)
        self.written = self.data["updated"] = at
        self._write_progress()
        self.persisted, self.speed_cleared = received, False

    def cancel_requested(self):
        row = self.db.execute("select status from records where id=?", (self.key,)).fetchone()
        return bool(row) and row[0] == "cancelling"

    def _finish(self, status, error=None):
        self.close()
        self.data.update(updated=now(), speed=None)
        if error:
            self.data["error"] = error
        else:
            self.data.pop("error", None)
        with self.db:
            self.db.execute("update records set data=?,status=? where id=?",
                            (json.dumps(self.data, ensure_ascii=False), status, self.key))

    def done(self):
        self.data["total"] = self.data.get("received")
        self._finish("done")

    def fail(self, message):
        self._finish("failed", message)

    def cancelled(self):
        self._finish("cancelled")

    def discard(self):
        """需要 Civitai 授權：這是請使用者提供金鑰，不算失敗的下載，紀錄直接刪掉。"""
        self.close()
        with self.db:
            self.db.execute("delete from records where id=?", (self.key,))

    def close(self):
        if not self.closed:
            self.closed = True
            self.stop.set()
            if self.beat:
                self.beat.join(timeout=6)


def failure_message(exc):
    return str(exc) if isinstance(exc, ValueError) and str(exc) else UNKNOWN.format(type(exc).__name__)
