import { sql } from '@payloadcms/db-sqlite'
import { APIError, type CollectionBeforeChangeHook, type CollectionBeforeDeleteHook,
  type FieldHook, type PayloadRequest } from 'payload'
import { currentAccount } from '../../access/current'
import { privateMediaDir } from '../../access/mediaStorage'
import { can, positiveId } from '../../access/policy'
import { hasAsciiControl } from '../ascii-controls'
import { permittedPhotos, photoProjection, validPhotoText } from '../builder/editorial-image'
import { availableSiteImage, siteImageCandidate, siteImageSelect } from '../builder/media-picker'
import { database, firstRow } from '../builder/store'
import { relId } from '../trust/records'
import { readableSegment } from './routes'
import { usesCataloguePhoto, validDisplayOrder } from './product-display'

function invalid(message: string): never { throw new APIError(message, 422) }
function idOf(value: unknown) {
  const id = relId(value)
  return typeof id === 'string' && /^[1-9]\d*$/.test(id) ? Number(id) : id
}

async function requireCategory(req: PayloadRequest, site: number, id: unknown, changed: boolean) {
  if (!positiveId(id) || (changed && req.user && !can(await currentAccount(req), 'read', site, 'product-categories', id)) ||
      !await firstRow(await database(req), sql`SELECT 1 FROM product_categories WHERE id=${id} AND site_id=${site}`)) {
    invalid('请选择本站可用的分类。')
  }
}

// Preserve the outer product language and request even when the media lookup
// needs a single locale. Use the same licence, purpose and original as the gallery.
async function imageVersion(req: PayloadRequest, site: number, id: number, requireAlt: boolean) {
  const { context, locale, fallbackLocale } = req
  try {
    const { docs } = await req.payload.find({
      collection: 'media', req, depth: 0, overrideAccess: false, limit: 1,
      locale: locale === 'en' ? 'en' : 'zh', fallbackLocale: false,
      context: { ...context, ...photoProjection, publicSiteScope: site },
      where: { and: [{ id: { equals: id } }, { site: { equals: site } }, permittedPhotos()] },
      select: siteImageSelect,
    })
    const file = docs[0]
    const candidate = file?.id === id && siteImageCandidate(file, String(site), locale === 'en' ? 'en' : 'zh')
    if (candidate && requireAlt && !validPhotoText(candidate.choice.alt,160)) {
      invalid('请为原图补充当前语言的图片说明，再发布产品。')
    }
    if (candidate) return (await availableSiteImage(privateMediaDir(), candidate))?.revision
  } finally {
    Object.assign(req, { context, locale, fallbackLocale })
  }
}

const axes = ['focalX', 'focalY', 'mobileFocalX', 'mobileFocalY'] as const

// An omitted revision on a newly selected image must not inherit the previous
// file's version. Do this before Payload merges omitted fields on partial edits.
export const selectedImageRevision: FieldHook = ({ originalDoc, siblingData, value }) => {
  if (siblingData.imageRevision === undefined && siblingData.image !== undefined &&
      idOf(siblingData.image) !== idOf(originalDoc?.image)) return null
  return value
}

export const guardCatalogEntry: CollectionBeforeChangeHook = async ({ req, data, originalDoc, operation }) => {
  const before = operation === 'update' ? originalDoc : undefined
  const next = { ...before, ...data }
  const site = idOf(next.site)
  if (!positiveId(site) || (before && idOf(before.site) !== site)) invalid('请核对档案所属站点。')
  if (next.entryKind != null && next.entryKind !== 'service' && next.entryKind !== 'product') {
    invalid('请选择产品或服务。')
  }
  if (!validDisplayOrder(next.catalogueOrder) || !validDisplayOrder(next.featuredOrder)) {
    invalid('目录顺序和首页精选顺序请填写非负整数或留空。')
  }
  if (next.cataloguePhotoOnly != null && typeof next.cataloguePhotoOnly !== 'boolean') {
    invalid('请核对产品的原图展示选项。')
  }
  const verifyPhoto = usesCataloguePhoto(next) && next._status !== 'draft'
  if (!before) {
    data.entryKind = next.entryKind ?? 'product'
    if (data.entryKind === 'service') data.sdsAvailable = false
  }
  const category = idOf(next.category)
  if (next.category != null) {
    await requireCategory(req, site, category, category !== idOf(before?.category) || !!req.context.isRestoringVersion)
  }
  for (const field of axes) {
    const n = next[field]
    if (n != null && (!Number.isFinite(n) || n < 0 || n > 1)) invalid('图片焦点请填写 0 到 1 之间的数。')
  }
  const id = idOf(next.image)
  const previous = idOf(before?.image)
  if (next.image == null) {
    if (verifyPhoto) invalid('仅有名称与原图的产品须选择本站已授权的展示图后再发布。')
    if (previous != null || next.imageRevision != null) data.imageRevision = null
    if (previous != null) for (const field of axes) data[field] = null
    return data
  }
  if (!positiveId(id)) invalid('请选择本站图片。')
  const supplied = next.imageRevision ?? null
  const prior = before?.imageRevision ?? null
  // A translation or a delivery-only save must not silently re-authorize an
  // expired placement or pin an unversioned legacy image to a different file.
  const unchanged = previous === id && supplied === prior &&
    axes.every(field => (next[field] ?? null) === (before?.[field] ?? null))
  if (unchanged && !req.context.isRestoringVersion && !verifyPhoto) return data
  const revision = await imageVersion(req, site, id, verifyPhoto)
  const legacyRestore = req.context.isRestoringVersion && supplied == null
  if (!revision || (verifyPhoto && legacyRestore) || (supplied != null && supplied !== revision) ||
      (!legacyRestore && previous === id && prior != null && supplied == null)) {
    invalid('图片已更改或不可用，请重新选择本站已授权图片，或移除展示图。')
  }
  data.imageRevision = legacyRestore ? null : revision
  return data
}

type CategoryRow = {
  id: number; parentId: number | null; slug: string; code: string | null
  locale: string | null; name: string | null; aliases: string | null
}

// Folding is for comparison only. Never replace a stored code or display name.
function key(value: string) { return value.normalize('NFKC').trim().toLowerCase() }
function aliasText(value: string | null) {
  return (value ?? '').replaceAll('\r', ',').replaceAll('\n', ',').replaceAll('，', ',')
}
function labels(name: string | null, aliases: string | null) {
  return [name ?? '', ...aliasText(aliases).split(',')].map(key).filter(Boolean)
}
function translation(value: unknown, locale: string, active: string, previous?: string | null) {
  const text = value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)[locale] : locale === active ? value : undefined
  if (text === undefined) return previous ?? null
  if (text !== null && typeof text !== 'string') invalid('请核对分类名称和检索别名。')
  return text
}

export const guardCatalogCategory: CollectionBeforeChangeHook = async ({ req, data, originalDoc, operation }) => {
  const before = operation === 'update' ? originalDoc : undefined
  const next = { ...before, ...data }
  const site = idOf(next.site)
  const id = before?.id
  if (!positiveId(site) || (before && idOf(before.site) !== site)) invalid('不能改变分类所属站点。')
  const parent = next.parentId == null ? null : idOf(next.parentId)
  if (parent !== null && !positiveId(parent)) invalid('请选择本站可用的上级分类。')
  if (parent !== null) await requireCategory(req, site, parent, parent !== idOf(before?.parentId))
  if (!before && !readableSegment(next.slug)) invalid('请填写有效的分类标识。')
  if (!before && key(next.slug) === 'all') invalid('all 用于显示全部分类，请更换分类标识。')
  if (before && next.slug !== before.slug) invalid('请保留原分类标识。调整归类只需更改上级分类。')
  if (next.code != null && typeof next.code !== 'string') invalid('请核对分类编码。')
  const rows = await (await database(req)).all<CategoryRow>(sql`
    SELECT c.id, c.parent_id_id AS parentId, c.slug, c.code, t._locale AS locale, t.name, t.aliases
    FROM product_categories c LEFT JOIN product_categories_locales t ON t._parent_id=c.id
    WHERE c.site_id=${site}`)
  const parents = new Map(rows.map(row => [row.id, row.parentId]))
  const seen = new Set<number>()
  for (let p = parent; p != null; p = parents.get(p) ?? null) {
    if (p === id || seen.has(p) || !parents.has(p)) invalid('上级分类不能是本分类或其下级，请重新选择。')
    seen.add(p)
  }
  const others = rows.filter(row => row.id !== id)
  if (!before && others.some(row => key(row.slug) === key(next.slug))) invalid('本站已使用该分类标识。')
  const code = key(next.code ?? '')
  if (code && next.code !== before?.code && others.some(row => key(row.code ?? '') === code)) {
    invalid('本站已使用该分类编码。')
  }
  for (const locale of ['zh', 'en']) {
    const current = rows.find(row => row.id === id && row.locale === locale)
    const name = translation(next.name, locale, req.locale ?? 'zh', current?.name)
    const aliases = translation(next.aliases, locale, req.locale ?? 'zh', current?.aliases)
    if (!name && !aliases && !current) continue
    if (current && current.name === name && current.aliases === aliases && current.parentId === parent) continue
    if (!name || !key(name) || hasAsciiControl(name) || hasAsciiControl(aliasText(aliases))) {
      invalid('请核对分类名称和检索别名。')
    }
    const terms = labels(name, aliases)
    const used = new Set(terms)
    if (terms.length !== used.size || others.some(row => row.parentId === parent && row.locale === locale &&
        labels(row.name, row.aliases).some(term => used.has(term)))) {
      invalid('同级分类的名称和别名不能重复，请核对各语言的名称。')
    }
  }
  return data
}

type Impact = { children: number; entries: number; entryVersions: number; blocks: number; blockVersions: number }

// The two product foreign keys use ON DELETE SET NULL. Even a historical
// reference would be rewritten by a delete, so include it in the decision.
async function impact(req: PayloadRequest, id: number, site?: number) {
  const db = await database(req, site != null)
  const owner = site == null ? sql`` : sql`AND site_id=${site}`
  const versionOwner = site == null ? sql`` : sql`AND version_site_id=${site}`
  const matches = sql`CASE WHEN json_valid(b.catalog_view) THEN json_extract(b.catalog_view,'$.categoryId') END=${id}`
  return firstRow<Impact>(db, sql`SELECT
    (SELECT COUNT(*) FROM product_categories WHERE parent_id_id=${id} ${owner}) AS children,
    (SELECT COUNT(*) FROM products WHERE category_id=${id} ${owner}) AS entries,
    (SELECT COUNT(*) FROM _products_v WHERE version_category_id=${id} ${versionOwner}) AS entryVersions,
    (SELECT COUNT(*) FROM pages_blocks_content_list b JOIN pages p ON p.id=b._parent_id
      WHERE ${matches} ${owner}) AS blocks,
    (SELECT COUNT(*) FROM _pages_v_blocks_content_list b JOIN _pages_v v ON v.id=b._parent_id
      WHERE ${matches} ${versionOwner}) AS blockVersions`)
}

export const categoryImpact: FieldHook = async ({ req, data, findMany, currentDepth }) => {
  if (!req.user || findMany || (currentDepth ?? 1) > 1) return null
  const site = idOf(data?.site)
  const id = data?.id
  if (!positiveId(site) || !positiveId(id)) return null
  const actor = await currentAccount(req)
  if (!can(actor, 'edit', site, 'product-categories', id)) return null
  const versions = (resource: 'products' | 'pages') => can(actor, 'edit', site, resource) ||
    can(actor, 'publish', site, resource) || can(actor, 'restore', site, resource)
  if (!can(actor, 'read', site, 'product-categories') || !versions('products') || !versions('pages')) {
    return '请由有权查阅本站分类、档案和页面版本的维护人核对影响。'
  }
  const counts = await impact(req, id, site)
  if (!counts) return null
  return `下级分类 ${counts.children} 个，档案 ${counts.entries} 条，页面区段 ${counts.blocks} 处。` +
    `另有档案版本 ${counts.entryVersions} 条、页面版本中的区段 ${counts.blockVersions} 处。`
}

export const guardCategoryRemoval: CollectionBeforeDeleteHook = async ({ req, id }) => {
  const category = idOf(id)
  if (!positiveId(category)) invalid('请核对分类。')
  const counts = await impact(req, category)
  if (!counts || Object.values(counts).some(count => count !== 0)) {
    throw new APIError('该分类仍有关联，请先核对下级分类、档案、页面及保留的版本。', 409)
  }
}
