"""Estimate scheduled-job credits from local Codex logs without making model calls."""
import json
import os
import re
import sqlite3
from collections import defaultdict
from contextlib import closing
from datetime import datetime
from pathlib import Path
from tempfile import NamedTemporaryFile

WEEK = 7 * 86_400_000
CACHE_VERSION = 2
# Published Work and Codex Standard credit rates per million tokens, Dec 2026.
# https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business
RATES = {
    "gpt-6.3-astra": (200, 10, 1000),
    "gpt-6.2-astra": (200, 10, 1000), "gpt-6.2-astra-law": (200, 10, 1000),
    "gpt-6.2-sol": (50, 2.5, 250), "gpt-6.1-sol": (50, 2.5, 250),
    "gpt-6.1-terra": (25, 1.25, 125), "gpt-6-astra": (250, 25, 1250),
    "gpt-6-astra-law": (250, 25, 1250), "gpt-6-sol": (50, 5, 250),
    "gpt-6-luna": (2.5, .25, 12.5), "gpt-5.6-sol": (125, 12.5, 750),
    "gpt-5.6-terra": (50, 5, 300), "gpt-5.6-luna": (5, .5, 30),
    "gpt-6-rosalind-research": (250, 25, 1250), "gpt-5.5-rosalind-research": (125, 12.5, 750),
    "gpt-5.5-rosalind-discovery": (125, 12.5, 750), "gpt-6-cyber": (500, 50, 2500),
    "gpt-5.5-cyber": (312.5, 31.25, 1562.5), "gpt-5.3-codex": (43.75, 4.375, 350),
    "gpt-5.2": (43.75, 4.375, 350), "gpt-image-2": (200, 10, 750),
}
UNATTRIBUTED = "_unattributed"
JOB_ID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,255}")
HEARTBEAT_ID = re.compile(r"<automation_id>\s*([a-zA-Z0-9_-]{1,256})\s*</automation_id>")
MARKERS = (
    b'"type":"task_started"', b'"type":"turn_context"', b'"type":"thread_settings_applied"',
    b'"type":"token_usage_record"', b'"type":"token_count"', b'<automation_id>', b'<decision>',
)


def state_database(codex_home):
    home = Path(os.environ.get("CODEX_SQLITE_HOME", codex_home))
    versions = {int(p.stem[6:]): p for p in home.glob("state_*.sqlite") if p.stem[6:].isdecimal()}
    return versions[max(versions)] if versions else None


def read_db(database):
    return sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)


def write_json(path, data):
    with NamedTemporaryFile(dir=path.parent, mode="w", delete=False) as stream:
        json.dump(data, stream, separators=(",", ":"))
    temp = Path(stream.name)
    try:
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def read_cache(path):
    try:
        cache = json.loads(path.read_text())
        if cache["version"] == CACHE_VERSION:
            return cache
    except (FileNotFoundError, ValueError, KeyError, TypeError):
        pass
    return {"version": CACHE_VERSION, "files": {}, "names": {}}


def heartbeat_id(event):
    if event.get("type") == "function_call_output" and (event.get("namespace"), event.get("name")) in {
            ("codex_app", "automation_update"), ("agent", "automation_run")}:
        contents = [event.get("output")]
    elif event.get("type") == "message" and event.get("role") == "user":
        contents = [part.get("text") for part in event.get("content", [])]
    else:
        return None
    for value in contents:
        if isinstance(value, str) and value.lstrip().startswith("<heartbeat"):
            match = HEARTBEAT_ID.search(value)
            if match and JOB_ID.fullmatch(match[1]):
                return match[1]
    return None


def scan_event(entry, record, cutoff):
    kind = record.get("type")
    data = record.get("payload")
    if not isinstance(data, dict):
        return
    typ = data.get("type")
    turn = data.get("turn_id")
    if kind == "turn_context":
        entry["model"] = data.get("model") or entry["model"]
        return
    if kind == "event_msg" and typ == "thread_settings_applied":
        entry["model"] = (data.get("thread_settings") or {}).get("model") or entry["model"]
        return

    stamp = int(datetime.fromisoformat(record["timestamp"]).timestamp() * 1000)
    if kind == "event_msg" and typ == "task_started":
        entry["turn"] = turn
        attr = data.get("turn_attribution") or {}
        trigger = attr.get("turn_trigger") or ""
        if turn and stamp >= cutoff and trigger.startswith("automation"):
            job_id = attr.get("automation_id") or ""
            entry["scheduled"][turn] = [stamp, job_id if isinstance(job_id, str) and JOB_ID.fullmatch(job_id) else None]
    elif kind == "response_item":
        if (data.get("role") == "assistant" and entry["turn"] in entry["scheduled"] and
                any(re.search(r"<decision>\s*NOTIFY\s*</decision>", part.get("text") or "")
                    for part in data.get("content", []))):
            entry.setdefault("alerts", {})[entry["turn"]] = stamp
        if (scheduled := entry["scheduled"].get(entry["turn"])) and not scheduled[1]:
            scheduled[1] = heartbeat_id(data)
    elif stamp >= cutoff and kind == "event_msg" and typ == "token_count":
        meter = data.get("rate_limits") or {}
        if meter.get("limit_id") != "codex":
            return
        for bucket in ("primary", "secondary"):
            window = meter.get(bucket) or {}
            if window.get("window_minutes") == 10_080 and isinstance(window.get("resets_at"), (int, float)):
                entry["meter"] = [stamp, int(window["resets_at"] * 1000)]
    elif stamp >= cutoff and kind == "token_usage_record" and entry["model"] != "codex-auto-review":
        if (response := data.get("response_id")) and (usage := data.get("usage")) and turn:
            cached = usage.get("cached_input_tokens", 0)
            entry["responses"][response] = [
                stamp, data.get("root_turn_id") or turn, turn, entry["model"],
                max(0, usage.get("input_tokens", 0) - cached), cached, usage.get("output_tokens", 0),
            ]


def scan(path, entry, cutoff):
    stat = path.stat()
    identity = [stat.st_dev, stat.st_ino]
    if (not entry or entry["identity"] != identity or entry["offset"] > stat.st_size
            or entry.get("modified", 0) > stat.st_mtime_ns):
        entry = {"identity": identity, "offset": 0, "responses": {}, "scheduled": {},
                 "turn": None, "model": None, "meter": None}
    if entry["offset"] == stat.st_size:
        return entry
    with path.open("rb") as stream:
        stream.seek(entry["offset"])
        while stream.tell() < stat.st_size:
            line = stream.readline()
            if not line.endswith(b"\n") or stream.tell() > stat.st_size:
                break
            entry["offset"] = stream.tell()
            if not any(marker in line for marker in MARKERS):
                continue
            try:
                record = json.loads(line)
            except ValueError:
                continue
            scan_event(entry, record, cutoff)
    entry["modified"] = stat.st_mtime_ns
    return entry


def estimate(files, thread_jobs, names, now):
    meters = [entry["meter"] for entry in files.values() if entry["meter"]]
    if not meters:
        return None
    _, ends_at = max(meters)
    starts_at = ends_at - WEEK
    scheduled = {turn: (thread, job_id) for thread, entry in files.items()
                 for turn, (_, job_id) in entry["scheduled"].items()}
    alerts = {}
    for thread, entry in files.items():
        for turn, stamp in entry.get("alerts", {}).items():
            if turn in scheduled and starts_at <= stamp <= now:
                job_id = scheduled[turn][1]
                choices = thread_jobs.get(thread, [])
                key = job_id or (choices[0] if len(choices) == 1 else UNATTRIBUTED)
                alerts[key] = max(alerts.get(key, 0), stamp)
    results = defaultdict(lambda: {"runs": set(), "credits": 0})
    seen = set()
    unpriced = 0
    for entry in files.values():
        for response, (stamp, root, turn, model, *counts) in entry["responses"].items():
            if response in seen or not starts_at <= stamp < min(ends_at, now + 1):
                continue
            scheduled_turn = root if root in scheduled else turn
            if scheduled_turn not in scheduled:
                continue
            seen.add(response)
            thread, job_id = scheduled[scheduled_turn]
            candidates = thread_jobs.get(thread, [])
            if not job_id:
                job_id = candidates[0] if len(candidates) == 1 else UNATTRIBUTED
            result = results[job_id]
            result["runs"].add(scheduled_turn)
            for key, count in zip(("fresh","cached","output"), counts):
                result[key] = result.get(key,0) + count
            rates = RATES.get(model)
            if rates is None:
                result["missing"] = True
                unpriced += 1
            else:
                result["credits"] += sum(count * rate for count, rate in zip(counts, rates)) / 1_000_000
    rows = []
    for job_id, result in sorted(results.items()):
        fallback = "Unattributed scheduled runs" if job_id == UNATTRIBUTED else job_id.replace("-", " ").replace("_", " ").capitalize()
        extra = {key:result[key] for key in ("fresh","cached","output")}
        if job_id in alerts:
            extra["lastAlert"] = alerts[job_id]
        if result.get("missing"):
            extra["incomplete"] = True
        rows.append({**extra, "id": job_id, "name": names.get(job_id) or fallback,
                     "runCount": len(result["runs"]), "creditCents": round(result["credits"] * 100)})
    return {"startsAt": starts_at, "endsAt": ends_at, "rows": rows, "unpricedCalls": unpriced}


def collect_usage(codex_home, state_dir, jobs, now):
    database = state_database(codex_home)
    if database is None:
        return None
    cutoff = now - WEEK - 2 * 86_400_000
    cache_path = state_dir / "usage-cache.json"
    cache = read_cache(cache_path)
    names = cache["names"]
    thread_jobs = defaultdict(list)
    for job in jobs:
        names[job["id"]] = job["name"]
        if thread := job.get("thread"):
            thread_jobs[thread].append(job["id"])
    with closing(read_db(database)) as connection:
        threads = list(connection.execute(
            "SELECT id, rollout_path, source FROM threads WHERE updated_at >= ? OR updated_at_ms >= ? OR recency_at_ms >= ?",
            (cutoff // 1000, cutoff, cutoff),
        ))
    files = {}
    for thread, location, source in threads:
        if source.startswith("{") and json.loads(source).get("subagent") == {"other": "guardian"}:
            continue
        path = Path(location)
        if not path.is_file():
            continue
        entry = scan(path, cache["files"].get(thread), cutoff)
        entry["responses"] = {response: details for response, details in entry["responses"].items() if details[0] >= cutoff}
        entry["scheduled"] = {turn: details for turn, details in entry["scheduled"].items() if details[0] >= cutoff}
        if "alerts" in entry:
            entry["alerts"] = {t: s for t, s in entry["alerts"].items() if s >= cutoff}
        files[thread] = entry
    updated = {**cache, "files": files}
    write_json(cache_path, updated)
    return estimate(files, thread_jobs, names, now)
