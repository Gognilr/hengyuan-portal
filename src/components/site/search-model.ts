import type { CarbonMethod } from '../../lib/site/carbon-methods'
import { validGradeCode } from '../../lib/site/materials/grade-matrix'
import { hasAsciiControl } from '../../lib/ascii-controls'
import { photoFileType, photoTypes, validPhotoText } from '../../lib/builder/editorial-image'
import { productLinkRoot } from '../../lib/site/product-routes'
import { dedicated, encodeRouteSlug, readablePageSlug } from '../../lib/site/routes'
import { redirectPath } from '../../lib/discovery/seo-path'
import type { Locale } from '../../lib/design/public-model'
import { record, words } from '../../lib/design/text'
import { isPublicPath } from './links'

export type SearchHit = {
  type:'product' | 'post' | 'page'; title:string; subtitle:string; href:string; badge:string
  image?:{src:string;alt:string}
  method?:CarbonMethod
}
export const searchTypes = ['product','post','page'] as const
export type SearchFilter = 'all' | SearchHit['type']
export const searchPageSize = 8
export const materialGroups = ['all','product','technical','other'] as const
export type MaterialGroup = typeof materialGroups[number]
export type SearchPage = {results:SearchHit[];page:number;total:number;types:SearchHit['type'][]
  counts?:Record<MaterialGroup,number>}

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

// No preview grants, arbitrary local paths or query strings in a search hit.
// Provenance and publication are checked by the server before projection.
export function searchThumbnail(value:unknown, type:SearchHit['type']) {
  const row = record(value)
  const src = row?.src, alt = row?.alt
  if (!isPublicPath(src) || !validPhotoText(alt,160) || /[?#]/.test(src)) return
  if (type === 'post' && /^\/qianyu\/group-d\/G-M(?:(?:18|31|32|34|36)-r14\.jpg|3[035]-r14\.svg)$/.test(src)) return {src,alt}
  if (type === 'page' && (/^\/qianyu\/group-d\/G-M(?:0[1-9]|[1-3]\d|4[0-6])-r14\.(?:jpg|png|svg)$/.test(src) ||
    src === '/qianyu/brands/carbon-csample-10-r14.jpg' || src === '/qianyu/brands/group-globe-r14.png')) return {src,alt}
  const prefix = '/api/media/file/'
  if (!src.startsWith(prefix)) return
  try {
    const filename = decodeURIComponent(src.slice(prefix.length))
    if (src === prefix + encodeURIComponent(filename) && photoTypes.some(mime => photoFileType(filename,mime))) return {src,alt}
  } catch { return }
}

/** This only validates display input. The endpoint remains the source of site, record and module authorization. */
function methodHit(value:unknown):CarbonMethod|undefined {
  const item = record(value)
  if (!item || !validGradeCode(item.sheet) || !validGradeCode(item.id) || !validGradeCode(item.row) ||
      !Array.isArray(item.values) || !item.values.length || item.values.length>2) return
  const {sheet,id,row} = item
  const values:CarbonMethod['values'] = []
  for (const raw of item.values) {
    const cell = record(raw)
    if (!cell || !validGradeCode(cell.id) || typeof cell.raw!=='string' || typeof cell.label!=='string' ||
        typeof cell.unit!=='string' || typeof cell.pending!=='boolean' || values.some(v=>v.id===cell.id)) return
    values.push({id:cell.id,label:cell.label,raw:cell.raw,unit:cell.unit,pending:cell.pending})
  }
  const {title,revision,name,code,version,scope,specimen,condition} = item
  if (typeof title!=='string' || typeof revision!=='string' || typeof name!=='string' || typeof code!=='string' ||
      typeof version!=='string' || typeof scope!=='string' || typeof specimen!=='string' || typeof condition!=='string') return
  return {sheet,id,row,title,revision,name,code,version,scope,specimen,condition,values}
}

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
    const image = searchThumbnail(row?.image,type)
    const method = type==='product' && form===null ? methodHit(row?.method) : undefined
    output.push({ type, title, href, badge: words(row?.badge), ...(image && {image}), ...(method && {method}),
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
  const counts = record(row.counts)
  if (counts && materialGroups.every(key=>Number.isSafeInteger(counts[key]) && Number(counts[key])>=0) &&
      counts.all===Number(counts.product)+Number(counts.technical)+Number(counts.other)) {
    return {results,total,page,types:row.types,counts:{all:Number(counts.all),product:Number(counts.product),
      technical:Number(counts.technical),other:Number(counts.other)}}
  }
  return {results,total,page,types:row.types}
}
