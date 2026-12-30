import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import { drizzle } from '@payloadcms/db-sqlite/drizzle/libsql'
import type { PayloadRequest } from 'payload'
import { currentAccount } from '../../access/current'
import { hasPlatform } from '../../access/policy'
import type { AssistConfigReceipt } from './offline/config-contract'
import { reachableRedirectTarget } from '../site/redirect-target'
import { industryPagePath, readableAliasSlug, readablePageSlug, routeCollisionKey, validOrdinarySlug } from '../site/routes'
import { available, hasIncomingAlias, redirectDestination, routeInventory, siteRoutes } from './route-claims'

type Id = string | number
type Kind = 'site' | 'page'
type Key = { actorId: Id; requestId: string }
type SessionState = {
  created: Set<string>
  expected: Map<string, number>
  claims: Map<string, { inputHash: string; operation: string; receipt?: string }>
  move?: { site: string; owner: string; from: string; to: string; pending: boolean }
}
// Payload can retain its collection hooks when Next reloads the route that
// started a transaction. Both copies must see the same live SQLite handle.
// Never identify a transaction by its request ID or by user-supplied data.
type ActiveSessions = {
  sessions: WeakMap<object, { adapter: object; state: SessionState }>
  activeRequests: WeakSet<PayloadRequest>
}
const sessionKey = Symbol.for('hengyuan-portal.builder-transactions.v1')
const readKey = Symbol.for('hengyuan-portal.preview-reads')
const shared = globalThis as typeof globalThis & {
  [sessionKey]?: ActiveSessions
  [readKey]?: WeakMap<object, Set<Promise<void>>>
}
const { sessions, activeRequests } = shared[sessionKey] ??= {
  sessions: new WeakMap<object, { adapter: object; state: SessionState }>(),
  activeRequests: new WeakSet<PayloadRequest>(),
}
const snapshots = shared[readKey] ??= new WeakMap<object, Set<Promise<void>>>()

function sessionFor(req: PayloadRequest, tx: object) {
  const current = sessions.get(tx)
  return current && current.adapter === req.payload.db ? current.state : undefined
}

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

export function withBuilderTransaction<T>(req: PayloadRequest, fn: (tx: PayloadRequest) => Promise<T>) {
  return withSession(req,fn,false)
}

// All three frames and their images can arrive together. Use independent
// read snapshots on the configured adapter, never BEGIN IMMEDIATE per file.
// Only the projection reader enters this path. Commands retain the original
// write transaction and its receipt/rollback checks.
export function withPreviewRead<T>(req: PayloadRequest, fn: (tx: PayloadRequest) => Promise<T>) {
  const adapter = req.payload.db
  const readers = snapshots.get(adapter) ?? new Set<Promise<void>>()
  snapshots.set(adapter, readers)
  const done = Promise.withResolvers<void>()
  readers.add(done.promise)
  return withSession(req,fn,true).finally(() => {
    readers.delete(done.promise)
    done.resolve()
  })
}

export function pendingPreviewReads(adapter: object) {
  const readers = snapshots.get(adapter)
  if (readers?.size) return Promise.all(readers)
}

async function withSession<T>(req: PayloadRequest, fn: (tx: PayloadRequest) => Promise<T>, preview:boolean) {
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
      // libSQL's Drizzle driver ignores the behavior option and invokes
      // client.transaction() with no arguments. Override only that entry on
      // a private facade; the shared client is never modified or replaced.
      const transactionDB = preview ? drizzle({
        client:Object.create(null,{ transaction:{value:() => db.$client.transaction('read')} }),
        schema:adapter.schema,
      }) as typeof db : db
      result = await transactionDB.transaction(async tx => {
        entered = true
        if (req.transactionID || registry[id] || sessions.has(tx) || adapter.sessions !== registry ||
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
        sessions.set(tx, { adapter, state })
        try {
          const value = await fn(req)
          const bound: object = await database(req)
          if (poisoned || state.expected.size || state.move?.pending || req.transactionID !== id || registry[id] !== entry ||
              adapter.sessions !== registry || adapter.drizzle !== db || req.payload.db !== adapter ||
              bound !== tx) retry()
          for (const claim of state.claims.values()) if (claim.receipt == null) retry()
          completed = true
          return value
        } finally {
          sessions.delete(tx)
          if (registry[id] === entry) delete registry[id]
        }
      }, { behavior: preview ? 'deferred' : 'immediate' })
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
  return !!req.transactionID && !!sessionFor(req, await database(req))
}
export async function isNewBuilderSite(req: PayloadRequest, id: number) {
  return sessionFor(req, await database(req))?.created.has(objectKey('site', id)) === true
}
function actorKey(req: PayloadRequest, key: Key) {
  if (!req.user || String(req.user.id) !== String(key.actorId) ||
      !/^[a-zA-Z0-9_-]{8,64}$/.test(key.requestId)) deny()
  return String(req.user.id) + '/' + key.requestId
}
type Stored = {
  operation: string; inputHash: string
  state: 'pending' | 'ready' | 'failed'; step: string; siteId?: string; result?: object
}
type Row = {
  state: Stored['state']; site_id: string | null; result_ids: string | null
  step: string; operation: string; input_hash: string
}

export function isConfigOperation(operation: string) {
  return operation === 'assist/config' || operation === 'assist/config/activate'
}

function requireConfigActor(req: PayloadRequest) {
  if (req.user?.role !== 'super_admin' || !hasPlatform(req.user, 'assistant')) deny()
}

function requestResult(row: Row): object | undefined {
  if (!row.result_ids) return
  const result: unknown = JSON.parse(row.result_ids)
  if (!result || typeof result !== 'object' || Array.isArray(result)) retry()
  const config = 'kind' in result && result.kind === 'assist-config'
  if (config !== isConfigOperation(row.operation)) retry()
  if (config && (row.site_id !== null || !('receipt' in result) || !result.receipt ||
      typeof result.receipt !== 'object' ||
      ('activeRevision' in result.receipt) !== (row.operation === 'assist/config/activate'))) retry()
  return result
}

async function lookup(req: PayloadRequest, key: Key) {
  const db = await database(req, true)
  return firstRow<Row>(db, sql`SELECT state,site_id,step,result_ids,operation,input_hash FROM builder_requests
    WHERE actor_request=${actorKey(req,key)}`)
}

export async function readRequest(req: PayloadRequest, key: Key): Promise<Stored | null> {
  const row = await lookup(req,key)
  if (!row) return null
  if (isConfigOperation(row.operation)) {
    requireConfigActor(req)
    if (row.site_id !== null) retry()
  }
  return { operation: row.operation, inputHash: row.input_hash,
    state: row.state, siteId: row.site_id ?? undefined, step: row.step,
    result: requestResult(row) }
}

export async function beginRequest(req: PayloadRequest, key: Key & {operation: string; inputHash: string}):
  Promise<{ state: 'claimed' | 'ready' | 'pending' | 'conflict'; result?: object }> {
  const db = await database(req)
  const state = sessionFor(req, db)
  if (!state) retry()
  if (isConfigOperation(key.operation)) requireConfigActor(req)
  if (key.operation !== 'sites' && await firstRow(db, sql`SELECT 1 FROM site_intents
    WHERE actor_request=${actorKey(req,key)} AND expires_at>${new Date().toISOString()}`)) {
    return { state: 'conflict' }
  }
  const claim = await firstRow<{id:number}>(db, sql`INSERT INTO builder_requests
    (actor_request,actor_id,request_id,operation,input_hash,state,step,changed_at)
    VALUES (${actorKey(req,key)},${String(key.actorId)},${key.requestId},${key.operation},${key.inputHash},
      'pending','start',${new Date().toISOString()}) ON CONFLICT(actor_request) DO NOTHING RETURNING id`)
  if (claim) {
    state.claims.set(actorKey(req,key),{inputHash:key.inputHash,operation:key.operation})
    return { state: 'claimed' }
  }
  const row = await lookup(req,key)
  if (!row) retry()
  if (row.operation !== key.operation || row.input_hash !== key.inputHash) return { state: 'conflict' }
  if (isConfigOperation(row.operation) && row.site_id !== null) retry()
  if (row.state === 'pending') return { state: 'pending' }
  if (row.state !== 'ready' || !row.result_ids) retry()
  return { state: 'ready', result: requestResult(row) }
}

// Keep the actor/request key global across domains, including prepared sites.
// A platform receipt is never associated with a tenant, even for an operator
// who also manages sites. Neither scope can complete the other's claim.
type Completion = {siteId: Id; result: object} |
  {siteId: null; result: {kind: 'assist-config'; receipt: AssistConfigReceipt}}
export async function completeRequest(req: PayloadRequest, key: Key & Completion) {
  const db = await database(req)
  const claim = sessionFor(req, db)?.claims.get(actorKey(req,key))
  if (!claim || claim.receipt != null) retry()
  if (key.siteId === null) {
    requireConfigActor(req)
    const operation = 'activeRevision' in key.result.receipt ? 'assist/config/activate' : 'assist/config'
    if (claim.operation !== operation || key.result.kind !== 'assist-config') retry()
  } else if (isConfigOperation(claim.operation)) retry()
  const siteId = key.siteId === null ? null : String(key.siteId)
  const receipt = JSON.stringify(key.result)
  const updated = await firstRow(db, sql`UPDATE builder_requests SET state='ready', step='complete',
    result_ids=${receipt},site_id=${siteId},changed_at=${new Date().toISOString()}
    WHERE actor_request=${actorKey(req,key)} AND operation=${claim.operation} AND state='pending' RETURNING id`)
  if (!updated) retry()
  claim.receipt = receipt
}

export async function appendEvent(req: PayloadRequest, e: Key & {
  action: string; siteId: Id; objectKind: string; objectId: Id
  fromRev: number | null; toRev: number | null; outcome: string; details?: string
}) {
  actorKey(req,e)
  const db = await database(req)
  const row = await firstRow<{id:number}>(db, sql`INSERT INTO builder_events
    (actor_id,site_id,action,object_kind,object_id,from_rev,to_rev,time,outcome,request_id,details)
    VALUES (${String(e.actorId)},${String(e.siteId)},${e.action},${e.objectKind},${String(e.objectId)},
       ${e.fromRev},${e.toRev},${new Date().toISOString()},${e.outcome},${e.requestId},${e.details ?? null}) RETURNING id`)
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
  const state = sessionFor(req, db)
  if (!state) retry()
  const key = objectKey(kind,id)
  if (state.expected.has(key) || !Number.isSafeInteger(revision) || revision < 1 ||
      (await getRevision(req,kind,id)) !== revision) stale()
  state.expected.set(key,revision)
}

export async function recordWrite(req: PayloadRequest, kind: Kind, id: Id, create: boolean, v1: boolean) {
  const db = await database(req)
  const state = sessionFor(req, db)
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

function taken(): never { throw new BuilderStoreError('PATH_TAKEN') }
const pagePath = (slug: string) => slug === 'home' ? '/' : '/' + slug

export async function legacyRouteInventory(req: PayloadRequest, site: Id) {
  if (!hasPlatform(await currentAccount(req),'site.lifecycle')) deny()
  return routeInventory(await database(req,true),site)
}

// Local to one checked single-page release. Once the page moves, the very
// same transaction must claim the exact old path or be rolled back.
export async function expectPageMove(req: PayloadRequest, site: string, page: string, from: string, to: string) {
  const state = sessionFor(req, await database(req))
  if (!state || state.move || !from.startsWith('/') || !to.startsWith('/') ||
      !readableAliasSlug(from.slice(1)) || !validOrdinarySlug(to.slice(1)) ||
      routeCollisionKey(from) === routeCollisionKey(to)) taken()
  state.move = { site, owner: objectKey('page',page), from, to, pending:false }
}

export async function isPendingPageAlias(req: PayloadRequest, site: Id, from: string, to: string) {
  const move = sessionFor(req, await database(req))?.move
  return !!move?.pending && move.site === String(site) && move.from === from && move.to === to
}

export async function assertPagePathAvailable(req: PayloadRequest, site: Id, page: Id | null,
  slug: string, publishing = false, business?: Parameters<typeof industryPagePath>[1]) {
  const routes = await siteRoutes(await database(req,true),site)
  const owner = page === null ? '' : objectKey('page',page)
  const path = pagePath(slug)
  const current = routes.filter(r => r.owner === owner && r.source !== 'claim')
  const existing = current.some(r => r.path === path)
  if (slug !== 'home' && !validOrdinarySlug(slug) && !(existing && readablePageSlug(slug,false)) &&
      !(business && industryPagePath(slug,business))) taken()
  if (current.some(r => (r.path === '/') !== (path === '/')) || !available(routes,owner,path)) taken()
  const previous = publishing && current.find(r => r.source === 'published' && r.path !== path)
  if (previous && hasIncomingAlias(routes,previous.path)) {
    const move = sessionFor(req, await database(req,true))?.move
    if (!move || move.owner !== owner || move.site !== String(site) || move.from !== previous.path ||
        move.to !== path || redirectDestination(routes,'',move.from,move.to) !== path) taken()
  }
}

async function reserveRoute(db: Awaited<ReturnType<typeof database>>, site: Id,
  kind: 'page' | 'redirect', owner: string, path: string) {
  const key = routeCollisionKey(path)
  if (!key) taken()
  const normalized = site + ':' + key
  const claimed = await firstRow(db, sql`INSERT INTO route_claims(site_id,path,kind,owner_key,normalized_key)
    VALUES(${String(site)},${path},${kind},${owner},${normalized})
    ON CONFLICT(normalized_key) DO UPDATE SET path=excluded.path
      WHERE site_id=excluded.site_id AND kind=excluded.kind AND owner_key=excluded.owner_key RETURNING id`)
  if (!claimed) taken()
  return normalized
}

// Hold the latest draft plus the currently published route. Insert before
// releasing anything. A legacy collision never triggers a bulk rewrite.
export async function claimPath(req: PayloadRequest, site: Id, page: Id, slug: string) {
  const db = await database(req)
  const owner = objectKey('page',page)
  const path = pagePath(slug)
  const routes = await siteRoutes(db,site)
  if (!available(routes,owner,path)) taken()
  const key = await reserveRoute(db,site,'page',owner,path)
  const live = routes.find(r => r.source === 'published' && r.owner === owner)
  const move = sessionFor(req, db)?.move
  if (move && move.owner === owner && move.site === String(site)) {
    if (move.to !== path || live?.path !== path || move.pending) stale()
    move.pending = true
  }
  const liveKey = live && live.path !== path && available(routes,owner,live.path)
    ? await reserveRoute(db,site,'page',owner,live.path) : key
  await db.run(sql`DELETE FROM route_claims WHERE site_id=${String(site)} AND owner_key=${owner}
    AND normalized_key NOT IN (${key},${liveKey})`)
}

export async function guardPageRemoval(req: PayloadRequest, site: Id, page: Id) {
  const routes = await siteRoutes(await database(req),site)
  const live = routes.find(r => r.source === 'published' && r.owner === objectKey('page',page))
  if (live && hasIncomingAlias(routes,live.path)) taken()
}

export async function recordDelete(req: PayloadRequest, kind: Kind, id: Id) {
  const db = await database(req)
  const key = objectKey(kind,id)
  await db.run(sql`DELETE FROM builder_revisions WHERE object_key=${key}`)
  await db.run(sql`DELETE FROM route_claims WHERE owner_key=${key}`)
  if (kind === 'page') await db.run(sql`DELETE FROM route_claims WHERE owner_key=${'issue/'+id}`)
  if (kind === 'site') await db.run(sql`DELETE FROM site_ownerships WHERE site_key=${String(id)}`)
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

/** Resolve the full local chain under the same transaction as the rule.
 * Removing or moving an intermediate link must not strand the other rules. */
export async function claimRedirect(req: PayloadRequest, site: Id, id: Id,
  rule?: {from:string; to:string}, previousFrom?: string) {
  const db = await database(req)
  const owner = 'redirect/' + id
  const routes = await siteRoutes(db,site)
  if (previousFrom && previousFrom !== rule?.from && hasIncomingAlias(routes,previousFrom,owner)) taken()
  let key: string | null = null
  if (rule) {
    const {from,to} = rule
    const moved = !previousFrom && await isPendingPageAlias(req,site,from,to)
    if (!from.startsWith('/') || !(validOrdinarySlug(from.slice(1)) ||
        ((moved || previousFrom === from) && readableAliasSlug(from.slice(1)))) || !available(routes,owner,from)) taken()
    const target = redirectDestination(routes,owner,from,to)
    if (!target || !await reachableRedirectTarget(req.payload,site,target,'zh',req)) taken()
    key = await reserveRoute(db,site,'redirect',owner,from)
    if (moved) delete sessionFor(req, db)!.move
  }
  await db.run(sql`DELETE FROM route_claims WHERE site_id=${String(site)} AND owner_key=${owner}
    AND normalized_key IS NOT ${key}`)
}
