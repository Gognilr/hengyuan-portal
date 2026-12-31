import { grantTemplates, type Action, type Duty, type Grant, type GrantInput, type Resource } from './account-contract'

export type { Action, Duty, Grant, GrantInput, Resource } from './account-contract'
export type Policy = { version: number; frozen: boolean; grants: Grant[]; revokedAt?: number }
export type TenantUser = {
  id: number | string
  role?: 'super_admin' | 'site_admin' | 'site_editor' | 'hr' | 'business' | 'compliance' | 'procurement'
  sites?: (number | string | { id: number | string })[] | null
  accessPolicy?: unknown
}
type Id = number | string
type Scope = { site: number; objectId?: number; locale?: 'zh' | 'en'; newsOnly?:true }

export function positiveId(id: unknown): id is number {
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0
}
function idOf(value: unknown) {
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) value = Number(value)
  return positiveId(value) ? value : undefined
}
export function validGrant(value: unknown): value is GrantInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const g = value as GrantInput
  if (typeof g.duty !== 'string' || !Object.hasOwn(grantTemplates, g.duty)) return false
  const template = grantTemplates[g.duty]
  if (!Array.isArray(g.actions) || !g.actions.length || new Set(g.actions).size !== g.actions.length ||
      !g.actions.every(a => template.actions.includes(a))) return false
  if (g.expiresAt !== undefined && (typeof g.expiresAt !== 'string' || !/(Z|[+-]\d\d:\d\d)$/.test(g.expiresAt) ||
      !Number.isFinite(Date.parse(g.expiresAt)) ||
      g.duty === 'accounts' || g.duty === 'security' || g.duty === 'creator')) return false
  if (template.platform) return g.site === undefined && g.resource === undefined && g.objectId === undefined && g.locale === undefined
  if (!positiveId(g.site) || (g.resource !== undefined && !template.resources.includes(g.resource))) return false
  if (g.objectId !== undefined && (!positiveId(g.objectId) || !g.resource ||
      ['sites','links','accounts','sharing','intake','contacts'].includes(g.resource))) return false
  if (g.duty === 'forms' && (g.resource !== 'form' || !g.objectId)) return false
  if (g.actions.includes('statistics') && g.objectId !== undefined) return false
  if (g.objectId && g.actions.some(a => a === 'manageChannel' || a === 'exportLedger')) return false
  if (g.locale !== undefined && (!['zh', 'en'].includes(g.locale) ||
      !['pages', 'posts', 'products'].includes(g.resource ?? '') ||
      g.actions.some(action => action !== 'read' && action !== 'preview'))) return false
  if (g.resource === 'redirects' && g.actions.some(a =>
    a === 'people' || a === 'handover' || a === 'releaseRules' || a === 'releaseAudit')) return false
  return true
}

export function fullGrant(id: string, duty: Duty, site?: number, resource?: Resource): Grant {
  return { id, duty, actions: [...grantTemplates[duty].actions], ...(site && { site }), ...(resource && { resource }) }
}

// Compatibility is computed only when no policy exists. An explicit empty
// list is a revocation. A corrupt record must never restore the old role.
function legacyGrants(user: TenantUser): Grant[] {
  const result: Grant[] = []
  function add(duty: Duty, site?: number, resource?: Resource) {
    const grant = fullGrant(['legacy', duty, site, resource].join('-'), duty, site, resource)
    result.push(grant)
    return grant
  }
  if (user.role === 'super_admin') {
    for (const duty of ['creator', 'lifecycle', 'directory', 'accounts', 'security', 'assistant'] as const) add(duty)
    return result
  }
  const sites = new Set((Array.isArray(user.sites) ? user.sites : []).map(s => idOf(typeof s === 'object' ? s?.id : s)))
  for (const site of sites) {
    if (!site) continue
    switch (user.role) {
      case 'site_admin':
        add('site_admin', site).actions = ['read', 'configure']
        add('site_editor', site)
        add('designer', site)
        add('publisher', site)
        add('uploader', site)
        break
      case 'site_editor':
        for (const resource of ['pages', 'posts', 'products'] as const) add('site_editor', site, resource)
        break
      case 'business': case 'hr':
        // A historical role never carried the separate right to transfer a case.
        add(user.role, site).actions = ['receive', 'process', 'claim', 'attachment']
        break
      case 'procurement':
        add('procurement', site).actions = ['receive', 'process', 'attachment']
        break
      case 'compliance':
        // Historical roles cannot approve a channel, review sealed cases or export.
        add(user.role, site).actions = ['receive', 'process', 'claim', 'attachment']
        break
    }
  }
  return result
}
export function isPolicy(value: unknown): value is Policy {
  const p = value as Policy
  return !!p && positiveId(p.version) && typeof p.frozen === 'boolean' &&
    (p.revokedAt === undefined || positiveId(p.revokedAt)) && Array.isArray(p.grants) &&
    p.grants.every(g => validGrant(g) && typeof g.id === 'string' && g.id.length > 0) &&
    new Set(p.grants.map(g => g.id)).size === p.grants.length
}
export function accountPolicy(user: unknown): Policy {
  const u = user as TenantUser | null
  if (u && idOf(u.id)) {
    if (u.accessPolicy == null) return { version: 0, frozen: false, grants: legacyGrants(u) }
    if (isPolicy(u.accessPolicy)) return u.accessPolicy
  }
  return { version: -1, frozen: true, grants: [] }
}
export const policyVersion = (user: unknown) => accountPolicy(user).version
export const active = (grant: GrantInput, now = Date.now()) => !grant.expiresAt || Date.parse(grant.expiresAt) > now
// Eligibility to hold the duty is separate from having an active grant.
// Keep historical assignments intact for review and revocation.
export function creatorEligible(user: unknown) {
  return !!user && typeof user === 'object' && 'role' in user && user.role === 'super_admin'
}

// Only a server-loaded account can carry the resolved inventory. Payload
// hooks and builder commands may run in separate Next entry points.
const actorKey = Symbol.for('hengyuan-portal.site-authority.v1')
const registry = globalThis as typeof globalThis & { [actorKey]?: WeakMap<object, Grant[]> }
const siteAuthority = registry[actorKey] ??= new WeakMap<object, Grant[]>()
export function bindSiteAuthority(actor: object, grants: Grant[]) {
  siteAuthority.set(actor, grants)
}
function assignedGrants(user: unknown) {
  const { grants, frozen } = accountPolicy(user)
  const now = Date.now()
  if (frozen) return []
  return grants.filter(g => active(g, now) && (g.duty !== 'creator' || creatorEligible(user)))
}
function administrator(user: unknown, grants: Grant[]) {
  return creatorEligible(user) && grants.some(g => g.duty === 'lifecycle' && g.actions.includes('site.lifecycle')) &&
    grants.some(g => g.duty === 'accounts' && g.actions.includes('accounts'))
}
export function isPlatformSuperAdmin(user: unknown) {
  return administrator(user, assignedGrants(user))
}
export function effectiveGrants(user: unknown) {
  const result = assignedGrants(user)
  const inventory = user && typeof user === 'object' ? siteAuthority.get(user) : undefined
  // Even an already loaded account loses its derived rights on expiry.
  if (inventory && administrator(user, result)) return result.concat(inventory)
  return result
}
export function siteIds(user: unknown): number[] {
  return [...new Set(effectiveGrants(user).flatMap(g => g.site ? [g.site] : []))]
}
export function hasPlatform(user: unknown, action: Action) {
  return effectiveGrants(user).some(g => grantTemplates[g.duty].platform && g.actions.includes(action))
}
export function hasAction(user: unknown, action: Action, site?: Id, resource?: string) {
  return effectiveGrants(user).some(g => g.actions.includes(action) &&
    (site === undefined || (g.site && g.site === idOf(site))) &&
    (resource === undefined || matchesResource(g, resource)))
}
function matchesResource(g: Grant, resource: string) {
  return g.resource ? g.resource === resource : grantTemplates[g.duty].resources.includes(resource as Resource)
}
export function scopes(user: unknown, action: Action, resource: string): Scope[] {
  const result: Scope[] = []
  for (const g of effectiveGrants(user)) {
    if (!g.site) continue
    // Site metadata is needed to locate the allowed document. This confers
    // neither content access for a queue worker nor rights to another queue.
    if (action === 'read' && resource === 'sites') {
      result.push({ site: g.site })
    } else if (action === 'read' && resource === 'media' &&
        (g.duty === 'site_editor' || g.duty === 'publisher' || g.duty === 'site_admin' || g.duty === 'channel_editor') &&
        g.actions.some(a => ['edit', 'publish', 'configure', 'preview', 'restore'].includes(a))) {
      result.push({ site: g.site })
    } else if (matchesResource(g, resource) && (g.actions.includes(action) ||
        (action === 'read' && g.actions.some(a => ['edit', 'translate', 'preview', 'publish', 'withdraw', 'restore', 'upload', 'configure'].includes(a))))) {
      result.push({ site: g.site, objectId: g.objectId, locale: g.locale,
        ...(g.duty === 'news_translator' && {newsOnly:true as const}) })
    }
  }
  return result
}
export function can(user: unknown, action: Action, site?: Id, resource?: string, objectId?: Id, locale?: string) {
  if (site === undefined) return resource === undefined && objectId === undefined && !locale && hasPlatform(user, action)
  const id = idOf(site)
  if (!id || (objectId !== undefined && !idOf(objectId))) return false
  if (resource === undefined) return effectiveGrants(user).some(g => g.site === id && g.actions.includes(action) &&
    !g.resource && !g.objectId && !g.locale)
  return scopes(user, action, resource).some(s => s.site === id &&
    (!s.objectId || s.objectId === idOf(objectId)) && (!s.locale || s.locale === locale))
}
// A version contains every locale. Neither an ordinary read nor a language-
// limited preview implies access to it. A page restore also needs the whole
// site's page restore scope, even if a person can read a single old version.
export function pageHistoryAccess(user: unknown, site: Id, page: Id) {
  const target = can(user,'restore',site,'pages',page)
  return { history:target || can(user,'history',site,'pages',page),restore:target && can(user,'restore',site,'pages') }
}
export function siteHistoryAccess(user: unknown, site: Id) {
  const granted = can(user,'history',site,'sites',site)
  const restoreAppearance = can(user,'restore',site,'sites',site)
  const historyAppearance = granted || restoreAppearance
  const historyNavigation = granted || restoreAppearance && can(user,'configure',site,'sites',site)
  const history = historyAppearance || hasAction(user,'history',site,'pages') || hasAction(user,'restore',site,'pages')
  return {history,historyAppearance,historyNavigation,restoreAppearance}
}
export function intakeRights(user: unknown, site: Id) {
  const routes = can(user,'configure',site,'sites',site) || can(user,'configure',site,'intake')
  return { routes, contacts:routes || can(user,'edit',site,'contacts') }
}
export function covers(successor: Grant, source: Grant) {
  return active(successor) && active(source) && successor.site === source.site && successor.duty === source.duty &&
    (!successor.resource || successor.resource === source.resource ||
      (!source.resource && grantTemplates[source.duty].resources.length === 1)) &&
    (!successor.objectId || successor.objectId === source.objectId) &&
    (!successor.locale || successor.locale === source.locale) &&
    (!successor.expiresAt || (!!source.expiresAt && Date.parse(successor.expiresAt) >= Date.parse(source.expiresAt))) &&
    source.actions.every(a => successor.actions.includes(a))
}
