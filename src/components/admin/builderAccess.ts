import { headers } from 'next/headers'
import { createLocalReq, type Payload } from 'payload'
import type { TenantUser } from '../../access/tenantAccess'
import { currentAccount, type Actor } from '../../access/current'

type StudioAccess = {
  kind: 'ready'
  actorId: string
  role: NonNullable<TenantUser['role']>
}

/** Independent of client props and route parameters; failures leave the legacy dashboard intact. */
export async function getBuilderAccess(payload: Payload, dashboardUser: TenantUser): Promise<StudioAccess | null> {
  const account = await studioAccount(payload, dashboardUser)
  if (!account) return null
  return { kind: 'ready', actorId: String(account.id), role: account.role }
}

/** Keep the current site grants on the server, including permissions derived from platform roles. */
export async function studioAccount(payload: Payload, dashboardUser: TenantUser): Promise<Actor | null> {
  if (process.env.PORTAL_BUILDER_V1 !== '1') return null
  try {
    const { user } = await payload.auth({ headers: await headers() })
    if (!user || user.collection !== 'users' || String(user.id) !== String(dashboardUser.id)) return null
    const sid = '_sid' in user ? user._sid : undefined
    if (typeof sid !== 'string' || !sid) return null
    const req = await createLocalReq({ user, fallbackLocale: false }, payload)
    const account = await currentAccount(req)
    if (!account || account.id !== user.id || account._sid !== sid) return null
    // Everyone with a current account can open the shell. Its scoped search
    // returns zero rows for an unassigned user and no platform-only tenants.
    return account
  } catch {
    // A request with expired auth or a checkout without the V2 schema must not
    // render a studio or interfere with the existing admin/operations routes.
    return null
  }
}
