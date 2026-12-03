"""Relay approved frequency changes to the existing dining chat and native scheduler."""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import tomllib
from urllib.request import Request, urlopen
from uuid import UUID

STATE = Path.home() / "Library/Application Support/John Ta Jobs"
ROOT = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex")) / "automations"
ENDPOINT = "https://brilliant-ibex-653.convex.site/dining-schedules"
DESKTOP_CLI = Path("/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex")
INTERVALS = {30, 60, 180, 360, 720, 1440}
# Nothing entered on the website becomes chat text or a shell command.
SIGNAL = ('Apply the pending Dining Watch frequency changes from the private dashboard. '
          'Run python3 "/Users/johnta/Library/Application Support/John Ta Jobs/dining_schedule.py" plan '
          'and apply only the returned updates with the native automation_update action. '
          'An empty list means there is nothing to apply. Read the plan again after applying to catch newer choices. '
          'Then run the installed sync.py beside that helper to confirm the effective schedule on the dashboard.')


def requests():
    key = (STATE / "upload-key").read_text().strip()
    req = Request(ENDPOINT, b"", {"Authorization": "Bearer " + key})
    with urlopen(req, timeout=15) as response:
        return json.load(response)


def plan(change):
    job_id = change["jobId"]
    minutes, daily_hour = change["minutes"], change["dailyHour"]
    if (not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,127}", job_id) or
            minutes not in INTERVALS or type(daily_hour) is not int or not 0 <= daily_hour < 24):
        raise ValueError("Unsupported dining schedule.")
    with (ROOT / job_id / "automation.toml").open("rb") as stream:
        job = tomllib.load(stream)
    thread = job.get("target_thread_id", "")
    if (job.get("id") != job_id or job.get("kind") != "heartbeat" or str(UUID(thread)) != thread or
            f'dining_schedule.py" plan {job_id}' not in job["prompt"]):
        raise ValueError("This automation does not manage its schedule through Dining Watch.")
    fields = dict(part.split("=", 1) for part in job["rrule"].removeprefix("RRULE:").split(";"))
    until = fields.get("UNTIL", "")
    if not re.fullmatch(r"\d{8}T\d{6}Z", until):
        raise ValueError("Dining watches require their existing deadline.")
    if minutes == 1440:
        rule = f"FREQ=DAILY;BYHOUR={daily_hour};BYMINUTE=0;BYSECOND=0"
    elif minutes == 30:
        rule = "FREQ=MINUTELY;INTERVAL=30"
    else:
        rule = f"FREQ=HOURLY;INTERVAL={minutes // 60}"
    rule += ";UNTIL=" + until
    defaults = {"INTERVAL": "1", "BYSECOND": "0"}
    wanted = dict(part.split("=", 1) for part in rule.split(";"))
    if (defaults | fields) == (defaults | wanted):
        return None
    update = {k: job[k] for k in ("id", "kind", "name", "prompt", "status")}
    update.update(mode="update", destination="thread", targetThreadId=thread, rrule=rule)
    if job.get("notification_policy"):
        update["notificationPolicy"] = job["notification_policy"]
    return update


def relay():
    changes = requests()
    if not changes:
        return False
    # Queue once per saved revision. If the Mac cannot resume the chat right
    # away, its ordinary reservation heartbeat also checks the same live plan.
    cache = STATE / "dining-schedule-queued.json"
    sent = json.loads(cache.read_text()) if cache.exists() else {}
    previous = sent.copy()
    threads = {}
    matched = False
    for change in changes:
        try:
            update = plan(change)
        except FileNotFoundError:
            # A removed watch disappears from the next inventory upload.
            continue
        if not update:
            matched = matched or change["needsSync"]
            sent.pop(change["jobId"], None)
        elif sent.get(change["jobId"]) != change["revision"]:
            threads.setdefault(update["targetThreadId"], []).append(change)
    for thread, group in threads.items():
        cli = shutil.which("codex") or str(DESKTOP_CLI)
        subprocess.run([cli, "queue", "--resume", "--thread", thread, "--message", SIGNAL],
                       check=True, timeout=45, stdout=subprocess.DEVNULL)
        sent.update({c["jobId"]: c["revision"] for c in group})
    if sent != previous:
        with tempfile.NamedTemporaryFile(dir=STATE, mode="w", delete=False) as temp:
            json.dump(sent, temp)
        Path(temp.name).replace(cache)
    return matched


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3) or sys.argv[1] != "plan":
        sys.exit("Usage: dining_schedule.py plan [AUTOMATION_ID]")
    changes = requests()
    if len(sys.argv) == 3:
        changes = [c for c in changes if c["jobId"] == sys.argv[2]]
    print(json.dumps([update for change in changes if (update := plan(change))]))
