import { hasAsciiControl } from '../ascii-controls'
import { formLimit } from '../builder/delivery-contract'
import { validFormKey } from '../trust/document-policy'
import { productFormHref, productPath } from './product-routes'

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
  pageHero?: { summary?: unknown } | null
  applicationBody?: unknown
  applicationForms?: unknown
  isHome?: unknown
  featureKind?: unknown
  relatedProducts?: unknown
}>

export type PublishedProductInput = PublishedInput & Readonly<{
  name?: unknown
  entryKind?: unknown
  updatedAt?: unknown
  supplyState?: unknown
  forms?: unknown
}>

export type SupplyState = 'available' | 'research' | 'illustrative' | 'unverified'

/** Historical approval input. It can only describe the original product. */
export type VerifiedSupplyInput = Readonly<{
  status: 'approved'
  siteId: number
  productId: number
  productVersion: string
  state: SupplyState
  evidenceId: string
}>

type Link = Readonly<{ id: number; title: string; href: string; summary?: string }>
type ProductLink = Link & Readonly<{ supplyState: SupplyState; service?: true; formKey?: string; productName?: string }>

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

// Count keys before checking translations. A translation on just one of two
// conflicting rows must not make that form addressable.
export function publicFormNames(forms: unknown) {
  const result = new Map<string,string>()
  if (!Array.isArray(forms) || forms.length > formLimit) return result
  const seen = new Set<string>()
  for (const form of forms) {
    if (!validFormKey(form?.key)) continue
    const name = e9Text(form.name,120)
    if (seen.has(form.key)) result.delete(form.key)
    else if (name) result.set(form.key,name)
    seen.add(form.key)
  }
  return result
}

// An invalid selector must never widen the link to a product. Keep the
// requested keys even when their targets have disappeared from the index.
function formRestrictions(raw: unknown) {
  const byProduct = new Map<number,Set<string>>()
  if (raw == null) return byProduct
  if (!Array.isArray(raw)) return
  for (const row of raw) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).length !== 2 ||
        !Number.isSafeInteger(row.productId) || row.productId < 1 || !validFormKey(row.formKey)) return
    const keys = byProduct.get(row.productId) ?? new Set<string>()
    keys.add(row.formKey)
    byProduct.set(row.productId,keys)
  }
  return byProduct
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
  /** Fresh, server-only result of publicSupply for these exact product versions. */
  supply?: ReadonlyMap<string, SupplyState>
}) {
  const applications: (Link & Readonly<{ products: readonly ProductLink[]; body?: string }>)[] = []
  const products: (ProductLink & Readonly<{ applications: readonly Link[] }>)[] = []
  const scope = e9Scope(input.site, input.locale)
  if (!scope) return { applications, products }

  const productIndex = new Map<string, ProductLink>()
  if (scope.productsEnabled) for (const { id, row, path } of unique(input.products, scope.siteId, productPath)) {
    const title = e9Text(row.name, 256)
    if (!title) continue
    const href = scope.href(path)
    const key = id + '/'
    if (row.entryKind === 'service') {
      productIndex.set(key,{id,title,href,service:true,supplyState:'unverified'})
      continue
    }
    productIndex.set(key, { id, title, href,
      supplyState: input.supply ? input.supply.get(key) ?? 'unverified'
        : reviewedSupply(row, scope.siteId, id, input.verifiedSupply?.get(id)) })
    for (const [formKey,name] of publicFormNames(row.forms)) {
      productIndex.set(key + formKey, {id,formKey,title:name,productName:title,href:productFormHref(href,formKey),
        supplyState:input.supply?.get(key + formKey) ?? 'unverified'})
    }
  }

  const backLinks = new Map<string, Link[]>()
  for (const { id, row, path } of unique(input.pages, scope.siteId, applicationPath)) {
    if (row.featureKind !== 'application' || row.isHome) continue
    const title = e9Text(row.title, 256)
    if (!title) continue
    const summary = e9Text(row.pageHero?.summary,2000)
    const body = e9Text(row.applicationBody,6000)
    const entry: Link = { id, title, href: scope.href(path), ...(summary && {summary}) }
    const links: ProductLink[] = []
    const seen = new Set<number>()
    const forms = formRestrictions(row.applicationForms)
    if (scope.productsEnabled && forms && Array.isArray(row.relatedProducts)) for (const ref of row.relatedProducts) {
      const productId = relatedId(ref)
      if (!productId || seen.has(productId)) continue
      seen.add(productId)
      for (const formKey of forms.get(productId) ?? ['']) {
        const key = productId + '/' + formKey
        const product = productIndex.get(key)
        if (!product) continue
        links.push(product)
        const related = backLinks.get(key) ?? []
        related.push(entry)
        backLinks.set(key, related)
      }
    }
    applications.push({ ...entry, products: links, ...(body && {body}) })
  }
  for (const [key,row] of productIndex) products.push({ ...row, applications: backLinks.get(key) ?? [] })
  return { applications, products }
}
