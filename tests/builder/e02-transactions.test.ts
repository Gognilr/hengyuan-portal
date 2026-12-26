import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { checkTarget, snapshot, sqliteFixture, trace } from './sqlite-fixture'

await sqliteFixture(import.meta.url, 'e02', async (dir, attach) => {
  assert.notEqual(process.env.NODE_ENV, 'production')
  const file = join(dir, 'hengyuan-demo.sqlite')
  Object.assign(process.env, {
    PORTAL_PROFILE:'demo', PORTAL_DEMO_DIR:dir, DATABASE_URI:'file:'+file,
    PORTAL_MEDIA_DIR:join(dir,'uploads'), PAYLOAD_SECRET:randomBytes(40).toString('hex'),
    NEXT_PUBLIC_APP_URL:'https://e02.example.invalid', NEXT_TELEMETRY_DISABLED:'1',
  })
  checkTarget(dir, 'hengyuan-demo.sqlite', 'uploads')
  const [{ getPayload, createLocalReq }, { default:config }, { initializeFirstAdmin }, store] = await Promise.all([
    import('payload'), import('../../src/payload.config'), import('../../src/lib/builder/first-user'),
    import('../../src/lib/builder/store'),
  ])
  const payload = await getPayload({config})
  attach(payload)
  await payload.db.migrate()
  const id = await initializeFirstAdmin(payload, {
    email:'initial@example.invalid', displayName:'initial', password:randomBytes(32).toString('hex'),
  })
  const admin = await payload.findByID({collection:'users', id, depth:0})
  const user = {...admin, collection:'users' as const}
  const seed = {user, locale:'zh' as const, fallbackLocale:false as const, depth:0, overrideAccess:false}
  const createSite = () => payload.create({collection:'sites', ...seed, draft:false, data:{
    slug:'busy-site', name:'busy-site', shortName:'busy-site', theme:'industrial-blue-dark',
    designVersion:'legacy', siteStatus:'active', _status:'published',
  }})

  // A SHARED lock permits BEGIN IMMEDIATE and writes, but prevents the
  // exclusive upgrade at COMMIT. Keep the same live adapter for recovery.
  async function holdReader(write: () => Promise<unknown>, code: string) {
    const reader = new DatabaseSync(file, {readOnly:true})
    try {
      assert.equal(reader.prepare('PRAGMA journal_mode').get()?.journal_mode, 'delete')
      reader.exec('BEGIN')
      reader.prepare('SELECT count(*) FROM sites').get()
      await assert.rejects(write(), (error: NodeJS.ErrnoException) => {
        trace('commit-rejected', {code:error.code, message:error.message})
        assert.equal(error.code, code)
        return true
      })
    } finally { reader.close() }
    assert.deepEqual(Object.keys(payload.db.sessions ?? {}), [])
    const probe = new DatabaseSync(file)
    try { probe.exec('BEGIN EXCLUSIVE; ROLLBACK') } finally { probe.close() }
    trace('live-unlocked', {code, sessions:0})
  }
  function counts() {
    const witness = new DatabaseSync(file, {readOnly:true})
    try {
      const sites = witness.prepare('SELECT count(*) AS n FROM sites').get()?.n
      return Object.assign({sites}, snapshot(file,'busy_write','page/152'))
    } finally { witness.close() }
  }
  const initial = counts()
  assert.equal(initial.sites, 0)
  await holdReader(createSite, 'SQLITE_BUSY')
  assert.deepEqual(counts(), initial)
  const saved = await createSite()
  const stored = await payload.findByID({collection:'sites', ...seed, id:saved.id, draft:false})
  assert.equal(stored.slug, 'busy-site')
  const afterSite = counts()
  assert.equal(afterSite.sites, 1)
  assert.equal(afterSite.siteVersions, 1)
  trace('local-recovered', {id:stored.id, sites:afterSite.sites, versions:afterSite.siteVersions})

  const req = await createLocalReq({user}, payload)
  const claim = {actorId:id, requestId:'busy_write', operation:'fixture', inputHash:'one'}
  let calls = 0
  const write = () => store.withBuilderTransaction(req, async tx => {
    calls++
    assert.equal((await store.beginRequest(tx,claim)).state, 'claimed')
    await store.recordWrite(tx,'page',152,true,true)
    await store.completeRequest(tx,{...claim, siteId:stored.id, result:{id:152}})
  })
  await holdReader(write, 'RETRY_LATER')
  assert.equal(calls, 1)
  assert.deepEqual(counts(), afterSite)
  assert.equal(await store.readRequest(req,claim), null)
  await write()
  assert.equal(calls, 2)
  const committed = counts()
  assert.equal(committed.matching, 1)
  assert.equal(committed.results, 1)
  assert.equal(committed.revision, 1)
  await store.withBuilderTransaction(req, async tx => {
    assert.deepEqual(await store.beginRequest(tx,claim), {state:'ready',result:{id:152}})
    assert.equal((await store.beginRequest(tx,{...claim,inputHash:'two'})).state,'conflict')
  })
  assert.deepEqual(counts(), committed)
  trace('builder-recovered', {calls, matching:committed.matching, results:committed.results})
}, run => test('T02-4: physical commit failure rolls back and the live adapter accepts the next write', run))
