import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import type { Product } from '../../payload-types'
import { selectCatalogue } from '../site/catalogue-contract'
import { technicalProjection } from '../site/materials/technical-access'
import { technicalDraft } from '../site/materials/technical-validation'
import type { CatalogueEntry } from './catalogue-workbench'
import { fail, fields, positive, scoped, type Language } from './command-utils'
import { enterpriseOwner } from './enterprise-records'
import { database } from './store'
import { substanceRows } from './substance-records'
import { supplyKey, supplyLabels, type SupplyState } from './supply-contract'
import { publicSupply } from './supply-public'

export type ProductFilters = {
  category?: number | null
  entryKind?: 'product' | 'service'
  supply?: SupplyState
  draftsOnly?: boolean
  order?: 'newest' | 'name'
}

export function productFilters(value: unknown): ProductFilters {
  const q = fields(value, ['category', 'entryKind', 'supply', 'draftsOnly', 'order'])
  if (q.category != null) positive(q.category)
  if (q.entryKind !== undefined && q.entryKind !== 'product' && q.entryKind !== 'service' ||
      q.supply !== undefined && (typeof q.supply !== 'string' || !Object.hasOwn(supplyLabels, q.supply)) ||
      q.draftsOnly !== undefined && typeof q.draftsOnly !== 'boolean' ||
      q.order !== undefined && q.order !== 'newest' && q.order !== 'name') fail('FORMAT')
  return q
}

export function filterProducts(entries: CatalogueEntry[], filters: ProductFilters, locale: Language, page: number) {
  const matched = entries.filter(row =>
    (filters.category === undefined || row.category === filters.category) &&
    (!filters.supply || row.supply === filters.supply) && (!filters.draftsOnly || row.status === 'draft'))
  const sorted = selectCatalogue(matched, [], { kind: filters.entryKind, order: filters.order }, locale)
  const limit = 24
  return { entries: sorted.slice((page - 1) * limit, page * limit), page,
    totalDocs: sorted.length, totalPages: Math.ceil(sorted.length / limit) }
}

// Only the scoped product reader supplies this list. Read extra fields for
// individually authorized objects and return summaries, never the dossier or its sources.
export async function productDirectory(req: PayloadRequest, site: number, locale: Language, entries: CatalogueEntry[],
  products: Partial<Product>[], search: string, filters: ProductFilters, page: number) {
  const db = await database(req)
  const granted = (row: CatalogueEntry, kind: 'technical' | 'delivery' | 'supply') => row.entryKind !== 'service' &&
    can(req.user, 'read', site, 'products', row.id) && can(req.user, 'read', site, kind, row.id)
  // A locale-only snapshot may still match the public catalogue. A separately
  // authorized technical change belongs to the same product version, however,
  // and must be counted before the draft filter and pagination are applied.
  const technicalIds = entries.filter(row => row.status === 'published' && granted(row, 'technical')).map(row => row.id)
  const technicalChanges = technicalIds.length ? await db.all<{ product: number }>(sql`
    SELECT v.parent_id AS product FROM _products_v v
    JOIN products p ON p.id=v.parent_id AND p.site_id=v.version_site_id
    WHERE v.version_site_id=${site} AND v.latest=1 AND v.version__status='draft' AND p._status='published'
      AND v.parent_id IN (SELECT value FROM json_each(${JSON.stringify(technicalIds)}))
      AND v.version_technical_data IS NOT p.technical_data`) : []
  const pending = new Set(technicalChanges.map(row => row.product))
  const published = entries.flatMap(row => row.publishedAt && granted(row, 'supply')
    ? [{ id: row.id, updatedAt: row.publishedAt }] : [])
  // A form-specific approval never certifies the entire product.
  const states = await publicSupply(req.payload, site, published)
  const term = search.toLocaleLowerCase()
  const substances = term && entries.some(row => granted(row, 'delivery'))
    ? await substanceRows(db, await enterpriseOwner(db, String(site))) : []
  const cas = new Set(substances.filter(item => item.value.live?.value.cas.includes(term)).map(item => item.id))
  const byId = new Map(products.map(row => [row.id, row]))
  const matches = entries.filter(row => {
    const product = byId.get(row.id)
    if (pending.has(row.id)) row.status = 'draft'
    if (granted(row, 'supply')) row.supply = states.get(supplyKey(row.id, '')) ?? 'unverified'
    return !term || [row.name, row.slug, row.seriesCode].some(value => value?.toLocaleLowerCase().includes(term)) ||
      granted(row, 'technical') && product?.grades?.some(g => g.gradeCode.toLocaleLowerCase().includes(term)) ||
      granted(row, 'delivery') && product?.substanceId != null && cas.has(product.substanceId)
  })
  const result = filterProducts(matches, filters, locale, page)
  const ids = result.entries.filter(row => can(req.user, 'read', site, 'products', row.id)).map(row => row.id)
  const versions = ids.length ? await db.all<{ product: number; version: number }>(sql`
    SELECT parent_id AS product, MAX(id) AS version FROM _products_v
    WHERE version_site_id=${site} AND latest=1 AND parent_id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
    GROUP BY parent_id`) : []
  const allowed = result.entries.filter(row => granted(row, 'technical')).map(row => row.id)
  const dossiers = allowed.length ? (await req.payload.find({ ...scoped(req, locale), collection: 'products', draft: true,
    limit: allowed.length, pagination: false, context: { ...technicalProjection },
    where: { site: { equals: site }, id: { in: allowed } },
    select: { site: true, technicalData: true, specMatrix: { id: true } },
  })).docs : []
  for (const row of result.entries) {
    row.version = versions.find(v => v.product === row.id)?.version
    const info = dossiers.find(d => d.site === site && d.id === row.id)
    if (!info) continue
    const draft = info.technicalData
    row.gradeCount = byId.get(row.id)?.grades?.length ?? 0
    if (draft == null || technicalDraft(draft)) {
      const metrics = new Set(info.specMatrix?.map(item => item.id))
      for (const sheet of draft?.sheets ?? []) for (const metric of sheet.rows) metrics.add(metric.id)
      row.indicatorCount = metrics.size
    }
  }
  return { ...result, uncategorized: entries.filter(row => row.category === null).length }
}
