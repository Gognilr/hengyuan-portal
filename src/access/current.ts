import type { PayloadRequest } from 'payload'
import type { User, AccountPolicy } from '../payload-types'
import { bindSettingsActor, isPolicy, positiveId, type Policy } from './policy'
import { isPlatformSuperAdmin } from './site-management'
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

// Bound only by the three settings handlers after validating the current
// account, session and transaction. Nested Payload reads and hooks recheck
// that same identity. Native APIs, scheduled jobs and other requests have
// no access to this request-local scope.
type SettingsScope = {
  site: number; actor: number; sid: string; transaction: PayloadRequest['transactionID']; clear: (() => void)[]
}
// Next can load the Payload hooks and the builder through separate bundles.
// Share only the registry, still keyed by the exact live request object.
const settingsKey = Symbol.for('hengyuan-portal.settings-requests.v1')
const settingsRegistry = globalThis as typeof globalThis & { [settingsKey]?: WeakMap<PayloadRequest, SettingsScope> }
const settingsScopes = settingsRegistry[settingsKey] ??= new WeakMap<PayloadRequest, SettingsScope>()
export async function withSiteSettings<T>(req: PayloadRequest, siteId: string, run: () => Promise<T>) {
  const original = req.user
  if (!isPlatformSuperAdmin(original)) return run()
  if (!original || !('_sid' in original) || typeof original._sid !== 'string' || !original._sid ||
      !positiveId(+siteId) || !req.transactionID || settingsScopes.has(req)) throw Error('INVALID_SETTINGS_CONTEXT')
  const clear: (() => void)[] = []
  settingsScopes.set(req, { site:+siteId, actor:original.id, sid:original._sid, transaction:req.transactionID, clear })
  try {
    const actor = await currentAccount(req)
    if (!actor || !isPlatformSuperAdmin(actor)) throw Error('INVALID_SETTINGS_CONTEXT')
    req.user = actor
    return await run()
  } finally {
    req.user = original
    settingsScopes.delete(req)
    for (const unbind of clear) unbind()
  }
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
  const actor: Actor = { ...row, accessPolicy, collection: 'users', ...(typeof sid === 'string' ? { _sid: sid } : {}) }
  const scope = settingsScopes.get(req)
  if (scope && scope.transaction === req.transactionID && scope.actor === actor.id && scope.sid === sid &&
      isPlatformSuperAdmin(actor)) scope.clear.push(bindSettingsActor(actor, scope.site))
  return actor
}
