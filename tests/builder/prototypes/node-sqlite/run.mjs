import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { createDriver, failure, isBusy, statement } from './driver.mjs'
import { applyFrozenSql, sha } from './schema.mjs'

assert.equal(process.argv.length,2,'This prototype accepts no database path or other input')
assert.equal(process.version,'v24.22.3')
const sourceId = '2026-10-16 14:45:20 555e07ef33f69a0957d24d8e555b702464a131d6f1607f4c3c1e4551e8e6ca76'
const mem = new DatabaseSync(':memory:')
try { assert.equal(statement(mem,'all','SELECT sqlite_source_id() AS source')[0].source,sourceId) }
finally { mem.close() }

const repo = fileURLToPath(new URL('../../../../',import.meta.url))
const root = mkdtempSync(join('/tmp','hy-node-sqlite-prototype-run-'))
const at = name => join(root,name)
const old = at('g0.sqlite')
const media = [at('private'),at('public')]
for (const dir of media) {
  mkdirSync(dir,{mode:0o700})
  const fill=dir===media[0]?'#123456':'#654321'
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="'+fill+'"/></svg>\n'
  writeFileSync(join(dir,'synthetic.svg'),svg,{ mode:0o600,flag:'wx' })
}
const bytes = file => sha(readFileSync(file))
const snapshotScript = join(repo,'scripts','r1','backup_portal.py')
function snapshot(label, dbfile, roots) {
  const backupDir=at(label+'-backup')
  const restoreDir=at(label+'-restore')
  const run=(...args)=>{
    const proc=spawnSync('python3',['-B',snapshotScript,...args],{
      encoding:'utf8',env:{PATH:process.env.PATH || '/usr/bin:/bin',LANG:'C.UTF-8'},timeout:30000,
    })
    assert.equal(proc.status,0,proc.stderr)
    return JSON.parse(proc.stdout)
  }
  const before=bytes(dbfile)
  const backup=run('backup','--db',dbfile,'--private-media',roots[0],'--public-media',roots[1],
    '--out',backupDir,'--offline-confirmed')
  assert.match(backup.manifest_sha256,/^[0-9a-f]{64}$/)
  const restored=run('restore','--backup',backupDir,'--out',restoreDir,
    '--expected-manifest-sha256',backup.manifest_sha256)
  assert.equal(restored.manifest_sha256,backup.manifest_sha256)
  const restoredRoots=['private-media','public-media'].map(dir=>join(restoreDir,dir))
  for (const [i,dir] of restoredRoots.entries())
    assert.equal(bytes(join(dir,'synthetic.svg')),bytes(join(roots[i],'synthetic.svg')))
  assert.equal(bytes(dbfile),before,'Cold-backup source changed')
  return { file:join(restoreDir,'portal.sqlite'),roots:restoredRoots,manifest:backup.manifest_sha256,
    files:backup.files,mediaVerified:true }
}

const migrationEvidence=applyFrozenSql(repo,old,0,1)
const req=Object.freeze({ actor:1, sites:Object.freeze([1,2]) })
const other=Object.freeze({ actor:2, sites:Object.freeze([1]) })
const sourceDriver=createDriver(old)
await sourceDriver.write(req,tx=>{
  for (const i of [1,2]) tx.run('INSERT INTO sites(id,slug,_status) VALUES(?,?,?)',i,'synthetic-site-'+i,'published')
  for (const [id,site,slug,status] of [
    [10,1,'journal/live','published'],[11,1,'journal/left','published'],[12,1,'journal/right','published'],
    [13,2,'journal/live','published'],[14,1,'journal/draft-base','draft'],
  ]) {
    tx.run('INSERT INTO pages(id,site_id,slug,_status) VALUES(?,?,?,?)',id,site,slug,status)
    tx.run('INSERT INTO pages_locales(_parent_id,_locale,title) VALUES(?,?,?)',id,'zh','合成页 '+id)
  }
  tx.run('INSERT INTO _pages_v(id,parent_id,version_site_id,version_slug,latest) VALUES(?,?,?,?,?)',51,14,1,'journal/draft',1)
})
const oldHash=bytes(old)
const legacyProjection=read=>({
  sites:read('SELECT id,slug,_status FROM sites ORDER BY id'),
  pages:read('SELECT id,site_id,slug,_status FROM pages ORDER BY id'),
  titles:read('SELECT _parent_id,_locale,title FROM pages_locales ORDER BY _parent_id,_locale'),
  versions:read('SELECT id,parent_id,version_site_id,version_slug,latest FROM _pages_v ORDER BY id'),
})
const legacy=sourceDriver.inspect(legacyProjection)
const initial=snapshot('g0',old,media)
assert.deepEqual(createDriver(initial.file).inspect(legacyProjection),legacy)
migrationEvidence.push(...applyFrozenSql(repo,initial.file,1,5))
const driver=createDriver(initial.file)
assert.deepEqual(driver.inspect(legacyProjection),legacy)
assert.equal(bytes(old),oldHash)
assert.deepEqual(driver.inspect(read=>read('PRAGMA foreign_key_check')),[])
assert.equal(driver.inspect(read=>read('PRAGMA journal_mode')[0].journal_mode),'delete')

const stamp='2000-01-01T00:00:00.000Z'
const readyQuery="SELECT input_hash,result_ids,operation,site_id,step FROM builder_requests WHERE actor_request=? AND state='ready'"
const owner=(read,site,slug)=>read('SELECT owner_key FROM route_claims WHERE normalized_key=?',site+':/'+slug)[0]?.owner_key
function noReceipt(actor, id) {
  assert.deepEqual(driver.inspect(read=>read('SELECT 1 FROM builder_requests WHERE actor_request=?',actor+'/'+id)),[])
}
async function compete(request,site,page,slug,id,paused,dropAck=false) {
  const key=request.actor+'/'+id
  const data=JSON.stringify({pageId:page})
  const expected={ input_hash:slug,result_ids:data,operation:'prototype-path',site_id:String(site),step:'complete' }
  return driver.write(request,async tx=>{
    if (!request.sites.includes(site) ||
        !tx.get('SELECT 1 FROM pages WHERE id=? AND site_id=?',page,site)) throw failure('DENIED')
    const previous=tx.get(readyQuery,key)
    if (previous) {
      if (JSON.stringify(previous)!==JSON.stringify(expected)) throw failure('CONFLICT')
      return 'replayed'
    }
    assert.ok(tx.get("INSERT INTO builder_requests(actor_request,actor_id,request_id,operation,input_hash,state,step,changed_at) VALUES(?,?,?,'prototype-path',?,'pending','start',?) RETURNING id",
      key,String(request.actor),id,slug,stamp))
    if (paused) await paused(tx)
    const path='/'+slug
    const hit=tx.get(`SELECT 1 FROM pages WHERE site_id=? AND id<>? AND (slug=? OR (?='home' AND is_home=1))
      UNION ALL SELECT 1 FROM _pages_v WHERE latest=1 AND version_site_id=? AND parent_id<>?
      AND (version_slug=? OR (?='home' AND version_is_home=1))
      UNION ALL SELECT 1 FROM redirects WHERE site_id=? AND active=1 AND "from"=? LIMIT 1`,
      site,page,slug,slug,site,page,slug,slug,site,path)
    if (hit) throw failure('PATH_TAKEN')
    const booked=tx.get(`INSERT INTO route_claims(site_id,path,kind,owner_key,normalized_key)
      VALUES(?,?,'page',?,?) ON CONFLICT(normalized_key) DO UPDATE SET path=excluded.path
      WHERE owner_key=excluded.owner_key RETURNING id`,String(site),path,'page/'+page,site+':'+path)
    if (!booked) throw failure('PATH_TAKEN')
    tx.run(`DELETE FROM route_claims WHERE owner_key=? AND normalized_key<>?
      AND NOT EXISTS(SELECT 1 FROM pages WHERE id=? AND _status='published'
      AND route_claims.path=(CASE WHEN is_home=1 OR slug='home' THEN '/' ELSE '/'||slug END))`,
      'page/'+page,site+':'+path,page)
    assert.ok(tx.get("UPDATE builder_requests SET state='ready',step='complete',result_ids=?,site_id=?,changed_at=? WHERE actor_request=? AND state='pending' RETURNING id",
      data,String(site),stamp,key))
    return 'committed'
  },(_result,inspect)=>{
    if (dropAck) throw failure('DROPPED_ACK')
    assert.equal(JSON.stringify(inspect(read=>read(readyQuery,key)[0])),JSON.stringify(expected))
  })
}
await driver.write(req,tx=>{
  assert.equal(tx.get('SELECT COUNT(*) AS n FROM pages WHERE _status=?','published').n,4)
  for (const row of [[1,10,'journal/live'],[1,11,'journal/left'],[1,12,'journal/right'],[2,13,'journal/live']])
    tx.run("INSERT INTO route_claims(site_id,path,kind,owner_key,normalized_key) VALUES(?,?,'page',?,?)",
      String(row[0]),'/'+row[2],'page/'+row[1],row[0]+':/'+row[2])
  assert.equal(tx.get('SELECT COUNT(*) AS n FROM route_claims').n,4)
})
await assert.rejects(compete(req,1,11,'journal/live','path_live_conflict'),{code:'PATH_TAKEN'})
await assert.rejects(compete(req,1,11,'journal/draft','path_draft_conflict'),{code:'PATH_TAKEN'})

const held='journal/entry'
let escaped
const acquired=Promise.withResolvers(), release=Promise.withResolvers()
const first=compete(req,1,11,held,'path_compete_0',async scope=>{
  escaped=scope
  acquired.resolve()
  await release.promise
  assert.equal(scope.get('SELECT state FROM builder_requests WHERE actor_request=?','1/path_compete_0').state,'pending')
})
try {
  await Promise.race([acquired.promise,first.then(()=>{ throw Error('Writer did not wait') })])
  noReceipt(1,'path_compete_0')
  await assert.rejects(driver.write(req,()=>assert.fail('Re-entry unexpectedly ran')),{code:'SCOPE_ACTIVE'})
  await assert.rejects(compete(other,1,12,held,'path_compete_1'),isBusy)
} finally { release.resolve() }
assert.equal(await first,'committed')
assert.throws(()=>escaped.get('SELECT 1'),{code:'SCOPE_ENDED'})
assert.equal(driver.inspect(read=>owner(read,1,held)),'page/11')
await assert.rejects(compete(req,1,14,held,'path_index_conflict'),{code:'PATH_TAKEN'})
assert.equal(await compete(req,1,11,held,'path_owner_replay'),'committed')
assert.equal(await compete(req,2,13,held,'path_other_site'),'committed')
assert.equal(driver.inspect(read=>owner(read,1,'journal/left')),'page/11')
assert.equal(driver.inspect(read=>owner(read,2,held)),'page/13')
await assert.rejects(compete(other,2,13,held,'path_wrong_site'),{code:'DENIED'})
for (const id of ['path_live_conflict','path_draft_conflict','path_index_conflict']) noReceipt(1,id)
for (const id of ['path_compete_1','path_wrong_site']) noReceipt(2,id)

// Separate negative control: intentionally hold a read snapshot under DELETE.
// The write callback must finish the receipt before physical COMMIT is blocked.
const reader=new DatabaseSync(initial.file,{readOnly:true,timeout:0,allowExtension:false})
let readyBeforeCommit=false
try {
  reader.exec('BEGIN')
  assert.equal(statement(reader,'all','SELECT COUNT(*) AS n FROM route_claims')[0].n>0,true)
  assert.equal(reader.isTransaction,true)
  await assert.rejects(driver.write(req,tx=>{
    const key='1/commit_busy_reader'
    tx.run("INSERT INTO builder_requests(actor_request,actor_id,request_id,operation,input_hash,state,step,changed_at) VALUES(?,'1','commit_busy_reader','prototype-lock','hash','pending','start',?)",key,stamp)
    const row=tx.get("UPDATE builder_requests SET state='ready',step='complete',site_id='1',result_ids='{}' WHERE actor_request=? AND state='pending' RETURNING state",key)
    assert.equal(row?.state,'ready')
    readyBeforeCommit=true
  }),isBusy)
  assert.equal(readyBeforeCommit,true,'Busy happened before the callback completed')
} finally {
  try { if (reader.isTransaction) reader.exec('ROLLBACK') }
  finally { reader.close() }
}
noReceipt(1,'commit_busy_reader')

await assert.rejects(compete(req,1,11,held,'path_dropped_ack',null,true),{code:'COMMIT_UNCONFIRMED'})
assert.equal(await compete(req,1,11,held,'path_dropped_ack'),'replayed')
await assert.rejects(compete(req,1,11,'journal/changed','path_dropped_ack'),{code:'CONFLICT'})

await assert.rejects(driver.write(req,tx=>{
  tx.run("INSERT INTO builder_revisions(object_key,kind,object_id,revision,stamp) VALUES('page/11','page','11',1,?)",stamp)
  throw failure('FORCED_ROLLBACK')
}),{code:'FORCED_ROLLBACK'})
assert.deepEqual(driver.inspect(read=>read('SELECT revision FROM builder_revisions')),[])
await driver.write(req,tx=>{
  tx.run("INSERT INTO builder_revisions(object_key,kind,object_id,revision,stamp) VALUES('page/11','page','11',1,?)",stamp)
  assert.ok(tx.get("UPDATE builder_revisions SET revision=2 WHERE object_key='page/11' AND revision=1 RETURNING revision"))
  assert.equal(tx.get("UPDATE builder_revisions SET revision=3 WHERE object_key='page/11' AND revision=1 RETURNING revision"),undefined)
  assert.throws(()=>tx.get('SELECT no_such_column FROM builder_revisions'),{code:'ERR_SQLITE_ERROR'})
})

const projection=read=>({
  journal:read('PRAGMA journal_mode')[0].journal_mode,
  integrity:read('PRAGMA integrity_check').map(row=>row.integrity_check),
  foreignKeys:read('PRAGMA foreign_key_check'),
  legacy:legacyProjection(read),
  receipts:read("SELECT actor_request,input_hash,result_ids,site_id,step FROM builder_requests WHERE state='ready' ORDER BY actor_request"),
  routes:read('SELECT normalized_key,owner_key FROM route_claims ORDER BY normalized_key'),
  revisions:read('SELECT object_key,revision FROM builder_revisions ORDER BY object_key'),
})
const final=driver.inspect(projection)
assert.deepEqual(final.legacy,legacy)
assert.deepEqual(final.integrity,['ok'])
assert.deepEqual(final.foreignKeys,[])
assert.equal(final.journal,'delete')
assert.equal(final.receipts.length,4)
assert.deepEqual(final.revisions.map(row=>[row.object_key,row.revision]),[['page/11',2]])
const completed=snapshot('head',initial.file,initial.roots)
assert.deepEqual(createDriver(completed.file).inspect(projection),final)
assert.equal(bytes(old),oldHash)
console.log(JSON.stringify({ prototype:'node:sqlite',status:'PASS',sqliteSourceId:sourceId,journal:'delete',
  stages:{closedG0BackupRestore:initial.manifest,oldSqlProjectionUnchanged:true,migrationEvidence,
    routeScope:true,onlyOneConcurrentWriter:true,realSameOwnerCommit:true,rejectedReceiptAbsent:true,
    droppedAcknowledgmentReplayed:true,heldReaderCommitBusyRolledBack:true,failedMutationRolledBack:true,staleRevisionTouchedNoRows:true,
    sqliteErrorNotTreatedAsEmpty:true,headBackupRestore:completed.manifest,sourceUnchanged:true,
    mediaChecks:initial.mediaVerified && completed.mediaVerified,restoredExactReceipts:final.receipts.length},
  evidenceRoot:root,notRun:['Payload HTTP/UI','formal E02/E05/R1','old application process','production'] },null,2))
