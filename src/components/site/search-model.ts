import { hasAsciiControl } from '../../lib/ascii-controls'
import { productLinkRoot } from '../../lib/site/product-routes'
import { dedicated, encodeRouteSlug, readablePageSlug } from '../../lib/site/routes'
import { redirectPath } from '../../lib/discovery/seo-path'
import type { Locale } from '../../lib/design/public-model'
import { record, words } from '../../lib/design/text'
import { isPublicPath } from './links'

export type SearchHit = { type: 'product' | 'post' | 'page'; title: string; subtitle: string; href: string; badge: string }
export const searchTypes = ['product','post','page'] as const
export type SearchFilter = 'all' | SearchHit['type']
export const searchPageSize = 8
export type SearchPage = {results:SearchHit[];page:number;total:number;types:SearchHit['type'][]}

export function validSearchScope(scope: unknown): scope is string {
  return typeof scope === 'string' && scope.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(scope)
}

export function searchInput(scope:unknown,lang:unknown,raw:unknown) {
  if (!validSearchScope(scope) || (lang !== 'zh' && lang !== 'en') || typeof raw !== 'string' ||
      !raw.trim() || raw.trim().length > 120 || hasAsciiControl(raw) || /[\p{Cs}\p{Bidi_Control}]/u.test(raw)) return
  return {site:scope,lang,q:raw.trim()} as const
}

// Existing consumers can still build an explicit GET. The dialog uses only
// POST so typing and filtering never put a query into a request URL.
export function searchRequest(scope:string,lang:Locale,raw:string) {
  const input = searchInput(scope,lang,raw)
  return input && '/api/search?' + new URLSearchParams(input)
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
        counts[type] >= searchPageSize || !isPublicPath(href) || !href.startsWith(base) || seen.has(href)) continue
    const url = new URL(href, 'https://portal.invalid')
    const form = url.searchParams.get('form')
    if (url.hash || (type === 'product' && form !== null
      ? !redirectPath('/products/' + form,false) || productLinkRoot(href,lang,form) !== '/sites/' + scope
      : lang === 'en' ? url.searchParams.size !== 1 || url.searchParams.get('lang') !== 'en' :
        url.searchParams.size !== 0)) continue
    const path = redirectPath('/' + url.pathname.slice(base.length),false)?.slice(1)
    if (!path || url.pathname !== base + encodeRouteSlug(path)) continue
    if (type === 'product' ? !/^products\/[^/]+$/.test(path) :
      type === 'post' ? !/^news\/[^/]+$/.test(path) :
        !Object.hasOwn(dedicated,path) && !readablePageSlug(path,false)) continue
    seen.add(href)
    counts[type]++
    const subtitle = words(row?.subtitle)
    output.push({ type, title, href, badge: words(row?.badge),
      subtitle: subtitle.startsWith(base) || subtitle === '·' ? '' : subtitle })
    if (output.length === 24) break
  }
  return output
}

export function searchPage(scope:string,lang:Locale,value:unknown):SearchPage | undefined {
  const row = record(value)
  const results = searchResults(scope,lang,value)
  if (!row || !results || !Array.isArray(row.results) || results.length !== row.results.length ||
      !Array.isArray(row.types) || !row.types.every(type => searchTypes.includes(type))) return
  const {total,page} = row
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0 ||
      typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1 ||
      page > Math.max(1,Math.ceil(total/searchPageSize)) ||
      results.length !== Math.min(searchPageSize,total-(page-1)*searchPageSize)) return
  return {results,total,page,types:row.types}
}
