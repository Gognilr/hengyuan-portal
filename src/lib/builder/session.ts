import { createHmac, timingSafeEqual } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import { accountPolicy, active, siteIds } from '../../access/policy'
import { scheduledExecution } from '../../access/scheduled'
import { fail } from './command-utils'

// A separate, one-way namespace for rendering proofs. It cannot authenticate
// a browser request. Persist neither the session id nor the studio session tag.
export function projectionScope(req:PayloadRequest) {
  const job = scheduledExecution(req)
  if (job) return job.projection
  const actor = req.user
  if (!actor || !('_sid' in actor) || typeof actor._sid !== 'string' || !actor._sid) fail('LOGIN')
  return createHmac('sha256',req.payload.secret).update('qy/projection/v1\0')
    .update(builderSessionScope(req.payload.secret,actor,actor._sid)).digest('hex')
}

/**
 * An anti-confusion binding, not a login credential or a grant. A stale tab must
 * not become a different user's editor when the browser's cookies are replaced.
 * Never send the Payload session id itself, or include this tag in persistent input.
 */
export function builderSessionScope(secret: string, user: {
  id: string | number; role: string; sites?: unknown
}, sid: string) {
  if (!secret || !sid || !user.id || !user.role) throw Error('Missing builder session')
  const policy = accountPolicy(user)
  const grants = policy.grants.filter(grant => active(grant)).map(grant => grant.id).sort()
  return createHmac('sha256', secret).update('portal:builder:session:v2\0')
    .update(JSON.stringify([String(user.id), sid, user.role, policy.version, siteIds(user).sort((a,b) => a-b), grants]))
    .digest('base64url')
}

export function sessionMatches(expected: string, supplied: string | null, bootstrap: boolean) {
  if (bootstrap && supplied === null) return true
  if (typeof supplied !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(supplied)) return false
  const a = Buffer.from(expected)
  const b = Buffer.from(supplied)
  return a.length === b.length && timingSafeEqual(a, b)
}
