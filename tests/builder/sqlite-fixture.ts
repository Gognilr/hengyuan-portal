import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { existsSync, lstatSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Payload } from 'payload'
import { resolvePortalRuntime } from '../../src/portal-runtime'
import { privateMediaDir } from '../../src/access/mediaStorage'

type Fixture = 'e02' | 'e05'
type Body = (dir: string, attach: (db: Payload) => void) => Promise<void>
type Failure = { stage: string; message: string; stack?: string; code?: string }

export function trace(stage: string, data: object) {
  console.log('SQLITE_FIXTURE ' + JSON.stringify({ stage, ...data }))
}

export function checkTarget(dir: string, file: string, media: string) {
  const { databasePath, profile } = resolvePortalRuntime(process.env)
  assert.equal(databasePath, join(dir, file))
  assert.equal(privateMediaDir(), join(dir, media))
  assert.deepEqual(readdirSync(dir), [])
  trace('isolated', { databasePath, media: privateMediaDir(), profile, empty: true })
}

// Only synthetic identifiers and counts leave the database.
export function snapshot(file: string, request: string, object: string) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const [row] = db.prepare(`
      SELECT (SELECT count(*) FROM users) AS users,
        (SELECT count(*) FROM builder_requests) AS requests,
        (SELECT count(*) FROM builder_requests WHERE request_id=?) AS matching,
        (SELECT count(*) FROM builder_requests WHERE request_id=? AND state='ready' AND result_ids IS NOT NULL) AS results,
        (SELECT count(*) FROM builder_revisions) AS revisions,
        (SELECT revision FROM builder_revisions WHERE object_key=?) AS revision,
        (SELECT count(*) FROM route_claims) AS claims,
        (SELECT count(*) FROM builder_events) AS events,
        (SELECT count(*) FROM builder_events WHERE request_id=?) AS matchingEvents,
        (SELECT count(*) FROM _pages_v) AS pageVersions,
        (SELECT count(*) FROM _sites_v) AS siteVersions
    `).all(request, request, object, request)
    trace('counts', { request, object, ...row })
    return row
  } finally { db.close() }
}

function failure(stage: string, error: unknown): Failure {
  const e = error instanceof Error ? error : new Error(String(error))
  return { stage, message: e.message, stack: e.stack, code: (e as NodeJS.ErrnoException).code }
}

function checked(dir: string, name: Fixture) {
  assert.equal(dirname(dir), realpathSync(tmpdir()))
  assert.match(basename(dir), new RegExp('^hy-' + name + '-[a-zA-Z0-9]{6}$'))
  assert.ok(lstatSync(dir).isDirectory() && realpathSync(dir) === dir)
}

async function owner(dir: string, name: Fixture, body: Body) {
  const failures: Failure[] = []
  let db: Payload | undefined
  async function step(stage: string, fn: () => Promise<void> | void) {
    const start = performance.now()
    try {
      await fn()
      trace(stage, { ok: true, ms: performance.now() - start })
    } catch (error) {
      const info = failure(stage, error)
      failures.push(info)
      trace(stage, { ok: false, ms: performance.now() - start, ...info })
    }
  }
  await step('body', async () => {
    checked(dir, name)
    assert.deepEqual(readdirSync(dir), [])
    await body(dir, payload => { db = payload })
    if (process.env.QY_SQLITE_FAULT) throw Error('INJECTED_BODY_FAILURE')
  })
  if (db) {
    const payload = db
    const client = payload.db.drizzle.$client
    const { sessions } = payload.db
    await step('destroy', async () => {
      await payload.destroy()
      if (process.env.QY_SQLITE_FAULT === 'triple') throw Error('INJECTED_DESTROY_FAILURE')
    })
    await step('client-close', () => {
      if (!client.closed) client.close()
      assert.ok(sessions)
      trace('connection', { closed: client.closed, sessions: Object.keys(sessions).length })
      assert.ok(client.closed)
      assert.equal(Object.keys(sessions).length, 0)
    })
  } else {
    trace('connection', { attached: false })
    if (!failures.length) failures.push(failure('connection', Error('No Payload connection')))
  }
  process.send!({ failures })
  if (failures.length) process.exitCode = 1
}

// libSQL transfers its current handle to each transaction. Closing the current
// client does not guarantee Windows has released those other file handles.
// Keep all competing sessions in ONE process. Only its parent removes the DB.
export async function sqliteFixture(url: string, name: Fixture, body: Body,
  register: (run: () => Promise<void>) => void) {
  if (process.send && process.argv[2] === '--sqlite-owner') {
    await owner(process.argv[3], name, body)
    return
  }
  register(async () => {
    assert.ok([undefined, 'double', 'triple'].includes(process.env.QY_SQLITE_FAULT))
    assert.ok([undefined, '1'].includes(process.env.QY_SQLITE_SERIES))
    const dir = mkdtempSync(join(realpathSync(tmpdir()), 'hy-' + name + '-'))
    const file = join(dir, name === 'e02' ? 'hengyuan-demo.sqlite' : 'e05.sqlite')
    const failures: Failure[] = []
    const start = performance.now()
    try {
      checked(dir, name)
      const env = { ...process.env }
      delete env.NODE_TEST_CONTEXT
      const child = fork(new URL(url), ['--sqlite-owner', dir], { env, execArgv: ['--import', 'tsx'] })
      let reported = false
      child.on('message', (result: { failures: Failure[] }) => {
        reported = true
        failures.push(...result.failures)
      })
      const code = await new Promise<number | null>(resolve => {
        child.on('error', e => failures.push(failure('process', e)))
        child.once('close', resolve)
      })
      trace('owner-exit', { code, reported, ms: performance.now() - start })
      if (!reported || (code !== 0 && !failures.length)) throw Error('SQLite fixture process failed: ' + code)
      const release = performance.now()
      if (existsSync(file)) {
        const probe = new DatabaseSync(file)
        try { probe.exec('BEGIN EXCLUSIVE; ROLLBACK') } finally { probe.close() }
        trace('exclusive', { ok: true, ms: performance.now() - release })
        if (name === 'e02' && failures.length) {
          const rolledBack = snapshot(file, 'path_owner_replay', 'bootstrap/first-user')
          trace('after-failure', { ready: rolledBack.results, matching: rolledBack.matching })
        }
      } else if (!failures.length) throw Error('SQLite fixture database is missing')
    } catch (error) {
      failures.push(failure('release', error))
      trace('release', { ok: false, ...failures.at(-1) })
    }
    const cleanup = performance.now()
    let held: DatabaseSync | undefined
    try {
      checked(dir, name)
      if (process.env.QY_SQLITE_FAULT) held = new DatabaseSync(join(dir, 'injected-lock.sqlite'))
      rmSync(dir, { recursive: true })
      assert.ok(!existsSync(dir))
      trace('cleanup', { ok: true, ms: performance.now() - cleanup, residual: false })
    } catch (error) {
      failures.push(failure('cleanup', error))
      trace('cleanup', { ok: false, ms: performance.now() - cleanup, ...failures.at(-1) })
    } finally {
      if (held) {
        try {
          held.close()
          if (existsSync(dir)) {
            checked(dir, name)
            rmSync(dir, { recursive: true })
          }
          trace('fault-recovery', { residual: existsSync(dir) })
        } catch (error) { failures.push(failure('fault-recovery', error)) }
      }
    }
    if (failures.length) {
      const errors = failures.map(f => Object.assign(new Error(f.message), f))
      throw new AggregateError(errors, failures.map(f => f.stage + ': ' + f.message).join(' | '), { cause: errors[0] })
    }
  })
}
