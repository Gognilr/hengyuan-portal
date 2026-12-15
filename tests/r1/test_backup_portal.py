import contextlib
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

TOOL=Path(__file__).resolve().parents[2]/'scripts/r1/backup_portal.py'
SPEC=importlib.util.spec_from_file_location('portal_backup',TOOL)
mod=importlib.util.module_from_spec(SPEC);SPEC.loader.exec_module(mod)

class BackupPortalTest(unittest.TestCase):
    def setUp(self):
        self.tmp=TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.d=Path(self.tmp.name);self.pr=self.d/'private';self.pu=self.d/'public';self.db=self.d/'app.sqlite'
        self.pr.mkdir();self.pu.mkdir();(self.pr/'empty-folder').mkdir()
        (self.pr/'same.pdf').write_bytes(b'SYNTHETIC-PRIVATE')
        (self.pu/'same.pdf').write_bytes(b'SYNTHETIC-PUBLIC')
        with contextlib.closing(sqlite3.connect(self.db)) as c:
            c.execute('create table role(name text primary key)')
            c.execute('create table inbox(id int, owner text references role(name))')
            c.execute("insert into role values ('test-business')")
            c.execute("insert into inbox values (1,'test-business')");c.commit()
        self.ba=self.d/'backup';self.out=self.d/'restored'
    def cli(self,*args,ok=True):
        p=subprocess.run([sys.executable,str(TOOL),*map(str,args)],capture_output=True,text=True,timeout=15)
        if ok:self.assertEqual(p.returncode,0,p.stderr);return json.loads(p.stdout)
        self.assertNotEqual(p.returncode,0);return p.stderr
    def b(self,confirm=True,ok=True):
        return self.cli('backup','--db',self.db,'--private-media',self.pr,'--public-media',self.pu,'--out',self.ba,*(['--offline-confirmed'] if confirm else []),ok=ok)
    def r(self,*extra,ok=True):
        return self.cli('restore','--backup',self.ba,'--out',self.out,*extra,ok=ok)
    def test_round_trip_with_wal(self):
        with contextlib.closing(sqlite3.connect(self.db)) as c:
            c.execute('pragma journal_mode=WAL');c.execute('pragma wal_autocheckpoint=0')
            c.execute("insert into inbox values(2,'test-business')");c.commit()
            self.assertTrue(Path(str(self.db)+'-wal').exists())
            b=self.b()
        restored=self.r('--expected-manifest-sha256',b['manifest_sha256'])
        self.assertEqual(restored['files'],3)
        for name,expect in [('private-media',self.pr),('public-media',self.pu)]:
            self.assertEqual((self.out/name/'same.pdf').read_bytes(),(expect/'same.pdf').read_bytes())
        self.assertTrue((self.out/'private-media/empty-folder').is_dir())
        with contextlib.closing(sqlite3.connect(self.out/'portal.sqlite')) as c:
            self.assertEqual(c.execute('select count(*) from inbox').fetchone(),(2,))
        print('\nsynthetic evidence', {'backup':b,'restore':restored}, file=sys.stderr, flush=True)
    def test_db_corruption_and_foreign_keys(self):
        with contextlib.closing(sqlite3.connect(self.db)) as c:
            c.execute("insert into inbox values(2,'missing')");c.commit()
        self.b(ok=False);self.assertFalse(self.ba.exists())
        self.db.write_bytes(b'Not SQLite');self.b(ok=False);self.assertFalse(self.ba.exists())
    def test_existing_targets_and_flag(self):
        self.b(False,False);self.assertFalse(self.ba.exists())
        self.b();self.b(ok=False);self.out.mkdir();self.r(ok=False)
        (self.out/'keep').write_bytes(b'keep');self.r(ok=False);self.assertEqual((self.out/'keep').read_bytes(),b'keep')
    def test_tamper_and_anchor(self):
        self.b();self.r('--expected-manifest-sha256','0'*64,ok=False)
        (self.ba/'public-media/same.pdf').write_bytes(b'corrupted');self.r(ok=False);self.assertFalse(self.out.exists())
    def test_unknown_entry_and_path_injection(self):
        self.b();m=self.ba/'manifest.json';data=json.loads(m.read_text())
        data['entries']['../other.pdf']=None;m.write_text(json.dumps(data))
        self.r(ok=False);self.assertFalse(self.out.exists())
    def test_bad_input_types_and_boundaries(self):
        (self.pr/'.env').touch();self.b(ok=False);(self.pr/'.env').unlink()
        (self.pr/'link.pdf').symlink_to(self.pu/'same.pdf');self.b(ok=False);(self.pr/'link.pdf').unlink()
        os.link(self.pu/'same.pdf',self.pr/'link.pdf');self.b(ok=False);(self.pr/'link.pdf').unlink()
        (self.pr/'Same.pdf').touch()
        if len(list(self.pr.glob('*.pdf')))>1:self.b(ok=False)
        self.ba=self.pr/'nested-output';self.b(ok=False);self.assertFalse(self.ba.exists())
    def test_interruption_and_publication_race(self):
        with self.assertRaises(KeyboardInterrupt):
            with mod.staged(self.out) as d:
                (d/'partial').touch();raise KeyboardInterrupt()
        self.assertFalse(self.out.exists());self.assertFalse(list(self.d.glob('.portal-staging-*')))
        with self.assertRaises(OSError):
            with mod.staged(self.out): self.out.mkdir()
        self.assertEqual(list(self.out.iterdir()),[])
    def test_bounded_input(self):
        with patch.object(mod,'MAX_FILES',1),self.assertRaises(mod.Refused):mod.inventory(self.pr)
        with patch.object(mod,'MAX_FILE',3):
            with self.assertRaises(mod.Refused):mod.transfer(self.pr/'same.pdf',self.d/'new')
if __name__=='__main__':unittest.main()
