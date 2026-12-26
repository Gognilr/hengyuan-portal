import type { Payload, PayloadRequest } from 'payload'
import { addressableProducts } from './product-routes'
import { readableSegment } from './routes'

/** A search, featured list or relation can contain only one of two owners.
 * Resolve all exact candidates in one public read, with no editor grants. */
export async function publishedProductOwners(payload: Payload, siteId: number, locale: 'zh' | 'en',
  slugs: Iterable<unknown>, transactionID?: PayloadRequest['transactionID']) {
  const wanted = [...new Set(slugs)].filter(readableSegment)
  const owners = new Map<string, number>()
  if (!wanted.length) return owners
  const { docs } = await payload.find({
    collection: 'products', locale, draft: false, depth: 0, pagination: false, limit: 0,
    overrideAccess: false, context: { publicSiteScope: siteId },
    ...(transactionID && { req: { transactionID } }),
    where: { and: [{ site: { equals: siteId } }, { _status: { equals: 'published' } }, { slug: { in: wanted } }] },
    select: { site: true, slug: true, _status: true },
  })
  for (const row of addressableProducts(docs, siteId)) owners.set(row.slug, row.id)
  return owners
}
