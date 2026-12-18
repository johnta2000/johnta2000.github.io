import json,sys,tempfile,time,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import mac_jobs as m
import sync

class LocalReports(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root=Path(self.tmp.name)
        self.spec=dict(thread='chat',rule='FREQ=HOURLY;INTERVAL=12',report='demo')
        self.key='sample'
        self.path=root/self.key/'automation.toml'
        self.path.parent.mkdir()
        self.path.write_text('id="sample"\nstatus="ACTIVE"\ntarget_thread_id="chat"')
        config=root/'config.json'
        config.write_text(json.dumps({self.key:self.spec}))
        fixture=patch.multiple(m,ROOT=root,STATE=root,CONFIG=config)
        fixture.start()
        self.addCleanup(fixture.stop)
        self.now=time.time()
    def pause(self):
        self.path.write_text(self.path.read_text().replace('ACTIVE','PAUSED'))
    def test_verified_guard_and_controls(self):
        with patch.object(m,'collect',return_value={'status':'healthy'}) as collect:
            m.tick(self.key,self.spec,self.now)
            m.tick(self.key,self.spec,self.now+50000)
            self.assertEqual(collect.call_count,1)
            self.pause()
            job=dict(id=self.key,thread='chat')
            m.overlay(job,dict(status='PAUSED'),sync.schedule)
            self.assertEqual(job['model'],'mac-script')
            m.apply(dict(thread='chat',hours=6,status='PAUSED'),job)
            m.tick(self.key,self.spec,self.now+50000)
            self.assertEqual(collect.call_count,1)
            m.apply(dict(thread='chat',status='ACTIVE'),job)
            m.tick(self.key,self.spec,self.now+50000)
            self.assertEqual(collect.call_count,2)
            with self.assertRaises(ValueError):
                m.apply(dict(thread='chat',model='bad'),job)
    def test_change_failure_and_recovery(self):
        self.pause()
        ok=dict(status='healthy')
        with patch.object(m,'collect',side_effect=[ok,ValueError(),ValueError(),ok]),patch.object(m.subprocess,'run') as queue:
            for n in range(4):
                m.tick(self.key,self.spec,self.now+43200*n+1)
            self.assertEqual(queue.call_count,2)
            self.assertEqual(m.read(m.path_for(self.key))['count'],4)
    def test_single_trial(self):
        m.write_json(m.path_for(self.key),{'trialRetry':self.now,'next':0,'rule':self.spec['rule'],'report':{'status':'failed'}})
        with patch.object(m,'collect',return_value=dict(status='healthy')) as collect:
            for delta in (-1,3,350):
                m.tick(self.key,self.spec,self.now+delta)
            self.assertEqual(collect.call_count,1)
            self.assertTrue(m.read(m.path_for(self.key))['verified'])
    def test_daily(self):
        a=m.datetime(2026,12,18,16,30,tzinfo=m.PT)
        n=m.next_due('FREQ=DAILY;BYHOUR=8,12,16;BYMINUTE=0;BYSECOND=0',a.timestamp())
        self.assertEqual(m.datetime.fromtimestamp(n,m.PT),m.datetime(2026,12,19,8,tzinfo=m.PT))
