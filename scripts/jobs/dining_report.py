"""Submit a dining check from stdin. The Mac sync agent retries queued reports."""
import json
import os
from pathlib import Path
import sys
import tempfile
import time
from urllib.request import Request, urlopen
from uuid import uuid4

STATE = Path.home() / "Library/Application Support/John Ta Jobs"
OUTBOX = STATE / "dining-outbox"
ENDPOINT = "https://brilliant-ibex-653.convex.site/dining-report"


def enqueue(job_id, report):
    if not isinstance(report, dict) or not report.get("results"):
        raise ValueError("A report needs at least one checked target.")
    report["jobId"] = job_id
    report.setdefault("checkedAt", int(time.time() * 1000))
    data = json.dumps(report, allow_nan=False).encode()
    if len(data) > 16000:
        raise ValueError("Report exceeds upload limit.")
    OUTBOX.mkdir(mode=0o700, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=OUTBOX, delete=False) as temp:
        temp.write(data)
        temp.flush()
        os.fsync(temp.fileno())
    Path(temp.name).replace(OUTBOX / f"{uuid4().hex}.json")


def flush():
    failed = 0
    for path in sorted(OUTBOX.glob("*.json")):
        try:
            data = path.read_bytes()
        except FileNotFoundError:
            continue  # A concurrent sync already delivered it.
        key = (STATE / "upload-key").read_text().strip()
        request = Request(ENDPOINT, data, {"Content-Type": "application/json", "Authorization": "Bearer " + key})
        try:
            with urlopen(request, timeout=15) as response:
                if response.status != 204:
                    raise OSError("Unexpected upload response.")
            path.unlink(missing_ok=True)
        except OSError:
            failed += 1
    if failed:
        raise OSError(f"{failed} dining report(s) saved for retry.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: dining_report.py AUTOMATION_ID < report.json")
    enqueue(sys.argv[1], json.load(sys.stdin))
    flush()
    print("Dining check synced.")
