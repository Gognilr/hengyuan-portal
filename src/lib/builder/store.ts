import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'

type Id = string | number
type Kind = 'site' | 'page'
type Key = { actorId: Id; requestId: string }
type SessionState = {
  created: Set<string>
  expected: Map<string, number>
  claims: Map<string, { inputHash: string; receipt?: string }>
}
const sessions = new WeakMap<object, SessionState>()
const activeRequests = new WeakSet<PayloadRequest>()

export class BuilderStoreError extends Error {
  constructor(readonly code: 'PATH_TAKEN' | 'STALE' | 'DENIED' | 'RETRY_LATER') {
    super(code)
  }
}
function deny(): never { throw new BuilderStoreError('DENIED') }
function stale(): never { throw new BuilderStoreError('STALE') }
function retry(): never { throw new BuilderStoreError('RETRY_LATER') }

// Bind to Payload's SQLite transaction, not to its separate default client.
// Refuse a missing/closed adapter session rather than letting a write escape.
export async function database(req: PayloadRequest, readOnly = false) {
  const adapter = req.payload.db
  const id = await req.transactionID
  if (!id && readOnly) return adapter.drizzle
  const tx = id && adapter.sessions?.[id]?.db
  if (!tx) retry()
  return tx as unknown as typeof adapter.drizzle
}

// Pinned Drizzle libSQL raw get() normalizes rows[0] even when absent.
// Empty SELECT/RETURNING is a result, not a transaction error. Actual SQL
// failures still propagate and the caller still performs its own checks.
export async function firstRow<T = unknown>(
  db: Awaited<ReturnType<typeof database>>,
  statement: ReturnType<typeof sql>,
): Promise<T | undefined> {
  return (await db.all<T>(statement))[0]
}

function isSQLiteLockFailure(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'code' in error &&
    (error.code === 'SQLITE_BUSY' || error.code === 'SQLITE_LOCKED')
}

export async function withBuilderTransaction<T>(req: PayloadRequest, fn: (tx: PayloadRequest) => Promise<T>) {
  if (req.transactionID || activeRequests.has(req)) retry()
  const adapter = req.payload.db
  const id = randomUUID()
  const state: SessionState = { created: new Set(), expected: new Map(), claims: new Map() }
  activeRequests.add(req)
  try {
    await adapter.initializing
    const registry = adapter.sessions
    const db = adapter.drizzle
    if (!registry || !db || req.transactionID || req.payload.db !== adapter) retry()
    let entered = false
    let completed = false
    let result: T
    try {
      // The pinned libSQL driver uses a write transaction (BEGIN IMMEDIATE).
      // Await the driver's actual completion, not Payload's swallowed commit Promise.
      result = await db.transaction(async tx => {
        entered = true
        if (req.transactionID || registry[id] || adapter.sessions !== registry ||
            req.payload.db !== adapter || adapter.drizzle !== db) retry()
        let poisoned = false
        // Payload Local API uses this parent session for its own CRUD. A child
        // commit/rollback must only invalidate the parent; waiting here on the
        // outer Promise would deadlock a child that's unwinding after an error.
        const poison = async () => { poisoned = true }
        type RegistryEntry = NonNullable<typeof registry>[string]
        // Payload's generic registry type predates this driver's specific
        // transaction signature. Register the original callback object.
        const entry: RegistryEntry = { db: tx as unknown as RegistryEntry['db'], reject: poison, resolve: poison }
        registry[id] = entry
        req.transactionID = id
        sessions.set(tx, state)
        try {
          const value = await fn(req)
          const bound: object = await database(req)
          if (poisoned || state.expected.size || req.transactionID !== id || registry[id] !== entry ||
              adapter.sessions !== registry || adapter.drizzle !== db || req.payload.db !== adapter ||
              bound !== tx) retry()
          for (const claim of state.claims.values()) if (claim.receipt == null) retry()
          completed = true
          return value
        } finally {
          sessions.delete(tx)
          if (registry[id] === entry) delete registry[id]
        }
      }, { behavior: 'immediate' })
    } catch (error) {
      // Only map a physical begin/commit lock error. Do not hide errors from the
      // operation itself, replay the callback or treat a failed commit as success.
      if ((!entered || completed) && isSQLiteLockFailure(error)) {
        try {
          req.payload.logger.warn({ stage: entered ? 'commit' : 'begin' }, 'BUILDER_SQLITE_LOCK_CONFLICT')
        } catch {
          // Logging must not replace the original lock response.
        }
        retry()
      }
      throw error
    }
    if (req.transactionID !== id || req.payload.db !== adapter || adapter.drizzle !== db) retry()
    // No result is acknowledged without observing its exact durable receipt
    // using the base client after actual transaction completion.
    for (const [key,claim] of state.claims) {
      const row = await firstRow<{input_hash:string; result_ids:string}>(db, sql`
        SELECT input_hash,result_ids FROM builder_requests WHERE actor_request=${key} AND state='ready'`)
      const reason = !row ? 'missing_ready_receipt'
        : row.input_hash !== claim.inputHash ? 'input_hash_mismatch'
        : row.result_ids !== claim.receipt ? 'result_json_mismatch' : undefined
      if (reason) {
        try {
          req.payload.logger.warn({ reason }, 'BUILDER_RECEIPT_VERIFICATION_FAILED')
        } catch {
          // Observability must not replace the original fail-closed response.
        }
        retry()
      }
    }
    return result
  } finally {
    if (req.transactionID === id) delete req.transactionID
    activeRequests.delete(req)
  }
}

export async function isBuilderTransaction(req: PayloadRequest) {
  return !!req.transactionID && sessions.has(await database(req))
}
export async function isNewBuilderSite(req: PayloadRequest, id: number) {
  return sessions.get(await database(req))?.created.has(objectKey('site', id)) === true
}
function actorKey(req: PayloadRequest, key: Key) {
  if (!req.user || String(req.user.id) !== String(key.actorId) ||
      !/^[a-zA-Z0-9_-]{8,64}$/.test(key.requestId)) deny()
  return String(req.user.id) + '/' + key.requestId
}
type Stored = {
  state: 'pending' | 'ready' | 'failed'; step: string; siteId?: string; result?: object
}
type Row = {
  state: Stored['state']; site_id: string | null; result_ids: string | null
  step: string; operation: string; input_hash: string
}

async function lookup(req: PayloadRequest, key: Key) {
  const db = await database(req, true)
  return firstRow<Row>(db, sql`SELECT state,site_id,step,result_ids,operation,input_hash FROM builder_requests
    WHERE actor_request=${actorKey(req,key)}`)
}

export async function readRequest(req: PayloadRequest, key: Key): Promise<Stored | null> {
  const row = await lookup(req,key)
  if (!row) return null
  return { state: row.state, siteId: row.site_id ?? undefined, step: row.step,
    result: row.result_ids ? JSON.parse(row.result_ids) : undefined }
}

export async function beginRequest(req: PayloadRequest, key: Key & {operation: string; inputHash: string}):
  Promise<{ state: 'claimed' | 'ready' | 'pending' | 'conflict'; result?: object }> {
  const db = await database(req)
  const state = sessions.get(db)
  if (!state) retry()
  const claim = await firstRow<{id:number}>(db, sql`INSERT INTO builder_requests
    (actor_request,actor_id,request_id,operation,input_hash,state,step,changed_at)
    VALUES (${actorKey(req,key)},${String(key.actorId)},${key.requestId},${key.operation},${key.inputHash},
      'pending','start',${new Date().toISOString()}) ON CONFLICT(actor_request) DO NOTHING RETURNING id`)
  if (claim) {
    state.claims.set(actorKey(req,key),{inputHash:key.inputHash})
    return { state: 'claimed' }
  }
  const row = await lookup(req,key)
  if (!row) retry()
  if (row.operation !== key.operation || row.input_hash !== key.inputHash) return { state: 'conflict' }
  if (row.state === 'pending') return { state: 'pending' }
  if (row.state !== 'ready' || !row.result_ids) retry()
  return { state: 'ready', result: JSON.parse(row.result_ids) }
}

export async function completeRequest(req: PayloadRequest, key: Key & {siteId: Id; result: object}) {
  const db = await database(req)
  const claim = sessions.get(db)?.claims.get(actorKey(req,key))
  if (!claim || claim.receipt != null) retry()
  const receipt = JSON.stringify(key.result)
  const updated = await firstRow(db, sql`UPDATE builder_requests SET state='ready', step='complete',
    result_ids=${receipt},site_id=${String(key.siteId)},changed_at=${new Date().toISOString()}
    WHERE actor_request=${actorKey(req,key)} AND state='pending' RETURNING id`)
  if (!updated) retry()
  claim.receipt = receipt
}

export async function appendEvent(req: PayloadRequest, e: Key & {
  action: string; siteId: Id; objectKind: string; objectId: Id
  fromRev: number | null; toRev: number | null; outcome: string
}) {
  actorKey(req,e)
  const db = await database(req)
  const row = await firstRow<{id:number}>(db, sql`INSERT INTO builder_events
    (actor_id,site_id,action,object_kind,object_id,from_rev,to_rev,time,outcome,request_id)
    VALUES (${String(e.actorId)},${String(e.siteId)},${e.action},${e.objectKind},${String(e.objectId)},
       ${e.fromRev},${e.toRev},${new Date().toISOString()},${e.outcome},${e.requestId}) RETURNING id`)
  if (!row?.id) retry()
  return String(row.id)
}

const objectKey = (kind: Kind, id: Id) => kind + '/' + id
export async function getRevision(req: PayloadRequest, kind: Kind, id: Id) {
  const db = await database(req, true)
  const row = await firstRow<{revision:number}>(db, sql`SELECT revision FROM builder_revisions
    WHERE object_key=${objectKey(kind,id)}`)
  // The caller must resolve and authorize the document before reading its revision.
  return row ? Number(row.revision) : 1
}

export async function expectRevision(req: PayloadRequest, kind: Kind, id: Id, revision: number) {
  const db = await database(req)
  const state = sessions.get(db)
  if (!state) retry()
  const key = objectKey(kind,id)
  if (state.expected.has(key) || !Number.isSafeInteger(revision) || revision < 1 ||
      (await getRevision(req,kind,id)) !== revision) stale()
  state.expected.set(key,revision)
}

export async function recordWrite(req: PayloadRequest, kind: Kind, id: Id, create: boolean, v1: boolean) {
  const db = await database(req)
  const state = sessions.get(db)
  const key = objectKey(kind,id)
  const stamp = new Date().toISOString()
  if (create) {
    const created = await firstRow(db, sql`INSERT INTO builder_revisions(object_key,kind,object_id,revision,stamp)
      VALUES(${key},${kind},${String(id)},1,${stamp}) ON CONFLICT(object_key) DO NOTHING RETURNING revision`)
    if (!created) stale()
    state?.created.add(key)
    return
  }
  const base = state?.expected.get(key)
  // Uncontrolled v1 saves, restores and writes without a matching base fail closed.
  if ((v1 || state) && !base) stale()
  if (base != null) state?.expected.delete(key)
  const expected = base ?? await getRevision(req, kind, id)
  const next = state?.created.has(key) ? 1 : expected + 1
  if (expected === 1) {
    await db.run(sql`INSERT INTO builder_revisions(object_key,kind,object_id,revision,stamp)
      VALUES (${key},${kind},${String(id)},1,${stamp}) ON CONFLICT(object_key) DO NOTHING`)
  }
  const changed = await firstRow(db, sql`UPDATE builder_revisions SET revision=${next},stamp=${stamp}
    WHERE object_key=${key} AND revision=${expected} RETURNING revision`)
  if (!changed) stale()
}

// Protect both the public slug and a renamed draft until publication. Legacy
// collisions remain untouched; new claims compare with unindexed legacy rows too.
export async function claimPath(req: PayloadRequest, site: Id, page: Id, slug: string) {
  const db = await database(req)
  const owner = objectKey('page',page)
  const path = slug === 'home' ? '/' : '/' + slug
  const normal = String(site) + ':' + path
  const conflict = await firstRow(db, sql`SELECT 1 FROM pages WHERE site_id=${site} AND id<>${page}
      AND (slug=${slug} OR (${slug}='home' AND is_home=1))
    UNION ALL SELECT 1 FROM _pages_v WHERE latest=1 AND version_site_id=${site} AND parent_id<>${page}
      AND (version_slug=${slug} OR (${slug}='home' AND version_is_home=1))
    UNION ALL SELECT 1 FROM redirects WHERE site_id=${site} AND active=1 AND "from"=${path} LIMIT 1`)
  if (conflict) throw new BuilderStoreError('PATH_TAKEN')
  const claimed = await firstRow(db, sql`INSERT INTO route_claims (site_id,path,kind,owner_key,normalized_key)
    VALUES (${String(site)},${path},'page',${owner},${normal})
    ON CONFLICT(normalized_key) DO UPDATE SET path=excluded.path WHERE owner_key=excluded.owner_key RETURNING id`)
  if (!claimed) throw new BuilderStoreError('PATH_TAKEN')
  await db.run(sql`DELETE FROM route_claims WHERE owner_key=${owner} AND normalized_key<>${normal}
    AND NOT EXISTS(SELECT 1 FROM pages WHERE id=${page} AND _status='published'
      AND route_claims.path=(CASE WHEN is_home=1 OR slug='home' THEN '/' ELSE '/'||slug END))`)
}

export async function recordDelete(req: PayloadRequest, kind: Kind, id: Id) {
  const db = await database(req)
  const key = objectKey(kind,id)
  await db.run(sql`DELETE FROM builder_revisions WHERE object_key=${key}`)
  await db.run(sql`DELETE FROM route_claims WHERE owner_key=${key}`)
  if (kind === 'page') await db.run(sql`DELETE FROM route_claims WHERE owner_key=${'issue/'+id}`)
}

export async function versionOfSite(req: PayloadRequest, siteId: Id) {
  const db = await database(req)
  const site = await firstRow<{ design_version: string | null }>(db, sql`
    SELECT design_version FROM sites WHERE id=${siteId}`)
  if (!site) deny()
  return site.design_version ?? 'legacy'
}

export async function pageOwner(req: PayloadRequest, id: Id) {
  const db = await database(req)
  const doc = await firstRow<{site_id:number}>(db, sql`SELECT site_id FROM pages WHERE id=${id}`)
  if (!doc?.site_id) deny()
  return doc.site_id
}

export async function reserveFirstUser(req: PayloadRequest) {
  const db = await database(req)
  const reserved = await firstRow(db, sql`INSERT INTO builder_revisions (object_key,kind,object_id,revision,stamp)
    SELECT 'bootstrap/first-user','bootstrap','first-user',1,${new Date().toISOString()}
    WHERE NOT EXISTS(SELECT 1 FROM users)
    ON CONFLICT(object_key) DO NOTHING RETURNING id`)
  if (!reserved) deny()
}

/** Redirects and pages share a namespace. A failed hook rolls back both
 * the rule change and ownership of its previous path. No legacy backfill. */
export async function claimRedirect(req: PayloadRequest, site: Id, id: Id, rule?: {from:string; to:string}) {
  const db = await database(req)
  const owner = 'redirect/' + id
  await db.run(sql`DELETE FROM route_claims WHERE owner_key=${owner}`)
  if (!rule) return
  const slug = rule.from.slice(1)
  const conflict = await firstRow(db, sql`SELECT 1 FROM pages WHERE site_id=${site} AND slug=${slug}
    UNION ALL SELECT 1 FROM _pages_v WHERE latest=1 AND version_site_id=${site} AND version_slug=${slug}
    UNION ALL SELECT 1 FROM redirects WHERE site_id=${site} AND "from"=${rule.from} AND id<>${id} AND active=1 LIMIT 1`)
  if (conflict) throw new BuilderStoreError('PATH_TAKEN')
  const seen = new Set([rule.from])
  let path = rule.to
  for (;;) {
    if (seen.has(path) || seen.size >= 12) throw new BuilderStoreError('PATH_TAKEN')
    seen.add(path)
    const next = await db.all<{to:string}>(sql`SELECT "to" FROM redirects
      WHERE site_id=${site} AND active=1 AND "from"=${path} LIMIT 2`)
    if (!next.length) break
    if (next.length !== 1) throw new BuilderStoreError('PATH_TAKEN')
    path = next[0].to
  }
  const normalized = String(site)+':'+rule.from
  const row = await firstRow(db, sql`INSERT INTO route_claims (site_id,path,kind,owner_key,normalized_key)
    VALUES(${String(site)},${rule.from},'redirect',${owner},${normalized})
    ON CONFLICT(normalized_key) DO NOTHING RETURNING id`)
  if (!row) throw new BuilderStoreError('PATH_TAKEN')
}
