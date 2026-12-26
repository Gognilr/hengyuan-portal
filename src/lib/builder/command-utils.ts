import { createHash } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import { can, hasPlatform, siteIds } from '../../access/policy'
import { canReadPage, studioSites } from '../site/context'
import { expectRevision, getRevision } from './store'

export type Obj = Record<string, unknown>
export type Kind = 'site' | 'page'
export type Language = 'zh' | 'en'
export type Issue = { path: string; message: string; code: string; severity: 'error' | 'warning' }
export type Reply = { status: number; body: object }
export const failStatus = {
  FORMAT: 400, LOGIN: 401, DENIED: 403, NOT_FOUND: 404,
  STALE: 409, SCOPE_VIOLATION: 422, CANDIDATE_EXPIRED: 409, PATH_TAKEN: 409, KEY_REUSED: 409,
  INVALID_PLAN: 422, PUBLISH_BLOCKED: 422, RETRY_LATER: 503,
} as const
export type Failure = keyof typeof failStatus

export class CommandError extends Error {
  constructor(readonly code: Failure, readonly issues: Issue[] = []) { super(code) }
}
export function fail(code: Failure, path = '', message?: string): never {
  throw new CommandError(code, message ? [{ path, code, message, severity: 'error' }] : [])
}
export function record(value: unknown): Obj {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail('FORMAT')
  return value as Obj
}
export function fields(value: unknown, names: readonly string[]): Obj {
  const result = record(value)
  if (Object.keys(result).some(k => !names.includes(k))) fail('FORMAT')
  return result
}
export function positive(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) fail('FORMAT')
  return value
}
export function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{0,15}$/.test(value) || !Number.isSafeInteger(Number(value))) fail('FORMAT')
  return value
}
export function language(value: unknown): Language {
  if (value !== 'zh' && value !== 'en') fail('FORMAT')
  return value
}
export function key(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{8,64}$/.test(value)) fail('FORMAT')
  return value
}
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']'
  if (v && typeof v === 'object') {
    const data = record(v)
    return '{' + Object.keys(data).sort().map(k => JSON.stringify(k) + ':' + canonical(data[k])).join(',') + '}'
  }
  if ((typeof v === 'number' && !Number.isFinite(v)) || v === undefined) fail('FORMAT')
  return JSON.stringify(v)
}
export function signature(operation: string, command: Obj) {
  const { requestId: _key, ...input } = command
  return createHash('sha256').update(canonical({ operation, input }), 'utf8').digest('hex')
}

export function scoped(req: PayloadRequest, locale: Language | 'all' = 'zh') {
  if (!req.user) fail('LOGIN')
  return { req, user: req.user, depth: 0, locale, fallbackLocale: false, overrideAccess: false } as const
}
export type StudioAction = 'configure' | 'edit' | 'publish' | 'restore' | 'withdraw' | 'preview'
export function requireGrant(req: PayloadRequest, siteId: string, kind: Kind,
  action: StudioAction = kind === 'page' ? 'edit' : 'configure', objectId?: string, locale?: Language) {
  if (!siteIds(req.user).includes(Number(siteId))) fail('NOT_FOUND')
  if (!can(req.user, action, siteId, kind === 'page' ? 'pages' : 'sites',
    kind === 'page' ? objectId : siteId, locale)) fail('DENIED')
}

export async function documentById(
  req: PayloadRequest, kind: Kind, objectId: string, locale: Language | 'all' = 'zh', draft = true,
) {
  const doc = await req.payload.findByID({
    ...scoped(req, locale), collection: kind === 'site' ? 'sites' : 'pages',
    id: Number(id(objectId)), draft, disableErrors: true,
  })
  if (!doc || String(doc.id) !== objectId) fail('NOT_FOUND')
  const data = record(doc)
  if (kind === 'page' && !canReadPage(req.user, id(String(data.site)), objectId,
      locale === 'all' ? undefined : locale)) fail('NOT_FOUND')
  if (kind === 'site' && !studioSites(req.user).includes(+objectId) &&
      !hasPlatform(req.user, 'directory')) fail('NOT_FOUND')
  if (kind === 'site' && data.designVersion !== 'v1') fail('DENIED')
  return data
}

// A pending switch to one language must not bypass the still-live English page.
export async function needsBilingualGuard(req: PayloadRequest, site: Obj) {
  if (record(site.enabledModules).bilingual === true) return true
  const live = await documentById(req, 'site', id(String(site.id)), 'zh', false)
  return record(live.enabledModules).bilingual === true
}

export async function save(
  req: PayloadRequest, kind: Kind, objectId: string, base: number, changes: Obj,
  locale: Language | 'all' = 'zh', publish = false,
) {
  const collection = kind === 'site' ? 'sites' : 'pages'
  if (locale === 'all') {
    if (publish) fail('FORMAT')
    if (kind === 'site') {
      if (Object.keys(changes).length !== 1) fail('FORMAT')
      if (!Array.isArray(changes.navigation)) {
        const footer = fields(changes.footer,['copyright'])
        const pair = fields(footer.copyright,['zh','en'])
        if (!Object.keys(pair).length || Object.values(pair).some(v => v !== null && typeof v !== 'string')) fail('FORMAT')
      }
    }
  }
  await expectRevision(req, kind, objectId, base)
  const previous = req.locale
  try {
    // The local API inherits the request locale when its single-language
    // option is omitted. Only server-assembled drafts can supply locale maps.
    const { locale: _default, ...options } = scoped(req)
    if (locale === 'all') req.locale = locale
    const updated = await req.payload.update({
      ...options, ...(locale !== 'all' && { locale }), collection, id: Number(id(objectId)), draft: !publish, overrideLock: false,
      data: { ...changes, _status: publish ? 'published' : 'draft' },
    })
    if (String(updated.id) !== objectId || updated._status !== (publish ? 'published' : 'draft')) fail('RETRY_LATER')
  } finally { if (locale === 'all') req.locale = previous }
  return getRevision(req, kind, objectId)
}
