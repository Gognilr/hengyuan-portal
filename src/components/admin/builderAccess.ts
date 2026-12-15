import { headers } from 'next/headers'
import type { Payload } from 'payload'
import { getUserSiteIds, type TenantUser } from '../../access/tenantAccess'
import { canWriteSite } from '../../lib/site/context'

type StudioAccess = { kind: 'unassigned' } | {
  kind: 'ready'
  actorId: string
  role: 'super_admin' | 'site_admin' | 'site_editor'
}

/** Independent of client props and route parameters; failures leave the legacy dashboard intact. */
export async function getBuilderAccess(payload: Payload, dashboardUser: TenantUser): Promise<StudioAccess | null> {
  if (process.env.PORTAL_BUILDER_V1 !== '1') return null
  try {
    const { user } = await payload.auth({ headers: await headers() })
    if (!user || user.collection !== 'users' || String(user.id) !== String(dashboardUser.id)) return null
    const sid = '_sid' in user ? user._sid : undefined
    if (typeof sid !== 'string' || !sid) return null
    const account = await payload.findByID({
      collection: 'users', id: user.id, user, depth: 0, overrideAccess: false, disableErrors: true,
    })
    if (!account || account.id !== user.id ||
        !account.sessions?.some(session => session.id === sid && Date.parse(session.expiresAt) > Date.now())) return null
    const { role } = account
    if (role !== 'super_admin' && role !== 'site_admin' && role !== 'site_editor') return null
    if (role !== 'super_admin') {
      const bound = [...new Set(getUserSiteIds(account).map(Number))].filter(id => canWriteSite(account, id, 'page'))
      if (!bound.length) return { kind: 'unassigned' }
      const eligible = await payload.find({
        collection: 'sites', where: { and: [{ id: { in: bound } }, { designVersion: { equals: 'v1' } }] },
        draft: true, depth: 0, limit: 1, select: { slug: true }, overrideAccess: false,
        user: { ...account, collection: 'users' },
      })
      if (!eligible.docs.some(site => canWriteSite(account, site.id, 'page'))) return { kind: 'unassigned' }
    }
    return { kind: 'ready', actorId: String(account.id), role }
  } catch {
    // A request with expired auth or a checkout without the V2 schema must not
    // render a studio or interfere with the existing admin/operations routes.
    return null
  }
}
