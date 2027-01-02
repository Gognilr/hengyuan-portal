import { hasAsciiControl } from '../../lib/ascii-controls'
import type { Locale, PortalDirectory } from '../../lib/design/public-model'

export type SearchParams = Record<string, string | string[] | undefined>
export type SiteRequest = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> }
export type ListingFilters = Partial<Record<'tab' | 'category' | 'use' | 'app' | 'q' | 'year' | 'kind' | 'order' | 'process' | 'size', string>> & { grade?: readonly string[] }
type PageInfo = { page: number; totalPages: number; totalDocs: number }

/** Do not flatten incoming searchParams. The fields below are the only shareable state. */
export function field(value: unknown) {
  return typeof value === 'string' && value.length <= 128 && !hasAsciiControl(value) ? value.trim() : ''
}

// A catalogue lookup is independent of the site-wide search switch. Keep
// the same results and return path even for photo-only product details.
export function hasCatalogueLookup(sp:SearchParams) {
  return !!(field(sp.use) || field(sp.app) || field(sp.q))
}

export function listingHref(path: string, lang: Locale, filters: ListingFilters = {}, page = 1) {
  const query = new URLSearchParams()
  if (lang === 'en') query.set('lang', 'en')
  for (const key of ['tab', 'category', 'use', 'app', 'q', 'year', 'kind', 'order', 'process', 'size'] as const) {
    const value = field(filters[key])
    if (value) query.set(key, value)
  }
  const grades = [...new Set((filters.grade ?? []).map(field).filter(Boolean))].slice(0, 2)
  for (const grade of grades) query.append('grade', grade)
  if (Number.isSafeInteger(page) && page > 1) query.set('page', String(page))
  return path + (query.size ? '?' + query : '')
}

export function pagination({ page, totalPages, totalDocs }: PageInfo,
  lang: Locale, href: (value: number) => string): Omit<PortalDirectory, 'groups'> {
  const en = lang === 'en'
  const overflow = page > Math.max(totalPages, 1)
  return {
    total: totalDocs, page, pageCount: totalPages,
    previous: page > 1 && !overflow ? { label: en ? 'Previous' : '上一页', href: href(page - 1) } : undefined,
    next: page < totalPages ? { label: en ? 'Next' : '下一页', href: href(page + 1) } : undefined,
    first: overflow ? { label: en ? 'Back to the first page' : '回到第一页', href: href(1) } : undefined,
    empty: overflow ? (en ? 'This page is outside the current results.' : '当前页已超出结果范围。') : undefined,
  }
}

export { detailPath } from '../../lib/site/module-path'
