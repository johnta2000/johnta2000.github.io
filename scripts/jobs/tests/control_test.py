import json
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import control


class Changes(unittest.TestCase):
    def test_checked(self):
        thread='10000000-0000-4000-8000-000000000001'
        base=dict(id='fixture',name='Test',status='ACTIVE',kind='heartbeat',prompt='Test job',
                  target_thread_id=thread,rrule='FREQ=HOURLY;INTERVAL=6')
        jobs=[dict(id='fixture',thread=thread,status='ACTIVE',schedule='Every 6 hours')]
        change=dict(jobId='fixture',thread=thread,hours=12,model='gpt-6.2-sol',effort='low',
                    status='PAUSED',requestedAt=int(time.time()*1000)-1,
                    baseline=json.dumps(['ACTIVE','Every 6 hours',None,None]))
        with tempfile.TemporaryDirectory() as folder,patch.object(control,'ROOT',Path(folder)):
            path=Path(folder)/'fixture'/'automation.toml'
            path.parent.mkdir()
            path.write_text(''.join(f'{k} = {json.dumps(v)}\n' for k,v in base.items()))
            settings,update=control.checked(change,jobs)
            self.assertEqual(settings,dict(model='gpt-6.2-sol',effort='low'))
            self.assertEqual(update['rrule'],'FREQ=HOURLY;INTERVAL=12')
            self.assertEqual(update['prompt'],base['prompt'])
            self.assertEqual(update['status'],'PAUSED')
            for bad in [dict(effort='oops'),dict(requestedAt=0),dict(hours=0),dict(model='bad'),dict(thread='wrong')]:
                with self.assertRaises(ValueError):
                    control.checked(change|bad,jobs)
            with self.assertRaises(ValueError):
                control.checked(change,jobs+jobs)
