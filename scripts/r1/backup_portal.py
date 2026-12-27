#!/usr/bin/env python3
"""Offline portal backup. Stop ALL writers/uploads/jobs for the whole backup and keep
source trees under operator control. This flag is an operator assertion, not a service
stop or cross-resource snapshot. Only explicit SQLite and two media roots are in scope;
configuration, signing keys, sessions outside the DB and infrastructure are separate.
Use a private encrypted volume; SHA-256 detects corruption, not malicious replacement:
retain the printed manifest digest in a separate trusted location. Both commands require
a new output path on a trusted local filesystem. A hard kill may leave a hidden staging
directory for an operator to remove after inspection; it will not become the destination.
The checkpoint and extract-site commands are confined to a separate synthetic demo
space. They never install a candidate or start, stop or migrate an application.
"""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import stat
import sys
import tempfile
import time
import unicodedata
from contextlib import closing, contextmanager

FMT = 'hengyuan-portal-offline-v1'
CHUNK = 1024 * 1024
MAX_FILES = 50000
MAX_TOTAL = 32 * 1024**3
MAX_FILE = 4 * 1024**3
MAX_MANIFEST = 16 * 1024**2
ROOTS = ('private-media', 'public-media')
MEDIA = {'.pdf','.jpg','.jpeg','.png','.webp','.gif','.avif','.ico','.bmp','.svg','.tif','.tiff'}
RESERVED = {'CON','PRN','AUX','NUL',*(f'{p}{n}' for p in ('COM','LPT') for n in range(1,10))}

class Refused(ValueError): pass

def require(ok, msg):
    if not ok: raise Refused(msg)

def checked_path(p):
    p = Path(os.path.abspath(p))
    for node in [p,*p.parents]:
        require(not node.is_symlink() and not getattr(node,'is_junction',lambda:False)(), 'symlink or junction refused')
    return p

def distinct(*paths):
    for i,a in enumerate(paths):
        for b in paths[i+1:]:
            require(a!=b and a not in b.parents and b not in a.parents,'overlapping paths refused')

def segment(name):
    require(0<len(name)<=220 and not name.startswith('.') and name[-1] not in ' .'
            and not any(ord(c)<32 or c in '<>:"/\\|?*' for c in name)
            and name.split('.')[0].upper() not in RESERVED,'unsupported path or hidden file')

def inspect_file(p,cap=None):
    if cap is None: cap=MAX_FILE
    s=p.lstat()
    require(stat.S_ISREG(s.st_mode) and s.st_nlink==1 and s.st_size<=cap,'invalid, linked or oversized file')
    return s

def sig(s):
    return (s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns)

def inventory(root):
    checked_path(root)
    require(root.is_dir(),'missing media root')
    entries={}; keys=set()
    def walk(folder,depth):
        require(depth<=24,'directory depth limit')
        for p in folder.iterdir():
            segment(p.name)
            require(not p.is_symlink() and not getattr(p,'is_junction',lambda:False)(),'media link refused')
            rel=p.relative_to(root).as_posix()
            k=unicodedata.normalize('NFC',rel).casefold()
            require(k not in keys and len(keys)<MAX_FILES,'duplicate path or entry limit')
            keys.add(k)
            if p.is_dir():
                entries[rel]=None
                walk(p,depth+1)
            else:
                require(p.suffix.lower() in MEDIA,'unexpected non-media file; review source directory')
                entries[rel]=sig(inspect_file(p))
    walk(root,0)
    return entries

def transfer(src,dst):
    before=inspect_file(src)
    fd=os.open(src,os.O_RDONLY|getattr(os,'O_NOFOLLOW',0)|getattr(os,'O_BINARY',0))
    with os.fdopen(fd,'rb') as f, dst.open('xb') as out:
        opened=os.fstat(f.fileno())
        require(os.path.samestat(before,opened),'source changed on open')
        digest=hashlib.sha256()
        n=0
        while block:=f.read(CHUNK):
            n+=len(block);require(n<=before.st_size,'file grew during backup')
            digest.update(block);out.write(block)
        end=os.fstat(f.fileno())
        require(n==before.st_size and sig(end)==sig(before) and sig(src.lstat())==sig(before),'source changed during copy')
    return {'bytes':n,'sha256':digest.hexdigest()}

def sqlite_open(path,immutable=False):
    return sqlite3.connect(path.as_uri()+'?mode=ro'+('&immutable=1' if immutable else ''),uri=True,timeout=5)

def check_db(db):
    deadline=time.monotonic()+300
    db.set_progress_handler(lambda:int(time.monotonic()>deadline),10000)
    db.execute('PRAGMA trusted_schema=OFF')
    require(db.execute('PRAGMA integrity_check(1)').fetchone()==('ok',),'SQLite integrity check failed')
    require(db.execute('PRAGMA foreign_key_check').fetchone() is None,'SQLite foreign key check failed')
    require(db.execute('SELECT count(*) FROM sqlite_schema WHERE type=\'table\'').fetchone()[0]>0,'empty database')

def snapshot(src,dst):
    inspect_file(src)
    with closing(sqlite_open(src)) as db,closing(sqlite3.connect(dst)) as out:
        size=db.execute('PRAGMA page_size').fetchone()[0]
        deadline=time.monotonic()+300
        def progress(status,remaining,total):
            require(total*size<=MAX_FILE and time.monotonic()<deadline,'SQLite backup limit or timeout')
        db.backup(out,pages=256,progress=progress,sleep=.05)
        out.execute('PRAGMA journal_mode=DELETE')
        check_db(out)
    return {'bytes':inspect_file(dst).st_size,'sha256':hashpath(dst)}

def hashpath(path):
    with path.open('rb') as f:
        h=hashlib.sha256()
        while block:=f.read(CHUNK): h.update(block)
        return h.hexdigest()

def publish(tmp,target):
    # Neither os.replace nor POSIX rename() is safe here: both can replace a newly created empty target.
    if os.name=='nt':
        tmp.rename(target)
        return
    libc=ctypes.CDLL(None,use_errno=True)
    if hasattr(libc,'renameat2'):
        rc=libc.renameat2(-100,os.fsencode(tmp),-100,os.fsencode(target),1) # Linux RENAME_NOREPLACE
    elif sys.platform=='darwin' and hasattr(libc,'renamex_np'):
        rc=libc.renamex_np(os.fsencode(tmp),os.fsencode(target),4) # Darwin RENAME_EXCL
    else: raise Refused('atomic no-replace publication unsupported on this platform')
    if rc: raise OSError(ctypes.get_errno(),'atomic no-replace publication refused')

@contextmanager
def staged(target):
    require(target.parent.is_dir() and not target.exists(),'target must not already exist')
    tmp=Path(tempfile.mkdtemp(prefix='.portal-staging-',dir=target.parent))
    try:
        yield tmp
        publish(tmp,target)
    finally:
        if tmp.exists(): shutil.rmtree(tmp)

def source_layout(roots):
    all_entries={}
    for name,root in roots.items():
        for rel,n in inventory(root).items(): all_entries[name+'/'+rel]=n
    require(len(all_entries)<=MAX_FILES and sum(n[2] if n else 0 for n in all_entries.values())<=MAX_TOTAL,'media inventory exceeds limits')
    return all_entries

def media_copy(roots,layout,tmp):
    records={}
    for name in ROOTS: (tmp/name).mkdir()
    for rel,n in sorted(layout.items()):
        name,sub=rel.split('/',1)
        if n is None:
            (tmp/rel).mkdir()
            records[rel]=None
        else:
            records[rel]=transfer(roots[name]/sub,tmp/rel)
            require(records[rel]['bytes']==n[2] and sig(inspect_file(roots[name]/sub))==n,'source size changed')
    return records

def backup(args):
    require(args.offline_confirmed,'stop all writers and pass --offline-confirmed')
    db,pub,priv,to=map(checked_path,(args.db,args.public_media,args.private_media,args.out))
    distinct(db,pub,priv,to)
    segment(db.name)
    require(db.suffix.lower() in {'.db','.sqlite','.sqlite3'},'explicit SQLite database file required')
    for suffix in ('-wal','-shm','-journal'):
        side=checked_path(str(db)+suffix)
        if side.exists(): inspect_file(side)
    roots=dict(zip(ROOTS,(priv,pub)))
    layout=source_layout(roots)
    def source_state():
        # The WAL contains committed pages. SHM is a rebuildable lock/index file.
        state={'':sig(inspect_file(db))}
        for suffix in ('-wal','-journal'):
            side=Path(str(db)+suffix)
            if side.exists(): state[suffix]=sig(inspect_file(side))
        return state
    state=source_state()
    with staged(to) as tmp:
        if '-wal' in state:
            # Even a read-only SQLite connection can touch the source WAL.
            # Let SQLite reconstruct its index and read committed frames only
            # on a private copy. Keep the original identity and time checks.
            with tempfile.TemporaryDirectory(dir=tmp) as scratch:
                copy=Path(scratch)/'source.sqlite'
                for suffix,expected in state.items():
                    source=Path(str(db)+suffix)
                    require(sig(inspect_file(source))==expected,'source changed before copy')
                    transfer(source,Path(str(copy)+suffix))
                require(source_state()==state,'source changed during backup; stop all writers')
                dbinfo=snapshot(copy,tmp/'portal.sqlite')
        else:
            dbinfo=snapshot(db,tmp/'portal.sqlite')
        require(dbinfo['bytes']+sum(n[2] if n else 0 for n in layout.values())<=MAX_TOTAL,'aggregate size limit')
        records=media_copy(roots,layout,tmp)
        require(source_layout(roots)==layout and source_state()==state,'source changed during backup; stop all writers')
        records['portal.sqlite']=dbinfo
        raw=(json.dumps({'format':FMT,'entries':records},ensure_ascii=False,sort_keys=True,indent=1)+'\n').encode()
        require(len(raw)<=MAX_MANIFEST,'manifest size limit')
        (tmp/'manifest.json').write_bytes(raw)
    return summary(records,hashlib.sha256(raw).hexdigest())

def summary(records,digest):
    files=[v for v in records.values() if v is not None]
    return {'manifest_sha256':digest,'files':len(files),'bytes':sum(v['bytes'] for v in files)}

def no_duplicates(pairs):
    m={}
    for k,v in pairs:
        require(k not in m,'duplicate manifest key')
        m[k]=v
    return m

def restore(args):
    root,to=map(checked_path,(args.backup,args.out))
    distinct(root,to)
    require(root.is_dir() and set(p.name for p in root.iterdir())=={*ROOTS,'portal.sqlite','manifest.json'},'unexpected backup inventory')
    path=root/'manifest.json'
    inspect_file(path,MAX_MANIFEST)
    with path.open('rb') as src: raw=src.read(MAX_MANIFEST+1)
    require(len(raw)<=MAX_MANIFEST,'manifest size limit')
    digest=hashlib.sha256(raw).hexdigest()
    if args.expected_manifest_sha256:require(digest==args.expected_manifest_sha256.lower(),'manifest digest mismatch')
    m=json.loads(raw,object_pairs_hook=no_duplicates)
    require(isinstance(m,dict) and m.get('format')==FMT and set(m)=={'format','entries'} and isinstance(m['entries'],dict),'invalid manifest')
    roots={name:root/name for name in ROOTS}
    layout=source_layout(roots);dbsize=inspect_file(root/'portal.sqlite').st_size
    require(dbsize+sum(n[2] if n else 0 for n in layout.values())<=MAX_TOTAL,'aggregate size limit')
    require(set(m['entries'])=={'portal.sqlite',*layout},'missing or unexpected entries')
    with staged(to) as tmp:
        records=media_copy(roots,layout,tmp)
        records['portal.sqlite']=transfer(root/'portal.sqlite',tmp/'portal.sqlite')
        require(records==m['entries'],'content digest or size mismatch')
        with closing(sqlite_open(tmp/'portal.sqlite',True)) as db: check_db(db)
    return summary(records,digest)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    commands=p.add_subparsers(dest='command',required=True)
    b=commands.add_parser('backup')
    for arg in ('db','private-media','public-media','out'): b.add_argument('--'+arg,required=True)
    b.add_argument('--offline-confirmed',action='store_true')
    r=commands.add_parser('restore')
    for arg in ('backup','out'): r.add_argument('--'+arg,required=True)
    r.add_argument('--expected-manifest-sha256')
    point=commands.add_parser('checkpoint',help='seal an offline synthetic recovery point')
    site=commands.add_parser('extract-site',help='extract one approved site to a fresh private directory')
    for cmd in (point,site):
        cmd.add_argument('--space',required=True)
        cmd.add_argument('--offline-confirmed',action='store_true')
    point.add_argument('--owner',required=True)
    point.add_argument('--retention-days',type=int,required=True)
    point.add_argument('--offsite',choices=['unknown','recorded'],default='unknown')
    point.add_argument('--loss-target-ms',type=int)
    point.add_argument('--duration-target-ms',type=int)
    site.add_argument('--point-id',required=True)
    site.add_argument('--expected-point-sha256',required=True)
    site.add_argument('--site',required=True)
    site.add_argument('--window',required=True)
    args=p.parse_args();start=time.monotonic()
    if args.command in ('checkpoint','extract-site'):
        if __package__: from .continuity import run
        else: from continuity import run
        return run(args)
    try: result=(backup if args.command=='backup' else restore)(args)
    except (OSError,ValueError,sqlite3.Error,RecursionError) as exc:
        print('Refused: '+str(exc),file=sys.stderr);return 2
    print(json.dumps({**result,'elapsed_seconds':round(time.monotonic()-start,4)}))
    return 0

if __name__=='__main__': sys.exit(main())
