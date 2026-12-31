import { can, isPlatformSuperAdmin, hasPlatform, positiveId } from './policy'
export { isPlatformSuperAdmin } from './policy'

export function siteManagement(user: unknown, siteId: number | string) {
  const id = typeof siteId === 'string' && /^[1-9]\d*$/.test(siteId) ? Number(siteId) : siteId
  const valid = positiveId(id)
  const superAdmin = valid && isPlatformSuperAdmin(user)
  const allowed = (action: 'configure' | 'domain' | 'certificate' | 'deploy' | 'switchTraffic') =>
    superAdmin || valid && can(user, action, id, 'sites', id)
  const configure = allowed('configure')
  const domain = allowed('domain')
  const certificate = allowed('certificate')
  const deploy = allowed('deploy')
  const switchTraffic = allowed('switchTraffic')
  const read = valid && (hasPlatform(user, 'site.lifecycle') || configure || domain || certificate || deploy || switchTraffic)
  return { superAdmin, read, configure, domain, certificate, deploy, switchTraffic }
}

export type SiteManagementAccess = ReturnType<typeof siteManagement>
