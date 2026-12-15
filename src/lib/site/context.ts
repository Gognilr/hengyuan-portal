import { getUserSiteIds, isSuperAdmin, type TenantUser } from '../../access/tenantAccess'
import { moduleEnabled, type Module } from '../../access/publicSite'

export function canWriteSite(user: unknown, siteId: string | number, kind: 'site' | 'page') {
  if (!/^[1-9]\d*$/.test(String(siteId)) || !Number.isSafeInteger(Number(siteId))) return false
  if (isSuperAdmin(user)) return true
  const role = (user as TenantUser | null)?.role
  return (role === 'site_admin' || (kind === 'page' && role === 'site_editor')) &&
    getUserSiteIds(user).some(id => String(id) === String(siteId))
}

export const moduleKeys = [
  'products','prices','news','procurement','careers','inquiries','bilingual','search',
  'downloads','certificates','footprint','suppliers','selfService','customForms','investorRelations',
] as const satisfies readonly Module[]

export function expandModules(site: Parameters<typeof moduleEnabled>[0]) {
  return Object.fromEntries(moduleKeys.map(key => [key, moduleEnabled(site, key)])) as Record<Module, boolean>
}
