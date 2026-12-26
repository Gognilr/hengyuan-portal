import { hasAsciiControl } from '../ascii-controls'
import { productPath } from './product-routes'

/** E9 read-side contracts. Server callers supply freshly read, anonymous,
 * access-filtered snapshots in the requested locale (no fallback), never
 * request JSON, draft previews, editor data or a cached approval. */
export type E9Locale = 'zh' | 'en'

export type E9Site = Readonly<{
  id: unknown
  slug: unknown
  _status?: unknown
  siteStatus?: unknown
  enabledModules?: Readonly<{ products?: unknown; bilingual?: unknown }> | null
}>

type PublishedInput = Readonly<{ id: unknown; site: unknown; slug: unknown; _status?: unknown }>
export type PublishedApplicationInput = PublishedInput & Readonly<{
  title?: unknown
  featureKind?: unknown
  relatedProducts?: unknown
}>

export type PublishedProductInput = PublishedInput & Readonly<{
  name?: unknown
  updatedAt?: unknown
  supplyState?: unknown
}>

export type SupplyState = 'available' | 'research' | 'illustrative' | 'unverified'

/** Optional read model from a future approved source, not a new table or grant.
 * The consumer must resolve and validate the live approval before passing it in. */
export type VerifiedSupplyInput = Readonly<{
  status: 'approved'
  siteId: number
  productId: number
  productVersion: string
  state: SupplyState
  evidenceId: string
}>

type Link = Readonly<{ id: number; title: string; href: string }>
type ProductLink = Link & Readonly<{ supplyState: SupplyState }>

export function e9Id(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value
  if (typeof value === 'string' && /^[1-9][0-9]*$/.test(value)) {
    const n = Number(value)
    if (Number.isSafeInteger(n) && String(n) === value) return n
  }
}

function relatedId(value: unknown) {
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.hasOwn(value, 'id')) {
    return e9Id((value as { id: unknown }).id)
  }
  return e9Id(value)
}

export function e9Slug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 48 && !/\s/.test(value) &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}

export function e9Text(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string' || value.length > max * 2 || hasAsciiControl(value, 'TAB+LF')) return
  const text = value.trim()
  if (text && Array.from(text).length <= max) return text
}

export function e9Scope(site: E9Site, locale: E9Locale) {
  const siteId = e9Id(site.id)
  if (!siteId || site._status !== 'published' || site.siteStatus !== 'active' || !e9Slug(site.slug) ||
      (locale !== 'zh' && (locale !== 'en' || site.enabledModules?.bilingual !== true))) return
  const root = '/sites/' + site.slug
  return {
    siteId,
    productsEnabled: site.enabledModules?.products === true,
    // Only callers with fixed, validated route shapes can construct a route.
    href: (path: string) => root + path + (locale === 'en' ? '?lang=en' : ''),
  }
}

function samePublicSite(row: PublishedInput, siteId: number) {
  // Site comes from the depth-zero row; never accept a partially populated site.
  return row._status === 'published' && e9Id(row.site) === siteId
}

function applicationPath(value: unknown) {
  if (typeof value !== 'string') return
  const parts = value.split('/')
  if (parts.length === 2 && parts[0] === 'applications' && e9Slug(parts[1])) return '/' + value
}

function reviewedSupply(product: PublishedProductInput, siteId: number, id: number, review?: VerifiedSupplyInput): SupplyState {
  const state = product.supplyState
  if (state !== 'available' && state !== 'research' && state !== 'illustrative') return 'unverified'
  if (!review || review.status !== 'approved' || review.state !== state || review.siteId !== siteId ||
      review.productId !== id || !e9Text(review.evidenceId, 256) ||
      !e9Text(product.updatedAt, 128) || product.updatedAt !== review.productVersion) return 'unverified'
  return state
}

export function supplyLabel(state: SupplyState, locale: E9Locale) {
  const labels = {
    zh: { available: '可供应（已核实）', research: '研发中', illustrative: '示意资料', unverified: '供应状态待核实' },
    en: { available: 'Available (verified)', research: 'In development', illustrative: 'Illustrative only', unverified: 'Availability unverified' },
  } as const
  return labels[locale][state]
}

/** Discard ambiguous IDs AND paths instead of choosing a record by order. Count
 * collisions even when the conflicting row has no translation in this locale. */
function unique<T extends PublishedInput>(rows: readonly T[], siteId: number, pathOf: (slug: unknown) => string | undefined) {
  const ids = new Map<number, number>()
  const paths = new Map<string, number>()
  const candidates: { id: number; path: string; row: T }[] = []
  for (const row of rows) {
    if (!samePublicSite(row, siteId)) continue
    const id = e9Id(row.id)
    const path = pathOf(row.slug)
    if (id) ids.set(id, (ids.get(id) ?? 0) + 1)
    if (path) paths.set(path, (paths.get(path) ?? 0) + 1)
    if (id && path) candidates.push({ id, path, row })
  }
  return candidates.filter(({ id, path }) => ids.get(id) === 1 && paths.get(path) === 1)
    .sort((a, b) => a.id - b.id)
}

/** The only relationship source is Pages.relatedProducts. Never use a product
 * application label, title, series code, slug similarity, or the reciprocal map
 * as the source of truth. Keep the application even when all links disappear. */
export function projectApplications(input: {
  site: E9Site
  locale: E9Locale
  pages: readonly PublishedApplicationInput[]
  products: readonly PublishedProductInput[]
  verifiedSupply?: ReadonlyMap<number, VerifiedSupplyInput>
}) {
  const applications: (Link & Readonly<{ products: readonly ProductLink[] }>)[] = []
  const products: (ProductLink & Readonly<{ applications: readonly Link[] }>)[] = []
  const scope = e9Scope(input.site, input.locale)
  if (!scope) return { applications, products }

  const productIndex = new Map<number, ProductLink>()
  if (scope.productsEnabled) for (const { id, row, path } of unique(input.products, scope.siteId, productPath)) {
    const title = e9Text(row.name, 256)
    if (!title) continue
    productIndex.set(id, { id, title, href: scope.href(path),
      supplyState: reviewedSupply(row, scope.siteId, id, input.verifiedSupply?.get(id)) })
  }

  const backLinks = new Map<number, Link[]>()
  for (const { id, row, path } of unique(input.pages, scope.siteId, applicationPath)) {
    if (row.featureKind !== 'application') continue
    const title = e9Text(row.title, 256)
    if (!title) continue
    const entry: Link = { id, title, href: scope.href(path) }
    const links: ProductLink[] = []
    const seen = new Set<number>()
    if (scope.productsEnabled && Array.isArray(row.relatedProducts)) for (const ref of row.relatedProducts) {
      const product = productIndex.get(relatedId(ref) ?? 0)
      if (!product || seen.has(product.id)) continue
      seen.add(product.id)
      links.push(product)
      const related = backLinks.get(product.id) ?? []
      related.push(entry)
      backLinks.set(product.id, related)
    }
    applications.push({ ...entry, products: links })
  }
  for (const row of productIndex.values()) products.push({ ...row, applications: backLinks.get(row.id) ?? [] })
  return { applications, products }
}
