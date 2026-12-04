"""Publish only recurring-job metadata to the owner's jobs database."""
import hashlib
import json
import os
import sqlite3
import sys
import time
import tomllib
from contextlib import closing
from datetime import datetime
from pathlib import Path
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ENDPOINT = "https://brilliant-ibex-653.convex.site/inventory"
STATE = Path.home() / "Library/Application Support/John Ta Jobs"
DAYS = dict(zip("MO TU WE TH FR SA SU".split(), "Mon Tue Wed Thu Fri Sat Sun".split()))


def schedule(rule):
    try:
        fields = dict(part.split("=", 1) for part in rule.removeprefix("RRULE:").split(";"))
        freq = fields.pop("FREQ")
        unit = {"MINUTELY": "minute", "HOURLY": "hour", "DAILY": "day", "WEEKLY": "week", "MONTHLY": "month"}[freq]
        interval = int(fields.pop("INTERVAL", "1"))
        label = "Every " + (unit if interval == 1 else f"{interval} {unit}s")
        if days := fields.pop("BYDAY", ""):
            selected = [DAYS[day] for day in days.split(",")]
            if len(set(selected)) == 7 and interval == 1 and freq in {"DAILY", "WEEKLY"}:
                label = "Every day"
            elif days == "MO,TU,WE,TH,FR" and interval == 1 and freq in {"DAILY", "WEEKLY"}:
                label = "Weekdays"
            else:
                label += " · " + ", ".join(selected)
        if dates := fields.pop("BYMONTHDAY", ""):
            label += " · day " + dates.replace(",", ", ")
        if hours := fields.pop("BYHOUR", ""):
            minutes = fields.pop("BYMINUTE", "0")
            times = [datetime(2000, 1, 1, int(hour), int(minute)).strftime("%I:%M %p").lstrip("0")
                     for hour in hours.split(",") for minute in minutes.split(",")]
            label += " · " + ", ".join(times) + " PT"
        if until := fields.pop("UNTIL", ""):
            end = datetime.strptime(until, "%Y%m%dT%H%M%SZ").replace(tzinfo=ZoneInfo("UTC"))
            label += " · through " + end.astimezone(ZoneInfo("America/Los_Angeles")).strftime("%b %d, %Y")
        if fields.pop("BYSECOND", "0") != "0" or fields:
            raise ValueError("Custom schedule")
        return label
    except (KeyError, ValueError):
        return "Custom schedule · see Codex"


def thread_settings(codex_home, thread_ids):
    if not thread_ids:
        return {}
    paths = Path(os.environ.get("CODEX_SQLITE_HOME", codex_home)).glob("state_*.sqlite")
    databases = {int(path.stem[6:]): path for path in paths if path.stem[6:].isdecimal()}
    if not databases:
        return {}
    database = databases[max(databases)]
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        parameters = ",".join("?" for _ in thread_ids)
        return {
            thread: (model, effort) for thread, model, effort in db.execute(
                f"SELECT id, model, reasoning_effort FROM threads WHERE id IN ({parameters})", thread_ids
            )
        }


def collect(root):
    if not root.is_dir():
        raise RuntimeError("Automation directory unavailable")
    paths = sorted(root.glob("*/automation.toml"))
    automations = []
    for path in paths:
        with path.open("rb") as stream:
            automations.append(tomllib.load(stream))
    thread_ids = sorted({data["target_thread_id"] for data in automations if data.get("target_thread_id")})
    settings = thread_settings(root.parent, thread_ids)
    jobs = []
    for data in automations:
        job = {key: data[key] for key in ("id", "name", "status")}
        job["schedule"] = schedule(data["rrule"])
        if thread := data.get("target_thread_id"):
            job["thread"] = thread
        thread_model, thread_effort = settings.get(thread, (None, None))
        if model := data.get("model") or thread_model:
            job["model"] = model
        if effort := data.get("reasoning_effort") or thread_effort:
            job["reasoningEffort"] = effort
        jobs.append(job)
    if paths != sorted(root.glob("*/automation.toml")):
        raise RuntimeError("Directory changed during sync")
    return jobs


def main(force=False):
    now = int(time.time() * 1000)
    jobs = collect(Path(os.environ.get("CODEX_HOME", Path.home() / ".codex")) / "automations")
    digest = hashlib.sha256(json.dumps(jobs, sort_keys=True).encode()).hexdigest()
    cache = STATE / "last-sync.json"
    previous = json.loads(cache.read_text()) if cache.exists() else {}
    if not force and previous.get("digest") == digest and now - previous["checkedAt"] < 3600000:
        return
    payload = json.dumps({"jobs": jobs, "checkedAt": now}).encode()
    request = Request(ENDPOINT, payload, headers={"Content-Type": "application/json",
                      "Authorization": "Bearer " + (STATE / "upload-key").read_text().strip()})
    with urlopen(request, timeout=20) as response:
        if response.status != 204:
            raise RuntimeError("Upload failed")
    temp = cache.with_suffix(".tmp")
    temp.write_text(json.dumps({"digest": digest, "checkedAt": now, "count": len(jobs)}))
    temp.replace(cache)
    print(f"Synced {len(jobs)} jobs")


if __name__ == "__main__":
    failed = False
    force = False
    try:
        from dining_schedule import relay
        force = relay()
    except Exception as error:
        print(f"Dining schedule sync failed ({type(error).__name__}). Will retry.", file=sys.stderr)
        failed = True
    try:
        main(force)
    except Exception as error:
        print(f"Jobs sync failed ({type(error).__name__}). Will retry.", file=sys.stderr)
        failed = True
    try:
        from dining_report import flush
        flush()
    except Exception as error:
        print(f"Dining sync failed ({type(error).__name__}). Will retry.", file=sys.stderr)
        failed = True
    sys.exit(1 if failed else 0)
