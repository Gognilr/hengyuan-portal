import type { Access, PayloadRequest } from 'payload'
import { currentAccount } from '../access/current'
import { can, positiveId, scopes } from '../access/policy'
import { tenantScopedCreate, tenantScopedWrite } from '../access/tenantAccess'
import { productList as list, selectedProductSite } from './product-list'

const create = list + '/create'
const check = tenantScopedCreate('products')
const write = tenantScopedWrite('products')

export const productCreateAccess: Access = args => {
  const { req, collectionConfig, data, id } = args
  // Payload's getEntityPermissions supplies collectionConfig, and the blank
  // form supplies only _status. Neither is a create operation. Actual writes
  // always use the original data and all tenantOperation checks.
  if (collectionConfig?.slug !== 'products' || id != null || req.payloadAPI !== 'local' ||
      (req.pathname !== list && req.pathname !== create) ||
      (data && Object.keys(data).some(key => key !== '_status'))) return check(args)
  const site = selectedProductSite(req.searchParams)
  if (site === null) return false
  return check({ ...args, data: site ? { site } : undefined })
}

// Payload probes the loaded record twice, once for Save Draft and once for
// Publish. Only use that server-loaded record on its native document route.
// updateByID and bulk writes still pass through the operation-bound policy.
export const productUpdateAccess: Access = async args => {
  const { req, collectionConfig, id, data } = args
  if (collectionConfig?.slug !== 'products' || req.payloadAPI !== 'local' || id == null ||
      req.pathname !== list + '/' + id || !data) return write(args)
  const site = data.site?.id ?? data.site
  if (!positiveId(site) || !positiveId(data.id) || String(data.id) !== String(id)) return false
  const actor = await currentAccount(req)
  return can(actor, 'edit', site, 'products', id) && (data._status === 'draft' ||
    (data._status === 'published' && can(actor, 'publish', site, 'products', id)))
}

async function writableSites(req: PayloadRequest) {
  const selected = selectedProductSite(req.searchParams)
  const grants = scopes(await currentAccount(req), 'edit', 'products')
  return [...new Set(grants.filter(g => !g.objectId && !g.locale &&
    (selected === undefined || g.site === selected)).map(g => g.site))]
}

export async function productSiteDefault({ req }: { req: PayloadRequest }) {
  if (req.pathname !== create || req.payloadAPI !== 'local') return undefined
  const ids = await writableSites(req)
  return ids.length === 1 ? ids[0] : undefined
}

export async function productSiteOptions({ req, id }: { req: PayloadRequest; id?: string | number }) {
  // Form-state actions use the root admin request, without the document URL.
  // Recompute writable sites on refresh, leaving list filters and edits alone.
  const refresh = req.pathname === '/' && req.headers?.has('next-action') && id == null
  if (req.payloadAPI !== 'local' || (req.pathname !== create && !refresh)) return true
  const ids = await writableSites(req)
  return ids.length ? { id: { in: ids } } : false
}
