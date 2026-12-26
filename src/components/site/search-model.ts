import { hasAsciiControl } from '../../lib/ascii-controls'
import { productLinkRoot } from '../../lib/site/product-routes'
import type { Locale } from '../../lib/design/public-model'
import { record, words } from '../../lib/design/text'
import { isPublicPath } from './links'

export type SearchHit = { type: 'product' | 'post' | 'page'; title: string; subtitle: string; href: string; badge: string }

export function validSearchScope(scope: unknown): scope is string {
  return typeof scope === 'string' && scope.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(scope)
}

export function searchRequest(scope: string, lang: Locale, raw: string) {
  const q = raw.trim()
  if (!validSearchScope(scope) || !q || q.length > 120 || hasAsciiControl(q)) return undefined
  return '/api/search?' + new URLSearchParams({ site: scope, lang, q })
}

/** This only validates display input. The endpoint remains the source of site, record and module authorization. */
export function searchResults(scope: string, lang: Locale, value: unknown): SearchHit[] | undefined {
  if (!validSearchScope(scope)) return undefined
  const raw = record(value)?.results
  if (!Array.isArray(raw)) return undefined
  const base = '/sites/' + scope + '/'
  const seen = new Set<string>()
  const counts = { product: 0, post: 0, page: 0 }
  const output: SearchHit[] = []
  for (const entry of raw) {
    const row = record(entry)
    const type = row?.type
    const href = row?.href
    const title = words(row?.title)
    if (!title || (type !== 'product' && type !== 'post' && type !== 'page') ||
        counts[type] >= 8 || !isPublicPath(href) || !href.startsWith(base) || seen.has(href)) continue
    const url = new URL(href, 'https://portal.invalid')
    const form = url.searchParams.get('form')
    if (url.hash || (type === 'product' && form !== null
      ? productLinkRoot(href,lang,form) !== '/sites/' + scope
      : lang === 'en' ? url.searchParams.size !== 1 || url.searchParams.get('lang') !== 'en' :
        url.searchParams.size !== 0)) continue
    const path = url.pathname.slice(base.length)
    if (type === 'product' ? !/^products\/[^/]+$/.test(path) :
      type === 'post' ? !/^news\/[^/]+$/.test(path) :
        !/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){0,3}$/.test(path)) continue
    seen.add(href)
    counts[type]++
    const subtitle = words(row?.subtitle)
    output.push({ type, title, href, badge: words(row?.badge),
      subtitle: subtitle.startsWith(base) || subtitle === '·' ? '' : subtitle })
    if (output.length === 24) break
  }
  return output
}
