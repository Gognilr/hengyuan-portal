"""Migrate a verified, *restored offline copy* into a new SQLite file. Never migrate the source in place."""
import argparse, collections, hashlib, json, os, secrets, sqlite3, struct, subprocess, tempfile, time
from pathlib import Path
from contextlib import closing
from urllib.parse import quote

ROOT=Path(__file__).resolve().parents[2]
G0='20261209_101516_g0_initial'
def ro(path):
    return closing(sqlite3.connect('file:'+quote(str(path),safe='/')+'?mode=ro&immutable=1',uri=True))
def q(name): return '"'+name.replace('"','""')+'"'
def check(c):
    if c.execute('PRAGMA integrity_check').fetchall()!=[('ok',)] or c.execute('PRAGMA foreign_key_check').fetchone():
        raise ValueError('R1_SQLITE_INTEGRITY_OR_REFERENCE_FAILURE')
def manifest_rows(c):
    return c.execute('SELECT name,batch FROM payload_migrations ORDER BY name').fetchall()
def known_history(markers,expected):
    if [x[0] for x in markers]!=[x[0] for x in expected]:return False
    last=0
    for _,batch in markers:
        if type(batch)!=int or batch<1 or batch<last or batch>last+1:return False
        last=batch
    return True
def schema(c):
    objects=c.execute("SELECT type,name,sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY name").fetchall()
    result={}
    for kind,name,stmt in objects:
        if kind!='table':
            if kind in ('view','trigger'):result[(kind,name)]=stmt
            continue
        columns={x[1]:(x[2].upper(),x[3],x[4],x[5],x[6]) for x in c.execute('PRAGMA table_xinfo('+q(name)+')')}
        fk=collections.defaultdict(list)
        for i,seq,t,fr,to,upd,dele,match in c.execute('PRAGMA foreign_key_list('+q(name)+')'):
            fk[i].append((seq,t,fr,to,upd,dele,match))
        ix={}
        for _,idx,unique,origin,partial in c.execute('PRAGMA index_list('+q(name)+')'):
            spec=tuple((r[2],r[3],r[4],r[5]) for r in c.execute('PRAGMA index_xinfo('+q(idx)+')'))
            ix[idx]=(unique,origin,partial,spec)
        # This bridge accepts the known application schema. Never adopt arbitrary triggers,
        # view definitions, virtual/generated tables, new CHECKs or partial/expression indexes.
        import re
        extras=sorted(re.findall(r'\b(?:CHECK|COLLATE|GENERATED|VIRTUAL|STRICT|WITHOUT\s+ROWID|AUTOINCREMENT)\b',stmt or '',re.I))
        if any(token.upper()!='AUTOINCREMENT' for token in extras):
            raise ValueError('R1_UNREVIEWED_TABLE_CONSTRAINT')
        if any(z[2] or any(x[0] is None and x[3] for x in z[3]) for z in ix.values()):
            raise ValueError('R1_UNSUPPORTED_INDEX')
        result[(kind,name)]=(columns,tuple(sorted(tuple(sorted(v)) for v in fk.values())),ix,extras)
    return result
def row_hash(row):
    h=hashlib.sha256()
    for x in row:
        if x is None:b=b'n'
        elif isinstance(x,bytes):b=b'b'+x
        elif isinstance(x,str): b=b's'+x.encode('utf8')
        elif isinstance(x,int): b=b'i'+str(x).encode('ascii')
        elif isinstance(x,float): b=b'f'+struct.pack('>d',x)
        else:raise ValueError('unsupported SQLite storage class')
        h.update(len(b).to_bytes(8,'big'));h.update(b)
    return h.digest()
def business_digest(c,old_schema):
    summary={}
    for (kind,table),description in old_schema.items():
        if kind!='table' or table=='payload_migrations':continue
        cols=sorted(description[0]); names=','.join(map(q,cols))
        # SQLite sorts on its own temporary storage; bounded Python memory for large copies.
        order=','.join(q(x)+' COLLATE BINARY' for x in cols)
        rows=c.execute('SELECT '+names+' FROM '+q(table)+' ORDER BY '+order)
        digest=hashlib.sha256(); n=0
        for row in rows: digest.update(row_hash(row));n+=1
        summary[table]=(n,digest.hexdigest())
    return summary
def worker(path,mode):
    env={**os.environ,'PORTAL_PROFILE':'production','NODE_ENV':'production','NEXT_TELEMETRY_DISABLED':'1',
         'PAYLOAD_SECRET':secrets.token_hex(32),'DATABASE_URI':path.as_uri(),'PORTAL_R1_MIGRATION_COPY':str(path),
         'PORTAL_MEDIA_DIR':str(path.parent/'isolated-media')}
    for name in ('PAYLOAD_CONFIG_PATH','PAYLOAD_DROP_DATABASE','PAYLOAD_MIGRATING','PORTAL_DEMO_DIR'):
        env.pop(name,None)
    cp=subprocess.run(['node','--import','tsx','scripts/r1/migrate-copy.ts',mode],cwd=ROOT,env=env,
                      stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=600)
    if cp.returncode:raise RuntimeError('R1_MIGRATION_WORKER_FAILED (status '+str(cp.returncode)+')')
def no_links(path):
    if any(p.is_symlink() for p in [path,*path.parents]):raise ValueError('R1_SYMLINK_REFUSED')
def upgrade(source,out):
    start=time.monotonic(); source=Path(source).absolute();out=Path(out).absolute()
    no_links(source);no_links(out)
    if not source.is_file() or out.exists() or source==out or not out.parent.is_dir():
        raise ValueError('R1_REQUIRE_EXISTING_OFFLINE_SOURCE_AND_NEW_DESTINATION')
    if any(Path(str(source)+s).exists() for s in ('-wal','-shm','-journal')):
        raise ValueError('R1_USE_CLEAN_RESTORED_SNAPSHOT_NOT_LIVE_DB')
    with tempfile.TemporaryDirectory(dir=out.parent,prefix='.r1-upgrade-') as temp:
        work=Path(temp)
        baseline=work/'baseline.sqlite'; head=work/'head.sqlite'; target=work/'candidate.sqlite'
        baseline.touch(mode=0o600);head.touch(mode=0o600);target.touch(mode=0o600)
        worker(baseline,'baseline');worker(head,'target')
        with ro(baseline) as c: g0=schema(c);g0_mark=manifest_rows(c)
        with ro(head) as c: target_schema=schema(c);target_mark=manifest_rows(c)
        if g0_mark!=[(G0,1)] or len(target_mark)<2:raise ValueError('R1_REFERENCE_STEPS_MISSING')
        with ro(source) as original, closing(sqlite3.connect(target)) as dest:
            check(original);actual=schema(original);markers=manifest_rows(original)
            if actual==target_schema and known_history(markers,target_mark): mode='already-current'
            elif actual==g0 and markers==g0_mark:mode='g0-initial'
            elif actual==g0 and (markers==[] or markers==[('dev',-1)]):mode='g0-equivalent-push'
            elif 1<len(markers)<len(target_mark) and known_history(markers,target_mark[:len(markers)]):
                intermediate=work/'known-intermediate.sqlite';intermediate.touch(mode=0o600)
                worker(intermediate,'prefix:'+str(len(markers)))
                with ro(intermediate) as reviewed:
                    if schema(reviewed)!=actual:raise ValueError('R1_UNKNOWN_SCHEMA_OR_MIGRATION_HISTORY')
                mode='registered-intermediate'
            else:raise ValueError('R1_UNKNOWN_SCHEMA_OR_MIGRATION_HISTORY')
            before=business_digest(original,actual); original.backup(dest)
        if mode=='g0-equivalent-push':
            with closing(sqlite3.connect(target)) as dest, dest:
                if markers:dest.execute("DELETE FROM payload_migrations WHERE name='dev' AND batch=-1")
                dest.execute('INSERT INTO payload_migrations(name,batch) VALUES (?,1)',(G0,))
        if mode!='already-current':worker(target,'target')
        with ro(target) as dest:
            check(dest)
            if schema(dest)!=target_schema or not known_history(manifest_rows(dest),target_mark):
                raise ValueError('R1_TARGET_SCHEMA_OR_HISTORY_MISMATCH')
            if business_digest(dest,actual)!=before: raise ValueError('R1_OLD_COLUMN_CONTENT_CHANGED')
            if mode in ('g0-initial','g0-equivalent-push'):
                for (kind,table),spec in target_schema.items():
                    if kind!='table':continue
                    approval=[n for n in spec[0] if 'original_approval_' in n and n not in actual.get((kind,table),({},))[0]]
                    if approval and dest.execute('SELECT 1 FROM '+q(table)+' WHERE '+' OR '.join(q(n)+' IS NOT NULL' for n in approval)+' LIMIT 1').fetchone():
                        raise ValueError('R1_LEGACY_ORIGINAL_APPROVAL_PROMOTED')
                if dest.execute("SELECT 1 FROM prices WHERE publication_state IS NOT 'pending' OR source_ref IS NOT NULL LIMIT 1").fetchone() or dest.execute("SELECT 1 FROM media WHERE visibility IS NOT 'private' OR site_id IS NOT NULL LIMIT 1").fetchone():
                    raise ValueError('R1_LEGACY_PUBLICATION_PROMOTED')
        if any(Path(str(target)+s).exists() for s in ('-wal','-journal')):
            raise ValueError('R1_TARGET_NOT_CHECKPOINTED')
        with target.open('rb') as f:os.fsync(f.fileno())
        os.link(target,out)  # publish without overwriting a racing destination
        return {'mode':mode,'business_tables_checked':len(before),'rows_checked':sum(x[0] for x in before.values()),
                'version':target_mark[-1][0],'elapsed_seconds':round(time.monotonic()-start,3)}
if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--source',required=True);cli.add_argument('--out',required=True)
    args=cli.parse_args()
    print(json.dumps(upgrade(args.source,args.out),ensure_ascii=False))
