import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import dining_schedule as scheduler


class ScheduleTest(unittest.TestCase):
    def test_frequency_relay_only_signals_typed_changes_for_enrolled_watches(self):
        job = "sample-dinner"
        thread = "12345678-1234-1234-1234-123456789abc"
        original = "FREQ=DAILY;BYHOUR=10;BYMINUTE=0;BYSECOND=0;UNTIL=20990101T075959Z"
        change = dict(jobId=job, minutes=60, dailyHour=10, revision=1, needsSync=True)
        with tempfile.TemporaryDirectory() as temp, patch.object(scheduler, "ROOT", Path(temp)), \
                patch.object(scheduler, "STATE", Path(temp)), patch.object(scheduler, "requests", return_value=[change]), \
                patch.object(scheduler.subprocess, "run") as queue:
            location = Path(temp) / job / "automation.toml"
            location.parent.mkdir()
            config = dict(id=job, name="Test dinner", kind="heartbeat", rrule=original, status="PAUSED",
                          target_thread_id=thread, prompt=f'Use "dining_schedule.py" plan {job}')
            def write():
                location.write_text("\n".join(f"{key} = {json.dumps(value)}" for key, value in config.items()))
            write()
            output = scheduler.plan(change)
            self.assertEqual(output["rrule"], "FREQ=HOURLY;INTERVAL=1;UNTIL=20990101T075959Z")
            self.assertEqual((output["status"], output["prompt"], output["targetThreadId"]),
                             (config["status"], config["prompt"], thread))
            self.assertFalse(scheduler.relay())
            self.assertFalse(scheduler.relay())
            self.assertEqual(queue.call_count, 1)
            self.assertEqual(queue.call_args.args[0][1:], ["queue", "--resume", "--thread", thread, "--message", scheduler.SIGNAL])
            self.assertEqual(scheduler.plan(dict(change, minutes=1440)), None)
            config["rrule"] = output["rrule"]
            write()
            self.assertTrue(scheduler.relay())
            self.assertEqual(scheduler.plan(dict(change, minutes=1440))["rrule"], original)
            self.assertFalse(scheduler.plan(dict(change, minutes=30))["rrule"].startswith("FREQ=DAILY"))
            self.assertRaises(ValueError, scheduler.plan, dict(change, jobId="../other"))
            config["prompt"] = "Unrelated watch"
            write()
            self.assertRaises(ValueError, scheduler.plan, change)


if __name__ == "__main__":
    unittest.main()
