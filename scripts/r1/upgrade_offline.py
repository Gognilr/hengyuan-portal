"""Migrate a verified, *restored offline copy* into a new SQLite file. Never migrate the source in place."""
import argparse, collections, hashlib, json, os, secrets, sqlite3, struct, subprocess, tempfile, time
from pathlib import Path
from contextlib import closing
from urllib.parse import quote

ROOT=Path(__file__).resolve().parents[2]
G0='20261209_101516_g0_initial'

# SQLite's table_xinfo and index_xinfo omit CHECK expressions and partial
# predicates. Pin the complete reviewed statements independently of both the
# backup and the worker. Do not fold case or whitespace inside SQL literals.
REVIEWED_DDL={
    '20261209_104812_x1_claim_and_selection':{
        ('trigger','r1_keep_first_inquiry_claim'):"""CREATE TRIGGER r1_keep_first_inquiry_claim
    BEFORE UPDATE OF status,claimed_by,claimed_by_name,claimed_at ON inquiries
    WHEN (OLD.status <> 'new' AND NEW.status = 'new')
    OR ((OLD.claimed_by IS NOT NULL OR OLD.claimed_at IS NOT NULL) AND
        (NEW.claimed_by IS NOT OLD.claimed_by OR NEW.claimed_at IS NOT OLD.claimed_at
         OR NEW.claimed_by_name IS NOT OLD.claimed_by_name))
    OR ((OLD.claimed_by IS NULL AND OLD.claimed_at IS NULL)
      AND ((OLD.status='new' AND NEW.status<>'new') OR
           NEW.claimed_by IS NOT NULL OR NEW.claimed_at IS NOT NULL OR NEW.claimed_by_name IS NOT NULL)
      AND NOT(OLD.status='new' AND NEW.status='processing' AND NEW.claimed_by IS NOT NULL
              AND NEW.claimed_at IS NOT NULL AND NEW.claimed_by_name IS NOT NULL))
    BEGIN SELECT RAISE(ABORT,'R1_IMMUTABLE_INQUIRY_CLAIM'); END""",
    },
    '20261227_003500_qy35_protected_intake':{
        ('table','protected_rules'):"""CREATE TABLE protected_rules (
    site_id integer NOT NULL, owner text NOT NULL, queue text NOT NULL CHECK(queue IN ('complaint','report')),
    version integer NOT NULL, content text NOT NULL, PRIMARY KEY(site_id,owner,queue)
  )""",
        ('table','protected_cases'):"""CREATE TABLE protected_cases (
    id integer PRIMARY KEY, site_id integer NOT NULL, owner text NOT NULL,
    queue text NOT NULL CHECK(queue IN ('complaint','report')), locale text CHECK(locale IN ('zh','en')),
    receipt text UNIQUE, request_key text, input_hash text, snapshot text NOT NULL, recipient_id integer,
    anonymous integer NOT NULL, contact_name text, phone text, message text,
    expires_at text, created_at text NOT NULL, updated_at text NOT NULL, cleared_at text,
    state text NOT NULL DEFAULT 'new' CHECK(state IN ('new','working','resolved','sealed')),
    version integer NOT NULL DEFAULT 1, owner_id integer, first_by integer, internal text,
    proposed text, proposed_by integer, reply text, legacy_id integer UNIQUE,
    UNIQUE(site_id,queue,request_key), UNIQUE(site_id,queue,id),
    CHECK(queue='complaint' OR (proposed IS NULL AND proposed_by IS NULL AND reply IS NULL)),
    CHECK(legacy_id IS NOT NULL OR (expires_at IS NOT NULL AND locale IS NOT NULL AND request_key IS NOT NULL))
  )""",
        ('index','protected_scope'):"CREATE INDEX protected_scope ON protected_cases(site_id,owner,queue,cleared_at,state,created_at)",
        ('table','protected_files'):"""CREATE TABLE protected_files (
    case_id integer PRIMARY KEY REFERENCES protected_cases(id), digest text NOT NULL, content text NOT NULL
  )""",
        ('table','protected_audit'):"""CREATE TABLE protected_audit (
    id integer PRIMARY KEY, site_id integer NOT NULL, queue text NOT NULL CHECK(queue IN ('complaint','report')),
    case_id integer, actor integer, action text NOT NULL, target integer, at text NOT NULL,
    FOREIGN KEY(site_id,queue,case_id) REFERENCES protected_cases(site_id,queue,id)
  )""",
        ('index','protected_timeline'):"CREATE INDEX protected_timeline ON protected_audit(site_id,queue,case_id,id)",
    },
    '20261227_003600_qy36_discovery':{
        ('table','discovery_settings'):"""CREATE TABLE discovery_settings (
    site_id integer NOT NULL, owner text NOT NULL, locale text NOT NULL CHECK(locale IN ('zh','en')),
    revision integer NOT NULL, content text NOT NULL CHECK(json_valid(content)),
    PRIMARY KEY(site_id,owner,locale)
  )""",
        ('table','discovery_reviews'):"""CREATE TABLE discovery_reviews (
    site_id integer NOT NULL, owner text NOT NULL, locale text NOT NULL, item text NOT NULL,
    assignee integer, review_at text, rationale text, exception text, evidence text,
    PRIMARY KEY(site_id,owner,locale,item)
  )""",
        ('table','discovery_events'):"""CREATE TABLE discovery_events (
    id integer PRIMARY KEY, site_id integer NOT NULL, owner text NOT NULL, locale text NOT NULL,
    scope text NOT NULL, actor integer NOT NULL, action text NOT NULL, at text NOT NULL,
    version text NOT NULL, indexed_count integer NOT NULL, open_keys text NOT NULL, closed_keys text NOT NULL, subject text
  )""",
        ('index','discovery_history'):"CREATE INDEX discovery_history ON discovery_events(site_id,owner,locale,scope,id)",
        ('table','discovery_daily'):"""CREATE TABLE discovery_daily (
    site_id integer NOT NULL, owner text NOT NULL, locale text NOT NULL CHECK(locale IN ('zh','en')),
    day text NOT NULL, approved integer NOT NULL DEFAULT 0 CHECK(approved IN (0,1)),
    views integer CHECK(views>=0), searches integer CHECK(searches>=0), downloads integer CHECK(downloads>=0),
    gaps text CHECK(gaps IS NULL OR (json_valid(gaps) AND json_type(gaps)='array')),
    PRIMARY KEY(site_id,owner,locale,day)
  )""",
    },
    '20261227_003700_qy37_assist_config':{
        ('table','assist_config_versions'):"""CREATE TABLE assist_config_versions (
    revision integer PRIMARY KEY CHECK(revision > 0),
    state text NOT NULL CHECK(state IN ('draft','active')),
    content text NOT NULL CHECK(json_valid(content) AND json_type(content)='object')
  )""",
        ('index','assist_config_history'):"CREATE INDEX assist_config_history ON assist_config_versions(state,revision)",
        ('table','assist_config_events'):"""CREATE TABLE assist_config_events (
    id integer PRIMARY KEY, revision integer NOT NULL REFERENCES assist_config_versions(revision),
    actor_id integer NOT NULL CHECK(actor_id > 0), created_at text NOT NULL,
    action text NOT NULL CHECK(action IN ('save','restore','activate','disable','simulate')),
    result text NOT NULL CHECK(result IN ('ok','timeout','limit','disabled','invalid')),
    fields text NOT NULL CHECK(json_valid(fields) AND json_type(fields)='array'),
    digest text NOT NULL CHECK(length(digest)=64)
  )""",
        ('index','assist_config_simulations'):"""CREATE INDEX assist_config_simulations ON assist_config_events(revision,id)
    WHERE action='simulate'""",
        ('index','assist_page_history'):"""CREATE INDEX assist_page_history ON builder_events(site_id,object_id,to_rev,id)
    WHERE object_kind='page' AND outcome='success'""",
    },
    '20261227_004500_qy45_editions':{
        ('table','edition_catalog'):"""CREATE TABLE edition_catalog (
    id integer PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('theme','template','component','module')),
    subject text NOT NULL, number integer NOT NULL CHECK(number > 0),
    manifest text NOT NULL CHECK(json_valid(manifest) AND json_type(manifest)='object'),
    state text NOT NULL CHECK(state IN ('registered','published','deprecated')),
    version integer NOT NULL CHECK(version > 0), changed_at text NOT NULL,
    UNIQUE(kind,subject,number)
  )""",
        ('table','edition_policies'):"""CREATE TABLE edition_policies (
    site_id integer NOT NULL CHECK(site_id > 0), page_id integer NOT NULL CHECK(page_id >= 0),
    locked integer NOT NULL CHECK(locked IN (0,1)), quota integer NOT NULL CHECK(quota BETWEEN 0 AND 100),
    version integer NOT NULL CHECK(version > 0), PRIMARY KEY(site_id,page_id)
  )""",
        ('table','edition_jobs'):"""CREATE TABLE edition_jobs (
    id integer PRIMARY KEY, edition_id integer NOT NULL REFERENCES edition_catalog(id),
    edition_version integer NOT NULL CHECK(edition_version > 0),
    owner_id integer NOT NULL CHECK(owner_id > 0),
    phase text NOT NULL CHECK(phase IN ('pilot','batch')),
    pilot_site integer CHECK(pilot_site > 0), paused integer NOT NULL CHECK(paused IN (0,1)),
    version integer NOT NULL CHECK(version > 0), changed_at text NOT NULL,
    CHECK(phase='pilot' OR pilot_site IS NOT NULL)
  )""",
        ('table','edition_targets'):"""CREATE TABLE edition_targets (
    job_id integer NOT NULL REFERENCES edition_jobs(id), site_id integer NOT NULL CHECK(site_id > 0),
    page_id integer CHECK(page_id > 0), block_key text,
    state text NOT NULL CHECK(state IN ('pending','ready','conflict','failed','skipped','applied','restored')),
    report text NOT NULL CHECK(json_valid(report) AND json_type(report)='object'),
    version integer NOT NULL CHECK(version > 0), changed_at text NOT NULL,
    PRIMARY KEY(job_id,site_id), CHECK(block_key IS NULL OR page_id IS NOT NULL)
  )""",
        ('index','edition_site_queue'):"""CREATE INDEX edition_site_queue ON edition_targets(site_id,state,job_id)""",
        ('index','edition_site_history'):"""CREATE INDEX edition_site_history ON edition_targets(site_id,job_id)""",
        ('table','edition_bindings'):"""CREATE TABLE edition_bindings (
    site_id integer NOT NULL CHECK(site_id > 0), slot text NOT NULL,
    job_id integer REFERENCES edition_jobs(id), version integer NOT NULL CHECK(version > 0),
    PRIMARY KEY(site_id,slot)
  )""",
    },
    '20261227_004600_qy46_projects':{
        ('table','project_records'):"""CREATE TABLE project_records (
    site_id integer NOT NULL CHECK(site_id > 0),
    transfer_id integer NOT NULL CHECK(transfer_id >= 0),
    kind text NOT NULL CHECK(kind IN ('project','proof','redesign')),
    record_id text NOT NULL CHECK(length(record_id) BETWEEN 1 AND 64),
    version integer NOT NULL CHECK(version > 0),
    content text NOT NULL CHECK(json_valid(content) AND json_type(content)='object'),
    changed_at text NOT NULL,
    PRIMARY KEY(site_id,transfer_id,kind,record_id)
  )""",
    },
    '20261227_004700_qy47_domains':{
        ('table','domain_books'):"""CREATE TABLE domain_books (
    site_id integer NOT NULL CHECK(site_id > 0),
    transfer_id integer NOT NULL CHECK(transfer_id >= 0),
    version integer NOT NULL CHECK(version > 0),
    content text NOT NULL CHECK(json_valid(content) AND json_type(content)='object'),
    PRIMARY KEY(site_id,transfer_id)
  )""",
        ('table','domain_claims'):"""CREATE TABLE domain_claims (
    environment text NOT NULL CHECK(environment='local'),
    host text NOT NULL CHECK(length(host) BETWEEN 3 AND 253 AND host=lower(host)),
    site_id integer NOT NULL CHECK(site_id > 0),
    transfer_id integer NOT NULL CHECK(transfer_id >= 0),
    binding_id text NOT NULL UNIQUE,
    release_after text,
    PRIMARY KEY(environment,host)
  )""",
    },
}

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
    definitions={(kind,name):stmt for kind,name,stmt in objects}
    reviewed=set()
    for statements in REVIEWED_DDL.values():
        for key,expected in statements.items():
            if key not in definitions:continue
            # Match even if a CHECK or WHERE clause was removed entirely.
            if definitions[key]!=expected:
                if key[0]=='trigger':raise ValueError('R1_UNKNOWN_SCHEMA_OR_MIGRATION_HISTORY')
                raise ValueError('R1_UNSUPPORTED_INDEX' if key[0]=='index' else 'R1_UNREVIEWED_TABLE_CONSTRAINT')
            reviewed.add(key)
    result={}
    for kind,name,stmt in objects:
        if kind=='index':continue  # Inspected with its table below.
        if kind!='table':
            # Checkpoints have no clean worker to compare against. Require the
            # exact registered definition and its migration, even for triggers.
            if (kind,name) not in reviewed or ('table','payload_migrations') not in definitions:
                raise ValueError('R1_UNKNOWN_SCHEMA_OR_MIGRATION_HISTORY')
            result[(kind,name)]=stmt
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
        if (kind,name) not in reviewed and any(token.upper()!='AUTOINCREMENT' for token in extras):
            raise ValueError('R1_UNREVIEWED_TABLE_CONSTRAINT')
        for idx,(_,_,partial,spec) in ix.items():
            if any(col is None and is_key for col,_,_,is_key in spec):
                raise ValueError('R1_UNSUPPORTED_INDEX')
            if partial and (('index',idx) not in reviewed or (name,idx) not in (
                ('assist_config_events','assist_config_simulations'),('builder_events','assist_page_history')
            )):
                raise ValueError('R1_UNSUPPORTED_INDEX')
        result[(kind,name)]=(columns,tuple(sorted(tuple(sorted(v)) for v in fk.values())),ix,extras)
    # Require the entire set for each registered boundary. This does not
    # replace history, trigger/view or schema comparison with the clean worker.
    if ('table','payload_migrations') in result:
        markers={marker for marker,_ in manifest_rows(c)}
        expected={key for marker,group in REVIEWED_DDL.items() if marker in markers for key in group}
        if reviewed!=expected:raise ValueError('R1_UNKNOWN_SCHEMA_OR_MIGRATION_HISTORY')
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
