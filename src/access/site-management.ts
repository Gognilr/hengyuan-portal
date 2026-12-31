import { can, creatorEligible, hasPlatform, positiveId } from './policy'

// The role is read from the current account, never from a request parameter.
// Explicit revocation of platform administration must override legacy roles.
export function isPlatformSuperAdmin(user: unknown) {
  return creatorEligible(user) && hasPlatform(user, 'site.lifecycle') && hasPlatform(user, 'accounts')
}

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
