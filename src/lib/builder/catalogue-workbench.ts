import type { PayloadRequest, Where } from 'payload'
import { can, scopes, siteIds } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import type { Product, ProductCategory } from '../../payload-types'
import { fail, fields, id, key, language, positive, record, scoped, signature, type Language, type Obj } from './command-utils'
import { beginRequest, completeRequest } from './store'
import { hasVisiblePublicationText } from './publication-language'
import { productDirectory, productFilters } from './catalogue-products'
import type { SupplyState } from './supply-contract'

export type CatalogueKind = 'products' | 'productCategories'
export type CatalogueEntry = {
  id: number
  name: string
  slug: string
  updatedAt: string
  publishedAt?: string | null
  status?: 'draft' | 'published'
  entryKind?: 'product' | 'service'
  subtitle?: string | null
  summary?: string | null
  seriesCode?: string | null
  category?: number | null
  gradeCount?: number
  indicatorCount?: number
  version?: number
  supply?: SupplyState
  featured?: boolean
  featuredOrder?: number | null
  catalogueOrder?: number | null
  cataloguePhotoOnly?: boolean
  image?: number | null
  imageRevision?: number | null
  parentId?: number | null
  sortOrder?: number | null
  aliases?: string | null
  description?: string | null
  code?: string | null
  canEdit: boolean
  canPublish: boolean
}
export type CatalogueProjection = {
  entries: CatalogueEntry[]
  categories: Pick<CatalogueEntry, 'id' | 'name' | 'slug'>[]
  allowCreate: boolean
  page: number
  totalPages: number
  totalDocs: number
  uncategorized?: number
}

const collections = { products: 'products', productCategories: 'product-categories' } as const
const baseFields = { id: true, site: true, name: true, slug: true, updatedAt: true } as const
const productFields = { ...baseFields, _status: true, entryKind: true, subtitle: true, summary: true,
  seriesCode: true, category: true, featured: true, featuredOrder: true, catalogueOrder: true, cataloguePhotoOnly: true,
  image: true, imageRevision: true } as const
const categoryFields = { ...baseFields, parentId: true, sortOrder: true, aliases: true, description: true, code: true } as const

const relation = (value: number | { id: number } | null | undefined) =>
  typeof value === 'number' ? value : value?.id ?? null

function projection(req: PayloadRequest, site: number, kind: CatalogueKind, row: Partial<Product | ProductCategory>,
  live?: Partial<Product>): CatalogueEntry {
  if (!row.id || !row.slug || !row.updatedAt || relation(row.site) !== site) fail('NOT_FOUND')
  const collection = collections[kind]
  const canEdit = can(req.user, 'edit', site, collection, row.id)
  const canPublish = can(req.user, 'publish', site, collection, row.id)
  const base = { id: row.id, name: row.name ?? '', slug: row.slug, updatedAt: row.updatedAt,
    canEdit: canEdit && (kind === 'products' || canPublish), canPublish }
  if (kind === 'products') {
    const product = row as Partial<Product>
    // A single-language publication keeps a synthetic draft snapshot for the
    // other locale. Compare the content editors can actually see and edit.
    const matchesLive = !!live && hasVisiblePublicationText(live.name) && Object.keys(productFields).every(field =>
      ['updatedAt', '_status'].includes(field) ||
      (product[field as keyof Product] ?? null) === (live[field as keyof Product] ?? null))
    return { ...base, status: matchesLive ? 'published' : 'draft', publishedAt: live?.updatedAt ?? null,
      entryKind: product.entryKind ?? 'product', subtitle: product.subtitle, summary: product.summary,
      seriesCode: product.seriesCode, category: relation(product.category), featured: !!product.featured,
      featuredOrder: product.featuredOrder, catalogueOrder: product.catalogueOrder,
      cataloguePhotoOnly: !!product.cataloguePhotoOnly, image: relation(product.image),
      imageRevision: product.imageRevision }
  }
  const category = row as Partial<ProductCategory>
  return { ...base, parentId: relation(category.parentId), sortOrder: category.sortOrder, aliases: category.aliases,
    description: category.description, code: category.code }
}

async function liveProducts(req: PayloadRequest, site: number, locale: Language, targets: number[]) {
  if (!targets.length) return new Map<number, Partial<Product>>()
  const { docs } = await req.payload.find({ ...scoped(req, locale), collection: 'products',
    where: { site: { equals: site }, id: { in: targets }, _status: { equals: 'published' } },
    draft: false, limit: targets.length, pagination: false, select: productFields })
  return new Map(docs.filter(row => relation(row.site) === site).map(row => [row.id, row]))
}

async function catalogueOwner(req: PayloadRequest, site: number, kind: CatalogueKind, locale: Language) {
  if (!siteIds(req.user).includes(site)) fail('NOT_FOUND')
  const collection = collections[kind]
  if (!scopes(req.user, 'read', collection).some(grant => grant.site === site && (!grant.locale || grant.locale === locale))) {
    fail('DENIED')
  }
  const owner = await req.payload.findByID({ ...scoped(req), collection: 'sites',
    id: site, draft: true, disableErrors: true, select: { designVersion: true, enabledModules: true } })
  if (!owner || !moduleEnabled(owner, 'products') || (locale === 'en' && !moduleEnabled(owner, 'bilingual'))) {
    fail('NOT_FOUND')
  }
}

async function readEntry(req: PayloadRequest, site: number, kind: CatalogueKind, locale: Language, target: number) {
  if (!can(req.user, 'read', site, collections[kind], target, locale)) fail('NOT_FOUND')
  const params = { ...scoped(req, locale), id: target, disableErrors: true } as const
  const row = kind === 'products'
    ? await req.payload.findByID({ ...params, collection: 'products', draft: true, select: productFields })
    : await req.payload.findByID({ ...params, collection: 'product-categories', select: categoryFields })
  if (!row || relation(row.site) !== site) fail('NOT_FOUND')
  const live = kind === 'products' ? (await liveProducts(req, site, locale, [target])).get(target) : undefined
  return projection(req, site, kind, row, live)
}

async function readCatalogue(req: PayloadRequest, site: number, kind: CatalogueKind, locale: Language, query: Obj) {
  const text = query.search ?? ''
  if (typeof text !== 'string' || text.length > 120) fail('FORMAT')
  const page = query.page === undefined ? 1 : positive(query.page)
  if (page > 10000) fail('FORMAT')
  const search = text.trim()
  const own = { site: { equals: site } }
  const where: Where = search ? { and: [own, { or: [{ name: { contains: search } }, { slug: { contains: search } }] }] } : own
  const options = { ...scoped(req, locale), where, page, limit: 24, sort: '-updatedAt' } as const
  const categoryAccess = scopes(req.user, 'read', 'product-categories').some(grant =>
    grant.site === site && (!grant.locale || grant.locale === locale))
  const categories = categoryAccess ? (await req.payload.find({ ...scoped(req, locale),
    collection: 'product-categories', sort: 'sortOrder', where: own, pagination: false, limit: 0,
    select: { id: true, site: true, name: true, slug: true },
  })).docs.filter(row => relation(row.site) === site).map(({ id, name, slug }) => ({ id, name, slug })) : []
  const collection = collections[kind]
  const allowCreate = locale === 'zh' && can(req.user, 'edit', site, collection) &&
    (kind === 'products' || can(req.user, 'publish', site, collection))
  if (kind === 'products' && query.filters !== undefined) {
    const filters = productFilters(query.filters)
    const { docs } = await req.payload.find({ ...scoped(req, locale), collection: 'products', draft: true,
      where: own, pagination: false, limit: 0, sort: ['name', 'id'],
      select: { ...productFields, substanceId: true, grades: { gradeCode: true } } })
    const published = await liveProducts(req, site, locale, docs.map(row => row.id))
    const entries = docs.map(row => projection(req, site, kind, row, published.get(row.id)))
    const listing = await productDirectory(req, site, locale, entries, docs, search, filters, page)
    return { ...listing, categories, allowCreate } satisfies CatalogueProjection
  }
  const rows = kind === 'products'
    ? await req.payload.find({ ...options, collection: 'products', draft: true, select: productFields })
    : await req.payload.find({ ...options, collection: 'product-categories', select: categoryFields })
  const live = kind === 'products' ? await liveProducts(req, site, locale, rows.docs.map(row => row.id)) : undefined
  return { entries: rows.docs.map(row => projection(req, site, kind, row, live?.get(row.id))),
    categories, allowCreate,
    page: rows.page ?? page, totalDocs: rows.totalDocs, totalPages: rows.totalPages } satisfies CatalogueProjection
}

function parseFields(kind: CatalogueKind, input: unknown, creating: boolean) {
  const strings = kind === 'products'
    ? { name: 180, subtitle: 240, seriesCode: 100, summary: 12000 }
    : { name: 180, aliases: 1200, code: 100, description: 3000 }
  const numbers = kind === 'products' ? ['featuredOrder', 'catalogueOrder'] : ['sortOrder']
  const rel = kind === 'products' ? 'category' : 'parentId'
  const booleans = kind === 'products' ? ['featured', 'cataloguePhotoOnly'] : []
  const data = fields(input, [...Object.keys(strings), ...numbers, rel, ...booleans,
    ...(kind === 'products' ? ['entryKind', 'image', 'imageRevision'] : []), ...(creating ? ['slug'] : [])])
  for (const [field, max] of Object.entries(strings)) {
    const val = data[field]
    if (val === undefined) continue
    if (typeof val !== 'string' || val.length > max || (field === 'name' && !val.trim())) {
      fail('INVALID_PLAN', '/' + field, field === 'name' ? '请填写名称。' : '文字超出长度限制。')
    }
  }
  for (const field of numbers) {
    const val = data[field]
    if (val != null && (typeof val !== 'number' || !Number.isSafeInteger(val) || val < 0)) {
      fail('INVALID_PLAN', '/' + field, '排序须为非负整数。')
    }
  }
  if (data[rel] != null) positive(data[rel])
  if (data.image != null) positive(data.image)
  if (data.imageRevision != null) positive(data.imageRevision)
  if ('imageRevision' in data && !('image' in data)) fail('FORMAT')
  for (const field of booleans) if (data[field] !== undefined && typeof data[field] !== 'boolean') fail('FORMAT')
  if (data.entryKind !== undefined && data.entryKind !== 'product' && data.entryKind !== 'service') fail('FORMAT')
  if (creating && (typeof data.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug) || data.slug.length > 48)) {
    fail('INVALID_PLAN', '/slug', '标识须使用不超过 48 个小写字母、数字及连接短横线。')
  }
  if (creating && typeof data.name !== 'string') fail('INVALID_PLAN', '/name', '请填写名称。')
  return data
}

async function writeCatalogue(req: PayloadRequest, site: number, kind: CatalogueKind, locale: Language, input: unknown) {
  const body = fields(input, ['requestId', 'id', 'updatedAt', 'publishedAt', 'publish', 'data'])
  const target = body.id === undefined ? undefined : positive(body.id)
  const receiptKey = key(body.requestId)
  if (typeof body.publish !== 'boolean' || (target !== undefined &&
      (typeof body.updatedAt !== 'string' || body.updatedAt.length > 30)) ||
      (body.publishedAt != null && (typeof body.publishedAt !== 'string' || body.publishedAt.length > 30))) fail('FORMAT')
  if (kind === 'products' && target === undefined && body.publish) fail('FORMAT')
  if (target === undefined && locale !== 'zh') fail('DENIED')
  const collection = collections[kind]
  const publish = kind === 'productCategories' || body.publish
  if (!can(req.user, 'edit', site, collection, target) ||
      (publish && !can(req.user, 'publish', site, collection, target))) fail('DENIED')
  const data = parseFields(kind, body.data, target === undefined)
  const actorId = req.user!.id
  const operation = 'catalogue/' + site + '/' + kind + '/' + locale
  const claim = await beginRequest(req, { actorId, requestId: receiptKey, operation, inputHash: signature(operation, body) })
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'pending') return { status: 202, body: { requestId: receiptKey } }
  if (claim.state === 'ready') {
    const stored = record(claim.result)
    if (stored.kind !== 'catalogue' || stored.site !== site || stored.collection !== collection) fail('NOT_FOUND')
    return { status: 200, body: { id: positive(stored.id) } }
  }
  if (target !== undefined) {
    const current = await readEntry(req, site, kind, locale, target)
    if (current.updatedAt !== body.updatedAt || (current.publishedAt ?? null) !== (body.publishedAt ?? null)) {
      fail('STALE', '/updatedAt', '档案已更新，请重新读取后核对。')
    }
  }
  const options = { ...scoped(req, locale), locale }
  const row = kind === 'products'
    ? target !== undefined
      ? await req.payload.update({ ...options, collection: 'products', id: target, overrideLock: false,
        draft: !publish, ...(publish && { publishSpecificLocale: locale }),
        data: { ...data, _status: publish ? 'published' as const : 'draft' as const } })
      : await req.payload.create({ ...options, collection: 'products', draft: true,
        data: { ...data, name: String(data.name), slug: String(data.slug), site,
          _status: 'draft' } })
    : target !== undefined
      ? await req.payload.update({ ...options, collection: 'product-categories', id: target, overrideLock: false, data })
      : await req.payload.create({ ...options, collection: 'product-categories',
        data: { ...data, site, name: String(data.name), slug: String(data.slug) } })
  if (relation(row.site) !== site || (target && row.id !== target)) fail('RETRY_LATER')
  await completeRequest(req, { actorId, requestId: receiptKey, siteId: site,
    result: { kind: 'catalogue', site, collection, id: row.id } })
  return { status: target === undefined ? 201 : 200, body: { id: row.id } }
}

export async function catalogueWorkbench(req: PayloadRequest, method: string, parts: string[], input: unknown) {
  const [, owner, , mode, lang, action] = parts
  const site = Number(id(owner))
  if (mode !== 'products' && mode !== 'productCategories') fail('NOT_FOUND')
  const locale = language(lang)
  await catalogueOwner(req, site, mode, locale)
  if (method === 'GET' && parts.length === 5) {
    return { status: 200, body: await readCatalogue(req, site, mode, locale, {}) }
  }
  if (method === 'GET' && parts.length === 6) {
    return { status: 200, body: { entry: await readEntry(req, site, mode, locale, Number(id(action))) } }
  }
  if (method === 'POST' && parts.length === 6 && action === 'search') {
    const names = mode === 'products' ? ['page', 'search', 'filters'] : ['page', 'search']
    return { status: 200, body: await readCatalogue(req, site, mode, locale, fields(input, names)) }
  }
  if (method === 'POST' && parts.length === 5) return writeCatalogue(req, site, mode, locale, input)
  fail('NOT_FOUND')
}
