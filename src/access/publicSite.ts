import type { Payload, Where } from 'payload'

export const liveSite: Where = {
  and: [{ _status: { equals: 'published' } }, { siteStatus: { equals: 'active' } }],
}
export type Module =
  | 'products'
  | 'news'
  | 'procurement'
  | 'careers'
  | 'inquiries'
  | 'downloads'
  | 'certificates'
  | 'suppliers'
  | 'selfService'
  | 'customForms'
  | 'investorRelations'
  | 'prices'
  | 'search'
export function moduleEnabled(site: any, key?: Module) {
  return (
    !key ||
    (key === 'investorRelations'
      ? site?.enabledModules?.[key] === true
      : site?.enabledModules?.[key] !== false)
  )
}
export async function resolvePublicSite(
  payload: Payload,
  target: { siteSlug?: unknown; siteId?: unknown },
  module?: Module,
) {
  if (typeof target.siteSlug !== 'string' || !target.siteSlug || target.siteSlug.length > 128)
    return null
  const { docs } = await payload.find({
    collection: 'sites',
    where: { and: [liveSite, { slug: { equals: target.siteSlug } }] },
    limit: 1,
    depth: 0,
    overrideAccess: false,
  })
  const site = docs[0]
  return site &&
    (target.siteId == null || String(site.id) === String(target.siteId)) &&
    moduleEnabled(site, module)
    ? site
    : null
}
