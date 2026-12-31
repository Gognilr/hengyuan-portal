import { can, hasPlatform, scopes, siteHistoryAccess, siteIds } from '../../access/policy'
import { isPlatformSuperAdmin } from '../../access/site-management'
import { moduleEnabled, type Module } from '../../access/publicSite'
import { moduleKeys } from './module-catalog'
export { moduleKeys } from './module-catalog'

export function canWriteSite(user: unknown, siteId: string | number, kind: 'site' | 'page') {
  return kind === 'site' ? can(user, 'configure', siteId, 'sites', siteId) : can(user, 'edit', siteId, 'pages')
}

export function libraryPermissions(user: unknown, siteId: number) {
  const allowed = (kind: string) => scopes(user,'read',kind).some(scope => scope.site === siteId)
  const products = scopes(user,'read','products').filter(s => s.site === siteId)
  const paired = (kind:string) => scopes(user,'read',kind).some(scope => scope.site === siteId &&
    products.some(p => !p.locale && (!scope.objectId || !p.objectId || scope.objectId === p.objectId)))
  const bulletins = scopes(user,'read','posts').some(s => s.site === siteId && !s.locale && !s.newsOnly)
  return { prices:allowed('prices'), procurement:bulletins, disclosures:bulletins || allowed('ir-reports'),
    profiles:allowed('profiles'), units:allowed('units'), sharing:can(user,'read',siteId,'sharing'),
    application:allowed('pages'), delivery:paired('delivery'), technical:paired('technical'), supply:paired('supply'),
    journal:allowed('pages'), tour:allowed('pages'), footage:allowed('footage') || can(user,'upload',siteId,'media'),
    documents:allowed('documents') || can(user,'upload',siteId,'media'), qualifications:allowed('certificates') }
}

// News reads include the source and its translation. Object grants stay
// scoped in the news reader and a locale-only grant cannot open this view.
export function studioPostSites(user: unknown) {
  return new Set(scopes(user, 'read', 'posts').filter(scope => !scope.locale).map(scope => scope.site))
}

export function monitorPermissions(user:unknown,siteId:string|number) {
  const quality = can(user,'synthetic',siteId,'sites') || can(user,'manualCheck',siteId,'sites')
  const runAudit = can(user,'runAudit',siteId,'sites')
  const incident = can(user,'incident',siteId,'sites') || (can(user,'notificationIncident',siteId,'sites') &&
    ['inquiry','career','supplier','form'].some(channel => can(user,'statistics',siteId,channel)))
  return {quality,runAudit,incident}
}

export function transferPermissions(user:unknown,siteId:string|number) {
  return {exchange:can(user,'exchange',siteId,'sites'),offboard:can(user,'offboard',siteId,'sites')}
}

/** Library duties do not confer page access. */
export function studioSites(user: unknown) {
  const pages = new Set(scopes(user, 'read', 'pages').map(scope => scope.site))
  const posts = studioPostSites(user)
  return siteIds(user).filter(siteId =>
    pages.has(siteId) || posts.has(siteId) || can(user, 'upload', siteId, 'media') || Object.values(libraryPermissions(user,siteId)).some(Boolean) ||
    can(user, 'edit', siteId, 'links') || can(user, 'edit', siteId, 'accounts') ||
    canWriteSite(user, siteId, 'site') || can(user, 'publish', siteId, 'sites', siteId) ||
    siteHistoryAccess(user,siteId).history || can(user,'releaseAudit',siteId,'sites') ||
    Object.values(monitorPermissions(user,siteId)).some(Boolean) ||
    Object.values(transferPermissions(user,siteId)).some(Boolean))
}

export function studioPlatform(user: unknown) {
  return {
    superAdmin: isPlatformSuperAdmin(user), accounts: hasPlatform(user, 'accounts') || hasPlatform(user, 'security'),
    create: hasPlatform(user, 'site.create'), lifecycle: hasPlatform(user, 'site.lifecycle'),
    directory: hasPlatform(user, 'directory'),
    editions: hasPlatform(user, 'editions'), fleet: hasPlatform(user, 'fleet'),
    recovery: hasPlatform(user, 'recovery'), environment: hasPlatform(user, 'environment'),
    assistant: !!user && typeof user === 'object' && 'role' in user &&
      user.role === 'super_admin' && hasPlatform(user, 'assistant'),
  }
}

export function canReadPage(user: unknown, site: string | number, page: string | number, locale?: string) {
  return can(user, 'read', site, 'pages', page, locale)
}

export function expandModules(site: Parameters<typeof moduleEnabled>[0]) {
  return Object.fromEntries(moduleKeys.map(key => [key, moduleEnabled(site, key)])) as Record<Module, boolean>
}
