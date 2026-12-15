import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes, createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { after, before, test } from 'node:test'

const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next')
const tscBin = createRequire(import.meta.url).resolve('typescript/bin/tsc')
let root, demoDir, demoFile, prodFile, legacyFile
const supplied = {
  ...process.env,
  PAYLOAD_SECRET: randomBytes(32).toString('hex'),
  PORTAL_DEMO_ADMIN_PASSWORD: randomBytes(24).toString('hex'),
  PAYLOAD_DROP_DATABASE: 'false',
  PAYLOAD_MIGRATING: 'false',
  NEXT_TELEMETRY_DISABLED: '1',
  NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3000',
}
delete supplied.DATABASE_URI
delete supplied.PAYLOAD_CONFIG_PATH

const envFor = (profile, file, nodeEnv) => ({
  ...supplied, NODE_ENV: nodeEnv, PORTAL_PROFILE: profile,
  DATABASE_URI: pathToFileURL(file).href, PORTAL_DEMO_DIR: demoDir,
})

function command(args, env, expected = 0) {
  const result = spawnSync(process.execPath, args, { env, encoding: 'utf8', timeout: 240000, maxBuffer: 8 * 1024 * 1024 })
  const output = (result.stdout || '') + (result.stderr || '')
  if (result.error) throw result.error
  if (expected === 0) assert.equal(result.status, 0, output)
  else {
    assert.equal(result.status, 1, output)
    assert.match(output, expected)
  }
  return output
}

function sha(file) { return createHash('sha256').update(readFileSync(file)).digest('hex') }
function withSql(file, fn) {
  const db = new DatabaseSync(file, { readOnly: true })
  try { return fn(db) } finally { db.close() }
}
function count(db, table) { return db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n }

before(() => {
  root = mkdtempSync(join(tmpdir(), 'hengyuan-g0-'))
  demoDir = join(root, 'demo')
  mkdirSync(demoDir, { mode: 0o700 })
  demoFile = join(demoDir, 'hengyuan-demo.sqlite')
  prodFile = join(root, 'new-production.sqlite')
  legacyFile = join(root, 'legacy-development.sqlite')
})
after(() => { if (root) rmSync(root, { recursive: true, force: true }) })

test('G0 production bootstrap creates empty migrated schema and is non-destructive', () => {
  const env = envFor('production', prodFile, 'production')
  const output = command(['--import', 'tsx', 'scripts/init-production.ts'], env)
  assert.match(output, /PORTAL_INIT_COMPLETE/)
  if (env.PORTAL_SQLITE_TRANSPORT === 'node' && output.includes('PORTAL_SQLITE_TRANSPORT_READY')) {
    console.log('E12_NATIVE_G0_DRIVER_READY')
  }
  withSql(prodFile, db => {
    assert.equal(count(db, 'users'),0)
    assert.equal(count(db, 'sites'),0)
    assert.equal(count(db, 'products'),0)
    assert.ok(count(db, 'payload_migrations') >= 1)
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM payload_migrations WHERE name='20261209_101516_g0_initial'").get().n,1)
  })
  const prior = sha(prodFile)
  command(['--import', 'tsx', 'scripts/init-production.ts'], env, /PORTAL_INIT_DATABASE_EXISTS/)
  assert.equal(sha(prodFile), prior)
})

test('G0 production refuses demo seeding and wrong-path demo commands never touch the target', () => {
  const prior = sha(prodFile)
  command(['--import', 'tsx', 'src/seed.ts'], envFor('production', prodFile, 'production'), /PORTAL_DEMO_ONLY/)
  command(['--import', 'tsx', 'src/seed.ts'], envFor('demo', prodFile, 'test'), /PORTAL_DEMO_TARGET_MISMATCH/)
  command(['--import', 'tsx', 'src/seed.ts'], envFor('demo', demoFile, 'production'), /PORTAL_DEMO_ONLY/)
  command(['--import', 'tsx', 'scripts/init-production.ts'], { ...envFor('production', prodFile, 'production'), PAYLOAD_SECRET: '' }, /PORTAL_SECRET_REQUIRED/)
  assert.equal(sha(prodFile), prior)
})

test('G0 demo seeds two real sites and preserves exact DB bytes on second invocation', () => {
  const env = envFor('demo', demoFile, 'test')
  assert.match(command(['--import', 'tsx', 'src/seed.ts'], env), /PORTAL_DEMO_COMPLETE/)
  withSql(demoFile, db => {
    assert.equal(count(db, 'users'),1)
    assert.equal(count(db, 'sites'),2)
    assert.equal(count(db, 'pages'),2)
    assert.equal(count(db, 'products'),2)
    for (const table of ['sites','products','pages']) {
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM " + table + " WHERE _status='published'").get().n,2)
    }
    assert.deepEqual(db.prepare("SELECT s.slug AS site, p.slug AS product FROM products p JOIN sites s ON s.id=p.site_id ORDER BY s.slug").all().map(row => ({...row})), [
      {site:'g0-carbon',product:'g0-sample'}, {site:'g0-materials',product:'g0-sample'},
    ])
  })
  const prior = sha(demoFile)
  command(['--import', 'tsx', 'src/seed.ts'], env, /PORTAL_DEMO_DATABASE_EXISTS/)
  assert.equal(sha(demoFile), prior)
})

test('G0 existing development-push data remains readable without production schema push', () => {
  const historical = envFor('development', legacyFile, 'test')
  delete historical.PORTAL_SQLITE_TRANSPORT
  delete historical.PORTAL_NODE_SQLITE_ROOT
  command(['--import', 'tsx', 'tests/g0-legacy-probe.ts', 'create-legacy'], historical)
  const prior = sha(legacyFile)
  const prod = envFor('production', legacyFile, 'production')
  command(['--import', 'tsx', 'scripts/init-production.ts'], prod, /PORTAL_INIT_DATABASE_EXISTS/)
  const result = command(['--import', 'tsx', 'tests/g0-legacy-probe.ts', 'read-legacy'], prod)
  assert.match(result, /PORTAL_LEGACY_RECORD_PRESERVED/)
  assert.equal(sha(legacyFile), prior)
  if (prod.PORTAL_SQLITE_TRANSPORT === 'node' && result.includes('PORTAL_SQLITE_TRANSPORT_READY')) {
    console.log('E12_NATIVE_G0_LEGACY_READ_DRIVER_READY')
  }
})

test('G0 Next route types and TypeScript check are real', () => {
  const env = envFor('demo', demoFile, 'production')
  command([nextBin, 'typegen'], env)
  command([tscBin, '--noEmit', '--incremental', 'false'], env)
  assert.ok(statSync('.next/types/routes.d.ts').size > 0)
})

test('G0 production build generates a real build ID', () => {
  command([nextBin, 'build'], envFor('demo', demoFile, 'production'))
  assert.ok(readFileSync('.next/BUILD_ID', 'utf8').trim())
})

async function loopbackPort() {
  const socket = createServer()
  socket.listen(0,'127.0.0.1')
  await once(socket,'listening')
  const port = socket.address().port
  await new Promise((resolve, reject) => socket.close(error => error ? reject(error) : resolve()))
  return port
}

test('G0 production HTTP serves nonempty, scoped product pages for both sites', { timeout: 65000 }, async () => {
  const port = await loopbackPort()
  const origin = 'http://127.0.0.1:' + port
  const child = spawn(process.execPath, [nextBin, 'start', '-H', '127.0.0.1', '-p', String(port)], {
    env: envFor('demo', demoFile, 'production'), stdio: ['ignore','pipe','pipe'],
  })
  let details = '', nativeOpen = false
  const capture = data => {
    details = (details + data).slice(-3000)
    if (details.includes('PORTAL_SQLITE_TRANSPORT_READY')) nativeOpen = true
  }
  child.stdout.on('data', capture)
  child.stderr.on('data', capture)
  const stopped = once(child, 'exit')
  try {
    let ready = false
    for (let i=0; i<80; i++) {
      if (child.exitCode !== null) break
      try { const r = await fetch(origin, { signal: AbortSignal.timeout(700) }); await r.text(); if (r.ok) { ready=true; break } }
      catch { /* Next has not bound the loopback listener yet. */ }
      await sleep(350)
    }
    assert.ok(ready, 'Next production server failed readiness: ' + details)
    const routes = [
      ['g0-carbon','G0 碳材试验样品','G0 材料试验样品'],
      ['g0-materials','G0 材料试验样品','G0 碳材试验样品'],
    ]
    for (const [slug,own,other] of routes) {
      const res = await fetch(origin + '/sites/' + slug + '/products/g0-sample', { signal: AbortSignal.timeout(12000) })
      assert.equal(res.status, 200, slug + ' did not serve a product page')
      const html = await res.text()
      const title = html.match(/<title>([^<]+)<\/title>/)?.[1]
      assert.ok(title?.includes(own), slug + ' served an empty or wrong page: ' + title)
      assert.ok(!html.includes(other), slug + ' rendered the other product')
    }
    const english = await fetch(origin + '/sites/g0-carbon/products/g0-sample?lang=en', { signal: AbortSignal.timeout(12000) })
    assert.equal(english.status,200)
    assert.match(await english.text(),/<title>G0 Carbon Test Product/)
    if (process.env.PORTAL_SQLITE_TRANSPORT === 'node' && nativeOpen) {
      console.log('E12_NATIVE_G0_HTTP_DRIVER_READY')
    }
  } finally {
    child.kill()
    await stopped
  }
})
