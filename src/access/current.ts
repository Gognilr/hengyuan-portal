import type { PayloadRequest } from 'payload'
import type { User, AccountPolicy } from '../payload-types'
import { grantTemplates, type Duty, type Grant } from './account-contract'
import { bindSiteAuthority, fullGrant, isPolicy, positiveId, type Policy } from './policy'
import { isPlatformSuperAdmin } from './site-management'
import { scheduledExecution } from './scheduled'
import { requestMap } from './request-map'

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

// Keep derived duties out of the persisted policy, handovers and role editor.
// Read the inventory in the same transaction as the account. A freshly created
// site can be added inside a transaction by the founder grant.
const siteDuties = (Object.keys(grantTemplates) as Duty[]).filter(duty => !grantTemplates[duty].platform)
const siteOperations: Duty[] = ['creator','directory','editions','fleet','recovery','environment']
const inventories = requestMap<{ transaction: PayloadRequest['transactionID']; grants: Promise<Grant[]> }>('site-inventories')
async function inventory(req: PayloadRequest) {
  const { docs } = await req.payload.db.find<{id:number}>({
    req, collection:'sites', select:{id:true}, pagination:false, limit:0,
  })
  const grants = siteOperations.map(duty => fullGrant('platform-' + duty, duty))
  for (const { id } of docs) {
    if (!positiveId(id)) throw Error('INVALID_SITE_INVENTORY')
    for (const duty of siteDuties) grants.push(fullGrant('platform-' + id + '-' + duty, duty, id))
  }
  return grants
}

export async function withSiteAuthority<T extends object>(req: PayloadRequest, user: T): Promise<T> {
  if (!isPlatformSuperAdmin(user)) return user
  const transaction = req.transactionID
  let entry = inventories.get(req)
  if (!transaction || !entry || entry.transaction !== transaction) {
    entry = { transaction, grants: inventory(req) }
    if (transaction) inventories.set(req, entry)
  }
  bindSiteAuthority(user, await entry.grants)
  return user
}

// Resolve a reviewer, scheduled publisher or case owner without creating a
// login session. Never use this in place of currentAccount for a request.
export async function accountForAssignment(req: PayloadRequest, id: number) {
  if (!positiveId(id)) return null
  const user = await req.payload.db.findOne<User>({
    req, collection:'users', select:{ id:true, role:true, sites:true, displayName:true }, where:{ id:{ equals:id } },
  })
  return user && withSiteAuthority(req, {...user, accessPolicy:await readPolicy(req,id)})
}

export function refreshSiteInventory(req: PayloadRequest) {
  inventories.delete(req)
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
  return withSiteAuthority(req, actor)
}
