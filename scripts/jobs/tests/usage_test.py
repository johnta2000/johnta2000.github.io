import json
from pathlib import Path
import sqlite3
import sys
import unittest
from datetime import datetime, timezone
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import usage

NOW = 1_800_000_000_000
RESET = NOW + 86_400_000


def event(kind, stamp, **payload):
    return {"type": kind, "timestamp": datetime.fromtimestamp(stamp / 1000, timezone.utc).isoformat(), "payload": payload}


def started(turn, trigger="automation_heartbeat_scheduled"):
    return event("event_msg", NOW - 5000, type="task_started", turn_id=turn,
                 turn_attribution={"turn_trigger": trigger})


def heartbeat(job_id, as_user=False):
    contents = f"<heartbeat>\n<automation_id>{job_id}</automation_id>\n</heartbeat>"
    if as_user:
        return event("response_item", NOW - 4900, type="message", role="user", content=[{"text": contents}])
    return event("response_item", NOW - 4900, type="function_call_output", name="automation_update",
                 namespace="codex_app", output=contents)


def receipt(response, turn, *, root=None, stamp=NOW - 2000):
    return event("token_usage_record", stamp, response_id=response, turn_id=turn, root_turn_id=root,
                 usage={"input_tokens":10_000, "cached_input_tokens":5000, "output_tokens":1000})


def meter(reset=RESET, stamp=NOW - 1000):
    return event("event_msg", stamp, type="token_count", rate_limits={"limit_id":"codex",
                 "primary":{"window_minutes":10_080, "resets_at":reset // 1000}})


def append(path, *events):
    with path.open("a") as f:
        for item in events:
            f.write(json.dumps(item, separators=(",", ":")) + "\n")


class UsageTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.state = self.home / "sync"
        self.state.mkdir()
        self.db = sqlite3.connect(self.home / "state_5.sqlite")
        self.addCleanup(self.db.close)
        self.db.execute("CREATE TABLE threads (id, rollout_path, source, updated_at, updated_at_ms, recency_at_ms)")
        override = patch.dict("os.environ", {"CODEX_SQLITE_HOME": str(self.home)})
        override.start()
        self.addCleanup(override.stop)

    def stream(self, thread, *events, source="vscode"):
        path = self.home / (thread + ".jsonl")
        append(path, *events)
        self.db.execute("INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?)", (thread, str(path), source, NOW//1000, NOW, NOW))
        self.db.commit()
        return path

    def report(self, jobs, when=NOW):
        return usage.collect_usage(self.home, self.state, jobs, when)

    def test_shared_chats_removed_jobs_and_workers_preserve_the_cycle_total(self):
        sol = event("turn_context", NOW - 4000, model="gpt-6.2-sol")
        astra = event("turn_context", NOW - 4000, model="gpt-6.2-astra")
        main = self.stream("shared", started("first"), heartbeat("job-a", as_user=True), sol, receipt("a1", "first"),
                           started("second"), heartbeat("job-b"), astra, receipt("b1", "second"), meter(),
                           started("manual", "composer"), receipt("interactive", "manual"))
        self.stream("worker", started("child", "subagent"), sol, receipt("a1","child",root="first"),
                    receipt("a2","child",root="first"))
        self.stream("reviewer", astra, receipt("review","child",root="first"), source='{"subagent":{"other":"guardian"}}')
        jobs = [{"id":"job-a","name":"Task A","thread":"shared"}, {"id":"job-b","name":"Task B","thread":"shared"}]
        report = self.report(jobs)
        self.assertEqual([{k:v for k,v in r.items() if k not in ("fresh","cached","output")} for r in report["rows"]], [
            {"id":"job-a","name":"Task A","runCount":1,"creditCents":102},
            {"id":"job-b","name":"Task B","runCount":1,"creditCents":205},
        ])
        self.assertEqual(report, self.report(jobs))
        append(main, started("third"), heartbeat("job-a"), sol, receipt("a3", "third"))
        current = self.report(jobs[:1])
        self.assertEqual([{k:v for k,v in r.items() if k not in ("fresh","cached","output")} for r in current["rows"]], [
            {"id":"job-a","name":"Task A","runCount":2,"creditCents":154},
            {"id":"job-b","name":"Task B","runCount":1,"creditCents":205},
        ])
        append(main, meter(RESET + usage.WEEK, RESET + 1000))
        self.assertEqual(self.report(jobs[:1], RESET + 2000)["rows"], [])

    def test_shared_agent_heartbeat(self):
        signal = heartbeat("job-b")
        signal["payload"].update(name="automation_run", namespace="agent")
        self.stream("both",started("first"),signal,event("turn_context",NOW-4000,model="gpt-6.3-astra"),receipt("one","first"),meter())
        jobs=[{"id":i,"name":i,"thread":"both"} for i in ("job-a","job-b")]
        self.assertEqual(self.report(jobs)["rows"][0]["id"],"job-b")

    def test_astra_and_notification(self):
        self.stream("chat", started("first"), heartbeat("job"), event("turn_context",NOW-4000,model="gpt-6.3-astra"),
                    receipt("response","first"),meter(),
                    event("response_item",NOW-10,type="message",role="assistant",
                          content=[{"text":"<heartbeat><decision>NOTIFY</decision></heartbeat>"}]))
        row=self.report([])["rows"][0]
        self.assertEqual((row["creditCents"],row["lastAlert"],row["fresh"],row["cached"],row["output"]),
                         (205,NOW-10,5000,5000,1000))

    def test_no_meter_and_missing_rate_do_not_become_invented_usage(self):
        main = self.stream("chat", started("first"), heartbeat("job"), receipt("response", "first"))
        self.assertIsNone(self.report([]))
        append(main, meter())
        result = self.report([])
        self.assertEqual(result["rows"], [{"id":"job","name":"Job","runCount":1,"creditCents":0,"incomplete":True,"fresh":5000,"cached":5000,"output":1000}])
        self.assertEqual(result["unpricedCalls"], 1)


if __name__ == "__main__":
    unittest.main()
