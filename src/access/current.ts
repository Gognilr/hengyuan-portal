import type { PayloadRequest } from 'payload'
import type { User, AccountPolicy } from '../payload-types'
import { isPolicy, positiveId, type Policy } from './policy'
import { scheduledExecution } from './scheduled'

export type Actor = User & { _sid?: string; accessPolicy?: Policy }
export const accountFields = {
  id: true, role: true, sites: true, displayName: true, email: true, sessions: true,
} as const

export function parsePolicy(row: Pick<AccountPolicy, 'policy'>): Policy {
  const policy = JSON.parse(row.policy)
  if (!isPolicy(policy)) throw Error('INVALID_ACCOUNT_POLICY')
  return policy
}
export async function readPolicy(req: PayloadRequest, id: number) {
  const row = await req.payload.db.findOne<AccountPolicy>({
    req, collection: 'account-policies', where: { userKey: { equals: String(id) } },
  })
  return row ? parsePolicy(row) : undefined
}
export function validSession(session: NonNullable<User['sessions']>[number], policy?: Policy) {
  return Date.parse(session.expiresAt) > Date.now() &&
    (!policy?.revokedAt || Date.parse(session.createdAt ?? '') > policy.revokedAt)
}

// Use the caller's physical transaction. A Local API find with users.read here
// would recurse, and a request-scoped DataLoader could reuse a revoked record.
export async function currentAccount(req: PayloadRequest): Promise<Actor | null> {
  const user = req.user
  if (!user || (user.collection && user.collection !== 'users') || !positiveId(user.id)) return null
  const sid = '_sid' in user ? user._sid : undefined
  if (!sid && req.payloadAPI !== 'local') return null
  const row = await req.payload.db.findOne<User>({
    req, collection: 'users', select: accountFields, where: { id: { equals: user.id } },
  })
  if (!row || row.id !== user.id) return null
  const accessPolicy = await readPolicy(req, row.id)
  // A queued command has no browser credentials. It must have been approved
  // under the exact policy generation still in force after any revocation.
  const job = scheduledExecution(req)
  if (accessPolicy?.frozen || (accessPolicy?.revokedAt && !sid && job?.version !== accessPolicy.version) ||
      (sid != null && (typeof sid !== 'string' ||
      !row.sessions?.some(s => s.id === sid && validSession(s, accessPolicy))))) return null
  return { ...row, accessPolicy, collection: 'users', ...(typeof sid === 'string' ? { _sid: sid } : {}) }
}
