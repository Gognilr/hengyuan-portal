import { can, hasPlatform, scopes, siteIds } from '../../access/policy'
import { moduleEnabled, type Module } from '../../access/publicSite'

export function canWriteSite(user: unknown, siteId: string | number, kind: 'site' | 'page') {
  return kind === 'site' ? can(user, 'configure', siteId, 'sites', siteId) : can(user, 'edit', siteId, 'pages')
}

/** Directory membership, private inboxes and media uploads do not grant draft access. */
export function studioSites(user: unknown) {
  const pages = new Set(scopes(user, 'read', 'pages').map(scope => scope.site))
  return siteIds(user).filter(siteId =>
    pages.has(siteId) ||
    canWriteSite(user, siteId, 'site') || can(user, 'publish', siteId, 'sites', siteId) ||
    can(user, 'restore', siteId, 'sites', siteId))
}

export function studioPlatform(user: unknown) {
  return {
    create: hasPlatform(user, 'site.create'), lifecycle: hasPlatform(user, 'site.lifecycle'),
    directory: hasPlatform(user, 'directory'),
    assistant: hasPlatform(user, 'assistant'),
  }
}

export function canReadPage(user: unknown, site: string | number, page: string | number, locale?: string) {
  return can(user, 'read', site, 'pages', page, locale)
}

export const moduleKeys = [
  'products','prices','news','procurement','careers','inquiries','bilingual','search',
  'downloads','certificates','footprint','suppliers','selfService','customForms','investorRelations',
] as const satisfies readonly Module[]

export function expandModules(site: Parameters<typeof moduleEnabled>[0]) {
  return Object.fromEntries(moduleKeys.map(key => [key, moduleEnabled(site, key)])) as Record<Module, boolean>
}
