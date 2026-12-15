import { createHmac, timingSafeEqual } from 'node:crypto'
import { getUserSiteIds } from '../../access/tenantAccess'

/**
 * An anti-confusion binding, not a login credential or a grant. A stale tab must
 * not become a different user's editor when the browser's cookies are replaced.
 * Never send the Payload session id itself, or include this tag in persistent input.
 */
export function builderSessionScope(secret: string, user: {
  id: string | number; role: string; sites?: unknown
}, sid: string) {
  if (!secret || !sid || !user.id || !user.role) throw Error('Missing builder session')
  return createHmac('sha256', secret).update('portal:builder:session:v1\0')
    .update(JSON.stringify([String(user.id), sid, user.role, getUserSiteIds(user).map(String).sort()]))
    .digest('base64url')
}

export function sessionMatches(expected: string, supplied: string | null, bootstrap: boolean) {
  if (bootstrap && supplied === null) return true
  if (typeof supplied !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(supplied)) return false
  const a = Buffer.from(expected)
  const b = Buffer.from(supplied)
  return a.length === b.length && timingSafeEqual(a, b)
}
