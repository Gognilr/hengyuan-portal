import { headers } from 'next/headers'
import { createLocalReq, type Payload } from 'payload'
import type { TenantUser } from '../../access/tenantAccess'
import { currentAccount } from '../../access/current'
import { can } from '../../access/policy'
import { studioPlatform, studioSites } from '../../lib/site/context'

type StudioAccess = { kind: 'unassigned' } | {
  kind: 'ready'
  actorId: string
  role: NonNullable<TenantUser['role']>
}

/** Independent of client props and route parameters; failures leave the legacy dashboard intact. */
export async function getBuilderAccess(payload: Payload, dashboardUser: TenantUser): Promise<StudioAccess | null> {
  if (process.env.PORTAL_BUILDER_V1 !== '1') return null
  try {
    const { user } = await payload.auth({ headers: await headers() })
    if (!user || user.collection !== 'users' || String(user.id) !== String(dashboardUser.id)) return null
    const sid = '_sid' in user ? user._sid : undefined
    if (typeof sid !== 'string' || !sid) return null
    const req = await createLocalReq({ user, fallbackLocale: false }, payload)
    const account = await currentAccount(req)
    if (!account || account.id !== user.id || account._sid !== sid) return null
    const { role } = account
    if (!Object.values(studioPlatform(account)).some(Boolean)) {
      const bound = studioSites(account)
      if (!bound.length) return role === 'site_editor' || role === 'site_admin' ? { kind: 'unassigned' } : null
      const eligible = await payload.find({
        req,
        collection: 'sites', where: { and: [{ id: { in: bound } }, { designVersion: { equals: 'v1' } }] },
        draft: true, depth: 0, limit: 1, select: { slug: true }, overrideAccess: false,
        user: account,
      })
      if (!eligible.docs.some(site => bound.includes(site.id)) && !bound.some(id => can(account, 'upload', id, 'media'))) {
        return { kind: 'unassigned' }
      }
    }
    return { kind: 'ready', actorId: String(account.id), role }
  } catch {
    // A request with expired auth or a checkout without the V2 schema must not
    // render a studio or interfere with the existing admin/operations routes.
    return null
  }
}
