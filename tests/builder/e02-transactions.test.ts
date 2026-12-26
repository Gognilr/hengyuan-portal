import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import type { PayloadRequest } from 'payload'
import { resolvePortalRuntime } from '../../src/portal-runtime'
import { checkTarget, snapshot, sqliteFixture, trace } from './sqlite-fixture'

// POSIX record locks belong to the process. node:sqlite and libSQL have
// separate lock tables, so a same-process reader cannot reliably block libSQL.
// Only the reader runs separately. Keep the same live writer for recovery.
if (process.send && process.argv[2] === '--sqlite-reader') {
  const {databasePath, profile} = resolvePortalRuntime(process.env)
  assert.equal(profile, 'demo')
  assert.equal(databasePath, join(process.argv[3], 'hengyuan-demo.sqlite'))
  const reader = new DatabaseSync(databasePath, {readOnly:true})
  try {
    assert.equal(reader.prepare('PRAGMA journal_mode').get()?.journal_mode, 'delete')
    reader.exec('BEGIN')
    const sites = reader.prepare('SELECT count(*) AS n FROM sites')
    const before = sites.get()?.n
    assert.equal(typeof before, 'number')
    const release = once(process, 'disconnect')
    process.send('shared')
    await release
    assert.equal(sites.get()?.n, before)
    reader.exec('ROLLBACK')
  } finally { reader.close() }
  trace('reader-released', {reader:process.pid})
} else await sqliteFixture(import.meta.url, 'e02', async (dir, attach) => {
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
  const { accountView, changeAccount } = await import('../../src/access/accounts')
  async function login({email, password}: {email:string; password:string}) {
    const {token} = await payload.login({collection:'users', data:{email,password}})
    assert.ok(token)
    const {user} = await payload.auth({headers:new Headers({authorization:'JWT ' + token})})
    assert.ok(user?.collection === 'users')
    return user
  }
  const initialAccount = {
    email:'initial@example.invalid', displayName:'initial', password:randomBytes(32).toString('hex'),
  }
  const id = await initializeFirstAdmin(payload, initialAccount)
  const creator = await login(initialAccount)
  assert.equal(creator.id, id)
  const seed = {locale:'zh' as const, fallbackLocale:false as const, depth:0, overrideAccess:false}
  const adapter = payload.db
  const client = adapter.drizzle.$client
  const failures = new WeakSet<Error>()
  let attempts = 0
  // The platform creator may only create a draft. Keep this write on the
  // native Local API transaction so the reader blocks the physical commit.
  async function createSite() {
    const attempt = ++attempts
    const req: Partial<PayloadRequest> = {}
    try {
      const site = await payload.create({collection:'sites', ...seed, req, user:creator, draft:true, data:{
        slug:'busy-site', name:'busy-site', shortName:'busy-site', theme:'industrial-blue-dark',
        designVersion:'legacy', siteStatus:'active', _status:'draft',
      }})
      trace('site-committed', {attempt, id:site.id})
      return site
    } catch (error) {
      trace('site-rejected', {attempt, sameError:error instanceof Error && failures.has(error),
        transactionAttached:req.transactionID != null, sessions:Object.keys(adapter.sessions ?? {}).length})
      if (error instanceof Error) failures.add(error)
      throw error
    }
  }

  // A SHARED lock permits BEGIN IMMEDIATE and writes, but prevents the
  // exclusive upgrade at COMMIT. Keep the same live adapter for recovery.
  async function holdReader(write: () => Promise<unknown>, code: string) {
    const reader = fork(new URL(import.meta.url), ['--sqlite-reader', dir], {execArgv:['--import','tsx']})
    // Register before the handshake. The reader inherits stdio and we disconnect
    // IPC to release its lock, so wait for process exit, not stream closure.
    const exited = once(reader, 'exit')
    try {
      const [message] = await Promise.race([once(reader, 'message'), exited])
      assert.equal(message, 'shared')
      const probe = new DatabaseSync(file)
      try {
        probe.exec('BEGIN IMMEDIATE; ROLLBACK')
        assert.throws(() => probe.exec('BEGIN EXCLUSIVE'), {errcode:5})
      } finally { probe.close() }
      trace('shared-lock', {reader:reader.pid, writer:process.pid, journal:'delete', immediate:true, exclusive:'SQLITE_BUSY'})
      await assert.rejects(write(), (error: NodeJS.ErrnoException) => {
        trace('commit-rejected', {code:error.code, message:error.message})
        assert.equal(error.code, code)
        return true
      })
      assert.ok(reader.connected)
    } finally {
      if (reader.connected) reader.disconnect()
      const [exitCode, signal] = await exited
      trace('reader-exit', {reader:reader.pid, code:exitCode, signal})
    }
    assert.equal(reader.exitCode, 0)
    assert.equal(reader.signalCode, null)
    assert.ok(payload.db === adapter && adapter.drizzle.$client === client && !client.closed)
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
  assert.equal(saved._status, 'draft')

  // Bind a separate publisher to the committed site. An invitation has no
  // access by default, and the bind invalidates the invitee's old sessions.
  const invite = {email:'publisher@example.invalid', displayName:'publisher', password:randomBytes(32).toString('hex')}
  const invited = await payload.create({collection:'users', user:creator, overrideAccess:false,
    data:{...invite, role:'site_editor'}})
  const view = await accountView(await createLocalReq({user:creator}, payload))
  const target = view.accounts.find(account => account.id === invited.id)
  assert.ok(target)
  assert.deepEqual(target.grants, [])
  await changeAccount(await createLocalReq({user:creator}, payload), {
    sessionScope:view.sessionScope, requestId:'busy_grant', action:'bind',
    target:target.id, version:target.version, reason:'隔离事务回归的本站读回与发布',
    grant:{site:saved.id, duty:'publisher', actions:['read','publish']},
  })
  const user = await login(invite)
  assert.equal(user.id, invited.id)
  const stored = await payload.findByID({collection:'sites', ...seed, user, id:saved.id, draft:true})
  assert.equal(stored.slug, 'busy-site')
  const afterSite = counts()
  assert.equal(afterSite.sites, 1)
  assert.equal(afterSite.siteVersions, 1)
  trace('local-recovered', {id:stored.id, sites:afterSite.sites, versions:afterSite.siteVersions})

  // Replay the business key on the same client, never the failed request.
  const request = () => createLocalReq({user}, payload)
  const claim = {actorId:user.id, requestId:'busy_write', operation:'fixture', inputHash:'one'}
  let calls = 0
  const write = async () => store.withBuilderTransaction(await request(), async tx => {
    calls++
    assert.equal((await store.beginRequest(tx,claim)).state, 'claimed')
    await store.recordWrite(tx,'page',152,true,true)
    await store.completeRequest(tx,{...claim, siteId:stored.id, result:{id:152}})
  })
  await holdReader(write, 'RETRY_LATER')
  assert.equal(calls, 1)
  assert.deepEqual(counts(), afterSite)
  assert.equal(await store.readRequest(await request(),claim), null)
  await write()
  assert.equal(calls, 2)
  const committed = counts()
  assert.equal(committed.matching, 1)
  assert.equal(committed.results, 1)
  assert.equal(committed.revision, 1)
  await store.withBuilderTransaction(await request(), async tx => {
    assert.deepEqual(await store.beginRequest(tx,claim), {state:'ready',result:{id:152}})
    assert.equal((await store.beginRequest(tx,{...claim,inputHash:'two'})).state,'conflict')
  })
  assert.deepEqual(counts(), committed)
  trace('builder-recovered', {calls, matching:committed.matching, results:committed.results})

  // Publishing is a separate authorized write, after the one-version checks.
  await payload.update({collection:'sites', ...seed, user, id:saved.id, draft:false, data:{_status:'published'}})
  const published = await payload.findByID({collection:'sites', ...seed, user, id:saved.id, draft:false})
  assert.equal(published.slug, 'busy-site')
  assert.equal(published._status, 'published')
}, run => test('T02-4: physical commit failure rolls back and the live adapter accepts the next write', run))
