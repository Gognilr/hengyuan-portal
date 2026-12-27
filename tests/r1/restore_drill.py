"""Real synthetic previous-release backup/restore/upgrade and rollback; loopback/cloud only."""
import hashlib,io,json,os,secrets,shutil,sqlite3,subprocess,sys,tarfile,tempfile,time
from contextlib import closing
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
G0='a758c31a80fba4b0ed85766bf29db1068b06bb8c'
sys.path.insert(0,str(ROOT/'scripts/r1'))
from upgrade_offline import upgrade,ro,schema,worker
from quarantine_media import stage

def run(args,cwd=ROOT,env=None):
    c=subprocess.run(args,cwd=cwd,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=650)
    if c.returncode:raise AssertionError('synthetic child failed: '+str(args[0:3])+'\n'+c.stdout[-4500:])
    return c.stdout

def tool(*args):return json.loads(run([sys.executable,'scripts/r1/backup_portal.py',*map(str,args)]))
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def must_refuse(fn,fragment):
    try:fn()
    except (ValueError,OSError) as e:assert fragment.lower() in str(e).lower(),str(e)
    else:raise AssertionError('negative case was accepted: '+fragment)

def reviewed_schema_cases(fresh):
    # Use the actual migration output as the positive fixture. Mutate only a
    # disposable in-memory copy, keeping the registered history unchanged.
    with ro(fresh) as source, closing(sqlite3.connect(':memory:')) as db:
        expected=schema(source)
        source.backup(db)
        assert schema(db)==expected
        assert expected['table','assist_config_events'][2]['assist_config_simulations'][2]==1
        assert expected['table','builder_events'][2]['assist_page_history'][2]==1
        for kind,name,old,new in (
            ('table','protected_rules'," CHECK(queue IN ('complaint','report'))",""),
            ('table','discovery_daily','CHECK(views>=0)','CHECK(views>=1)'),
            ('table','discovery_reviews','assignee integer','assignee integer CHECK(assignee>0)'),
            ('table','assist_config_events','length(digest)=64','length(digest)=63'),
            ('index','protected_scope','cleared_at,state','state,cleared_at'),
            ('index','discovery_history','scope,id','scope,id DESC'),
            ('index','assist_config_simulations',"action='simulate'","action='save'"),
            ('index','assist_page_history',"outcome='success'","outcome='failure'"),
        ):
            stmt=db.execute('SELECT sql FROM sqlite_schema WHERE type=? AND name=?',(kind,name)).fetchone()[0]
            assert stmt.count(old)==1
            db.execute('SAVEPOINT drift')
            db.execute('DROP '+kind+' '+name)
            db.execute(stmt.replace(old,new))
            must_refuse(lambda:schema(db),'R1_UNSUPPORTED_INDEX' if kind=='index' else 'R1_UNREVIEWED_TABLE_CONSTRAINT')
            db.execute('ROLLBACK TO drift');db.execute('RELEASE drift')
        for stmt,reason in (
            ('DROP INDEX assist_config_simulations','R1_UNKNOWN_SCHEMA_OR_MIGRATION_HISTORY'),
            ('CREATE TABLE unknown_rule(x integer CHECK(x>0))','R1_UNREVIEWED_TABLE_CONSTRAINT'),
            ('CREATE INDEX extra_filter ON assist_config_events(id) WHERE id>0','R1_UNSUPPORTED_INDEX'),
            ('CREATE INDEX extra_expr ON assist_config_events(length(digest))','R1_UNSUPPORTED_INDEX'),
        ):
            db.execute('SAVEPOINT drift')
            db.execute(stmt)
            must_refuse(lambda:schema(db),reason)
            db.execute('ROLLBACK TO drift');db.execute('RELEASE drift')
        assert schema(db)==expected

def drill(base):
    prior=base/'previous';prior.mkdir()
    archive=subprocess.check_output(['git','archive',G0,'src','package.json','tsconfig.json'],cwd=ROOT)
    with tarfile.open(fileobj=io.BytesIO(archive)) as t:t.extractall(prior,filter='data')
    cfg=prior/'src/payload.config.ts';s=cfg.read_text();assert s.count('export default buildConfig({')==1
    cfg.write_text(s.replace('export default buildConfig({','export default buildConfig({\n telemetry:false,'))
    (prior/'node_modules').symlink_to(ROOT/'node_modules',target_is_directory=True)
    shutil.copy(ROOT/'tests/r1/legacy-factory.ts',prior/'legacy-factory.ts')
    from reportlab.pdfgen.canvas import Canvas
    for slug in ['backup-alpha','backup-beta']:
        c=Canvas(str(prior/(slug+'.pdf')),pageCompression=0,invariant=1)
        c.drawString(72,700,'R1_SYNTHETIC_DOCUMENT_'+slug);c.save()
    media=prior/'public/media';media.mkdir(parents=True)
    db=base/'old.sqlite';priv=base/'private-before';priv.mkdir()
    common={**os.environ,'NODE_ENV':'test','PORTAL_PROFILE':'development','NEXT_TELEMETRY_DISABLED':'1','PAYLOAD_SECRET':secrets.token_hex(32),'DATABASE_URI':db.as_uri()}
    for name in ('PAYLOAD_CONFIG_PATH','PAYLOAD_MIGRATING','PAYLOAD_DROP_DATABASE'):common.pop(name,None)
    # The rollback release is always the historical source/driver. The current
    # opt-in is only for its separate modern copy and current application.
    historical={k:v for k,v in common.items() if k not in ('PORTAL_SQLITE_TRANSPORT','PORTAL_NODE_SQLITE_ROOT')}
    factory_log=run(['node','--import','tsx','legacy-factory.ts','create'],prior,historical)
    assert 'R1_G0_FIXTURE_CREATED' in factory_log
    roots=[p for p in media.rglob('*') if p.is_file()]
    assert len(roots)==2,('Old-shape media inventory',len(roots))
    before=sha(db);media_before={p.name:sha(p) for p in roots}
    backup=base/'trusted-backup';r=tool('backup','--db',db,'--private-media',priv,'--public-media',media,'--out',backup,'--offline-confirmed')
    restore=base/'restored';rr=tool('restore','--backup',backup,'--out',restore,'--expected-manifest-sha256',r['manifest_sha256'])
    candidate=base/'candidate.sqlite';u=upgrade(restore/'portal.sqlite',candidate);assert u['mode']=='g0-equivalent-push'
    quarantined=base/'candidate-private';mq=stage(candidate,restore/'private-media',restore/'public-media',quarantined)
    assert mq['quarantined_originals']==2
    newenv={**common,'NODE_ENV':'production','PORTAL_PROFILE':'production','DATABASE_URI':candidate.as_uri(),'PORTAL_MEDIA_DIR':str(quarantined)}
    modern_log=run(['node','--import','tsx','tests/r1/restored-probe.ts'],ROOT,newenv)
    assert 'R1_RESTORED_APPLICATION_OK' in modern_log
    # Restore the previous RELEASE to a separate path, do NOT run reverse migrations.
    rollback=base/'verify-prior';t=time.monotonic();roll=tool('restore','--backup',backup,'--out',rollback,'--expected-manifest-sha256',r['manifest_sha256'])
    rollback_log=run(['node','--import','tsx','legacy-factory.ts','read'],prior,{**historical,'PORTAL_PROFILE':'production','NODE_ENV':'production','DATABASE_URI':(rollback/'portal.sqlite').as_uri()})
    assert 'R1_G0_ROLLBACK_OK' in rollback_log
    roll_elapsed=round(time.monotonic()-t,3)
    assert before==sha(db) and media_before=={p.name:sha(p) for p in roots}
    assert media_before=={p.name:sha(p) for p in (rollback/'public-media').iterdir()}
    must_refuse(lambda:upgrade(db,candidate),'new_destination')
    drift=base/'unknown.sqlite';shutil.copy(restore/'portal.sqlite',drift)
    with sqlite3.connect(drift) as c:c.execute('CREATE TABLE unreviewed_drift(x TEXT)')
    must_refuse(lambda:upgrade(drift,base/'must-not-create.sqlite'),'unknown_schema');assert not (base/'must-not-create.sqlite').exists()
    missing=base/'missing';missing.mkdir()
    must_refuse(lambda:stage(candidate,priv,missing,base/'no-media'),'missing')
    assert not (base/'no-media').exists()
    initial=base/'initial.sqlite';initial.touch(mode=0o600);worker(initial,'baseline')
    formal=upgrade(initial,base/'formal-new.sqlite');assert formal['mode']=='g0-initial' and formal['rows_checked']==0
    modern=base/'fresh.sqlite'
    init_log=run(['node','--import','tsx','scripts/init-production.ts'],ROOT,{**newenv,'DATABASE_URI':modern.as_uri()})
    assert 'PORTAL_INIT_COMPLETE' in init_log
    reviewed_schema_cases(modern)
    current=base/'current-copy.sqlite'
    stable=upgrade(modern,current);assert stable['mode']=='already-current'
    # The sole non-ledger row must be exactly the disabled QY-37 default.
    initial_config=json.dumps(dict(enabled=False,provider='local-rules',model='portal-fixed-v1',
        capabilities=['text','layout-description'],credentialRef=None,timeoutMs=5000,
        maxCalls=0,maxRetries=0,budget=0,perRequest=0),separators=(',',':'))
    assert stable['rows_checked']==1
    for path in (modern,current):
        with ro(path) as c:
            assert c.execute('SELECT COUNT(*) FROM users').fetchone()[0]==0
            assert c.execute('SELECT revision,state,content FROM assist_config_versions').fetchall()==[(1,'active',initial_config)]
    with ro(modern) as c: marker_count=c.execute('SELECT count(*) FROM payload_migrations').fetchone()[0]
    if marker_count>2:
        inter=base/'s1-t1.sqlite';inter.touch(mode=0o600);worker(inter,'prefix:2')
        partial=upgrade(inter,base/'upgraded-intermediate.sqlite');assert partial['mode']=='registered-intermediate'
    receipt={'intermediate_gate':'verified' if marker_count>2 else 'not applicable','formal_g0':formal['mode'],'fresh_ledger':stable['mode'],'gate':'R1_SYNTHETIC_TWO_SITE_RESTORE','source_sha':G0,'backup':{k:v for k,v in r.items() if k!='manifest_sha256'},'restore':{k:v for k,v in rr.items() if k!='manifest_sha256'},'upgrade':u,'quarantine':mq,'rollback_app_seconds':roll_elapsed,'fidelity':'all original columns, foreign keys, 2 original media, permissions/withheld publication; original unchanged'}
    if os.environ.get('PORTAL_SQLITE_TRANSPORT')=='node':
        ready='PORTAL_SQLITE_TRANSPORT_READY'
        receipt['sqliteTransportWitness']={
            'modernRestoredProbe':ready in modern_log,'modernFreshInit':ready in init_log,
            'historicalFactory':ready in factory_log,'historicalRollback':ready in rollback_log,
        }
    print(json.dumps(receipt,ensure_ascii=False))
if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='heng-r1-') as temp:drill(Path(temp))
