import { canPublish, type Locale, type PageTarget, type PublishScope, type Role, type SiteContext } from './contracts'
import { isObject, isRevision, numericId, targetKey } from './transport'

const prefix = 'builder:publication:v1:'
const lifetime = 30 * 60_000
type Revision = PageTarget & { revision: number }
export type PublicationAttempt = {
  siteId: string
  requestId: string
  scope: PublishScope
  locales: Locale[]
  imageCheck?: string
  renderCheck?: string
  navigationCheck?: string
  routeCheck?: string
  confirmation?: string
  changeId?: string
  affected?: Locale[]
  objects: Revision[]
  expires: number
}
type Stored = { entry: PublicationAttempt; proof: string }
export type PublicationJournal = {
  /** Retain memory-only attempts across in-app navigation, never a different login. */
  reconnect: (actorId: string, role: Role, binding: string, sites: SiteContext[]) => boolean
  volatile: (entry: PublicationAttempt) => boolean
  list: () => PublicationAttempt[]
  forSite: (siteId: string) => PublicationAttempt | undefined
  save: (entry: PublicationAttempt, signal: AbortSignal, site: SiteContext) => Promise<'recorded' | 'memory' | 'blocked'>
  forget: (entry: PublicationAttempt) => void
  close: (clear?: boolean) => void
}

export function pendingRelease(
  site: SiteContext, scope: PublishScope, targets: Revision[], requestId: string, imageCheck?: string, renderCheck?:string,
  navigationCheck?:string, routeCheck?:string, confirmation?:string, changeId?:string, affected?:Locale[],
): PublicationAttempt {
  return {
    siteId: site.id, requestId, scope, locales: [...site.locales], ...(imageCheck && {imageCheck}), ...(renderCheck && {renderCheck}),
    ...(navigationCheck && {navigationCheck}), ...(routeCheck && {routeCheck}),
    ...(confirmation && {confirmation}), ...(changeId && {changeId}), ...(affected && {affected}),
    objects: targets.map(({ kind, id, revision }) => ({ kind, id, revision })),
    expires: Date.now() + lifetime,
  }
}

export function sameRelease(entry: PublicationAttempt, site: SiteContext, scope: PublishScope, targets: Revision[]) {
  return entry.siteId === site.id && entry.scope === scope &&
    entry.locales.length === site.locales.length && entry.locales.every((v, i) => v === site.locales[i]) &&
    entry.objects.length === targets.length && entry.objects.every((v, i) =>
      targetKey(v) === targetKey(targets[i]) && v.revision === targets[i].revision)
}

function permitted(value: unknown, site: SiteContext, now: number): value is PublicationAttempt {
  if (!isObject(value) || value.siteId !== site.id || !numericId(value.siteId) ||
      !isRevision(value.expires) || value.expires <= now || value.expires > now + lifetime ||
      typeof value.requestId !== 'string' || !/^[a-f0-9]{32}$/.test(value.requestId) ||
      value.imageCheck !== undefined && (typeof value.imageCheck !== 'string' || !/^photo\/[a-f0-9]{64}$/.test(value.imageCheck)) ||
      value.renderCheck !== undefined && (typeof value.renderCheck !== 'string' || !/^render\/[a-f0-9]{64}$/.test(value.renderCheck)) ||
      !Array.isArray(value.locales) || value.locales[0] !== 'zh' ||
      !(value.locales.length === 1 || value.locales.length === 2 && value.locales[1] === 'en') ||
      !Array.isArray(value.objects) || !value.objects.length || value.objects.length > 25) return false
  const { scope, objects } = value
  if (scope !== 'first' && scope !== 'page' && scope !== 'appearance' && scope !== 'navigation' && scope !== 'footer') return false
  if (value.confirmation !== undefined && (typeof value.confirmation !== 'string' ||
      !/^confirmation\/[a-f0-9]{64}$/.test(value.confirmation))) return false
  if (value.changeId !== undefined && (typeof value.changeId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(value.changeId))) return false
  const locales = value.locales
  if (value.affected !== undefined && (!Array.isArray(value.affected) || !value.affected.length ||
      value.affected.length !== new Set(value.affected).size || !value.affected.every(lang => locales.includes(lang)))) return false
  if (scope === 'navigation' ? typeof value.navigationCheck !== 'string' ||
      !/^navigation\/[a-f0-9]{64}$/.test(value.navigationCheck) || value.imageCheck || value.renderCheck :
      value.navigationCheck !== undefined) return false
  if (value.routeCheck !== undefined && (scope !== 'page' || typeof value.routeCheck !== 'string' ||
      !/^route\/[a-f0-9]{64}$/.test(value.routeCheck))) return false
  if (!canPublish(site, scope, objects[0]?.id)) return false
  if (scope === 'first' ? objects.length < 2 : objects.length !== 1) return false
  const keys = new Set<string>()
  for (const [index, entry] of objects.entries()) {
    const kind = scope === 'page' || index > 0 ? 'page' : 'site'
    if (!isObject(entry) || entry.kind !== kind || !numericId(entry.id) || !isRevision(entry.revision) ||
        (kind === 'site' && entry.id !== site.id) || keys.has(kind + '/' + entry.id)) return false
    keys.add(kind + '/' + entry.id)
  }
  return true
}

function recordKeys() {
  const keys: string[] = []
  for (let i = 0; i < sessionStorage.length; i++) {
    const key = sessionStorage.key(i)
    if (key?.startsWith(prefix)) keys.push(key)
  }
  return keys
}

export function clearPublicationJournal() {
  try { for (const key of recordKeys()) sessionStorage.removeItem(key) }
  catch { /* Private browsing may not expose storage at all. */ }
}

export function publicationSiteIds(prior?: PublicationJournal) {
  const sites = new Set(prior?.list().map(entry => entry.siteId))
  try {
    for (const key of recordKeys()) {
      const site = key.slice(prefix.length)
      if (numericId(site)) sites.add(site)
    }
  } catch { /* Memory-only attempts can still be reconciled. */ }
  return [...sites]
}

/** Single-tab, one uncertain publication per site. Only the replay id, object
 * ids, base revisions, locale/scope and bounded expiry are stored. No actor
 * details, draft data, slug, URLs, server binding or credentials are persisted.
 * A different login or role cannot recover another session's attempt.
 * Proofs prevent local mix-ups; they never confer authority on the API. */
export async function openPublicationJournal(
  actorId: string, role: Role, binding: string, sites: SiteContext[], signal: AbortSignal,
): Promise<PublicationJournal> {
  const allowed = new Map(sites.map(site => [site.id, site]))
  const entries = new Map<string, PublicationAttempt>()
  const volatile = new Set<string>()
  let closed = false
  let secret: CryptoKey | undefined
  let cleanup: ReturnType<typeof setTimeout> | undefined
  const bytes = new TextEncoder()
  async function sign(entry: PublicationAttempt) {
    if (!secret) throw new Error('Ephemeral receipts only')
    const data = JSON.stringify(['publication:v1', actorId, role, entry])
    const value = await crypto.subtle.sign('HMAC', secret, bytes.encode(data))
    return Array.from(new Uint8Array(value), n => n.toString(16).padStart(2, '0')).join('')
  }
  try {
    secret = await crypto.subtle.importKey('raw', bytes.encode('builder:receipt:v1:' + binding),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    for (const key of recordKeys()) {
      if (signal.aborted) break
      const siteId = key.slice(prefix.length)
      const site = allowed.get(siteId)
      const raw = sessionStorage.getItem(key)
      try {
        if (site && raw && raw.length <= 8192) {
          const data: unknown = JSON.parse(raw)
          if (isObject(data) && permitted(data.entry, site, Date.now()) &&
              typeof data.proof === 'string' && data.proof === await sign(data.entry)) {
            if (signal.aborted) break
            entries.set(siteId, data.entry)
            continue
          }
        }
      } catch { /* Discard corrupt records, not the authenticated workspace. */ }
      if (!signal.aborted && sessionStorage.getItem(key) === raw) sessionStorage.removeItem(key)
    }
  } catch {
    secret = undefined
    if (!signal.aborted) clearPublicationJournal()
    for (const entry of entries.values()) volatile.add(entry.requestId)
  }
  function forget(entry: PublicationAttempt) {
    if (closed || entries.get(entry.siteId)?.requestId !== entry.requestId) return
    entries.delete(entry.siteId)
    volatile.delete(entry.requestId)
    try {
      const key = prefix + entry.siteId
      const raw = sessionStorage.getItem(key)
      if (raw && (JSON.parse(raw) as Stored)?.entry?.requestId === entry.requestId) sessionStorage.removeItem(key)
    } catch { /* No server record is ever deleted by this action. */ }
  }
  function sweep() {
    if (closed) return
    clearTimeout(cleanup)
    const now = Date.now()
    let next = Infinity
    for (const entry of entries.values()) {
      if (entry.expires <= now) forget(entry)
      else next = Math.min(next, entry.expires)
    }
    if (Number.isFinite(next)) cleanup = setTimeout(sweep, Math.max(1, next - now))
  }
  if (!signal.aborted) sweep()
  else closed = true
  return {
    reconnect(id, currentRole, currentBinding, currentSites) {
      if (closed || actorId !== id || role !== currentRole || binding !== currentBinding) return false
      const grants = new Map(currentSites.map(site => [site.id, site]))
      for (const entry of entries.values()) {
        const site = grants.get(entry.siteId)
        if (!site || !permitted(entry, site, Date.now())) forget(entry)
      }
      sweep()
      return true
    },
    forget,
    volatile: entry => volatile.has(entry.requestId),
    list() { return [...entries.values()].filter(entry => entry.expires > Date.now()) },
    forSite(id) {
      const entry = entries.get(id)
      return entry && entry.expires > Date.now() ? entry : undefined
    },
    async save(entry, active, site) {
      sweep()
      const prior = entries.get(entry.siteId)
      if (closed || active.aborted || !permitted(entry, site, Date.now()) ||
          prior && JSON.stringify(entry) !== JSON.stringify(prior)) return 'blocked'
      let proof: string | undefined
      try { if (secret) proof = await sign(entry) } catch { /* Memory only. */ }
      if (closed || active.aborted || entry.expires <= Date.now() || entries.get(entry.siteId) !== prior) return 'blocked'
      entries.set(entry.siteId, entry)
      sweep()
      if (proof) {
        try {
          const key = prefix + entry.siteId
          const stored = JSON.stringify({ entry, proof })
          sessionStorage.setItem(key, stored)
          if (sessionStorage.getItem(key) === stored) {
            volatile.delete(entry.requestId)
            return 'recorded'
          }
        } catch { /* Warn before leaving the only copy of a pending receipt. */ }
      }
      volatile.add(entry.requestId)
      return 'memory'
    },
    close(clear = false) {
      closed = true; clearTimeout(cleanup); secret = undefined; binding = ''; entries.clear(); volatile.clear()
      if (clear) clearPublicationJournal()
    },
  }
}
