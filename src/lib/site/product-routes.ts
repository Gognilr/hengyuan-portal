import { decodeRoutePath, readableSegment, validSlug } from './routes'
import { validFormKey } from '../trust/document-policy'

/** Stored product identifiers are single, original segments. Only new writes
 * use validSlug. A collision key must never become a lookup key. */
export function productPath(value: unknown): string | undefined {
  return readableSegment(value) ? '/products/' + encodeURIComponent(value) : undefined
}

/** Next's App Page param may be escaped by getDynamicParam. Unwrap only
 * that boundary, never an already decoded record, API key or route object.
 * decodeRoutePath rejects separators, dot segments and residual escapes. */
export function productPageParam(value: unknown): string | undefined {
  if (readableSegment(value)) return value
  if (typeof value !== 'string' || !value.includes('%') || value.includes('/')) return
  return decodeRoutePath('/' + value)?.slice(1)
}

/** Add only a published form key to a generated product URL. A missing
 * key addresses the original product, never the first form in its array. */
export function productFormHref(href: string, formKey?: string) {
  if (formKey === undefined) return href
  if (!validFormKey(formKey)) return ''
  return href + (href.includes('?') ? '&' : '?') + 'form=' + formKey
}

/** Check a generated relationship link, including its language and exact
 * route shape, without extending the rules for ordinary or application pages. */
export function productLinkRoot(href: string, locale: 'zh' | 'en', formKey?: string) {
  const [blank, sites, site, products, segment, ...rest] = href.split('?')[0].split('/')
  if (blank !== '' || sites !== 'sites' || !validSlug(site) || products !== 'products' || rest.length) return
  const path = productPath(productPageParam(segment))
  const root = '/sites/' + site
  if (path && href === productFormHref(root + path + (locale === 'en' ? '?lang=en' : ''),formKey)) return root
}

type ProductIdentity = { id: number | string; site?: unknown; slug?: unknown; _status?: unknown }

/** Apply to the complete published set (or all owners of the requested
 * spellings) before filtering on translation, search terms or category.
 * Equivalent historical spellings are distinct. Exact duplicates are not
 * addressable, even when just one row happens to match a filter. */
export function addressableProducts<T extends ProductIdentity>(rows: readonly T[], siteId: number | string) {
  const ids = new Set<string>(), slugs = new Set<string>()
  const duplicateIds = new Set<string>(), duplicateSlugs = new Set<string>()
  const candidates = rows.filter(row => {
    const owner = typeof row.site === 'object' && row.site && 'id' in row.site ? row.site.id : row.site
    if (String(owner) !== String(siteId) || row._status !== 'published' || !readableSegment(row.slug)) return false
    const id = String(row.id)
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) return false
    if (ids.has(id)) duplicateIds.add(id)
    if (slugs.has(row.slug)) duplicateSlugs.add(row.slug)
    ids.add(id)
    slugs.add(row.slug)
    return true
  })
  return candidates.filter(row => !duplicateIds.has(String(row.id)) && !duplicateSlugs.has(String(row.slug)))
}
