import { createHmac, timingSafeEqual } from 'node:crypto'
import { getUserSiteIds, isSuperAdmin } from './tenantAccess'

export type PreviewTarget = { site: string; page: string; lang: string }
function signature(key: string, text: string) {
  return createHmac('sha256', key)
    .update('portal:preview:v1\0' + text)
    .digest('base64url')
}
export function issuePreview(key: string, user: any, target: PreviewTarget, now = Date.now()) {
  if (!user?.id || !['super_admin', 'site_admin', 'site_editor'].includes(user.role)) return ''
  const text = Buffer.from(
    JSON.stringify({ ...target, u: String(user.id), expires: now + 5 * 60_000 }),
  ).toString('base64url')
  return text + '.' + signature(key, text)
}
export function permitsPreview(
  key: string,
  user: any,
  token: string,
  target: PreviewTarget,
  siteId: string | number,
  now = Date.now(),
) {
  if (
    !user?.id ||
    token.length > 2048 ||
    !['super_admin', 'site_admin', 'site_editor'].includes(user.role) ||
    (!isSuperAdmin(user) && !getUserSiteIds(user).some((id) => String(id) === String(siteId)))
  )
    return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const expected = Buffer.from(signature(key, parts[0])),
    got = Buffer.from(parts[1])
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return false
  try {
    const v = JSON.parse(Buffer.from(parts[0], 'base64url').toString())
    return (
      v.u === String(user.id) &&
      v.site === target.site &&
      v.page === target.page &&
      v.lang === target.lang &&
      v.expires > now &&
      v.expires <= now + 5 * 60_000
    )
  } catch {
    return false
  }
}
