import { cache } from 'react'
import type { Payload } from 'payload'
import type { Site } from '../../payload-types'
import type { Locale } from '../design/public-model'
import { productFormHref } from '../site/product-routes'
import { decodeRoutePath, encodeRouteSlug, isDedicated, validSlug } from '../site/routes'
import { publicIndex, type IndexEntry } from './projection'
import { discoverySettings, includedEntries } from './settings'

type IndexSite = Pick<Site,'id'|'slug'|'_status'|'siteStatus'|'updatedAt'>
type Entries = ReadonlyMap<string,IndexEntry>

export function entryHref(slug: string, path: string, lang: Locale, form?: string) {
  return productFormHref('/sites/' + encodeURIComponent(slug) + path + (lang === 'en' ? '?lang=en' : ''),form)
}

// Share the current anonymous projection only for the duration of a request.
// Internal search being switched off has no bearing on public indexing.
export const indexable = cache(async (payload: Payload, site: IndexSite, lang: Locale, route?: string) => {
  const entries = new Map<string,IndexEntry>()
  if (!validSlug(site.slug) || site.siteStatus !== 'active' || site._status !== 'published') {
    return { entries, description:'' }
  }
  // A single page should not have to read the body of every article and
  // document in both languages. The map requests the complete projection.
  let focus: Exclude<IndexEntry['kind'],'home'> | undefined
  let slug: string | undefined
  if (route !== undefined) {
    slug = route === '' ? 'home' : decodeRoutePath(route)?.slice(1)
    if (!slug) return { entries, description:'' }
    if (!isDedicated(slug)) focus = 'page'
    else {
      const [section,detail] = slug.split('/')
      focus = detail ? (section === 'news' ? 'post' : 'product') : 'section'
      slug = detail ?? section
    }
  }
  const [rows,settings] = await Promise.all([
    publicIndex(payload,site,lang,undefined,focus,slug),discoverySettings(payload,site.id,lang),
  ])
  const ambiguous = new Set<string>()
  const root = '/sites/' + site.slug
  for (const row of includedEntries(rows,settings.excluded)) {
    if (ambiguous.has(row.href)) continue
    const [path,query] = row.href.split('?')
    const local = path === root ? '' : path.startsWith(root + '/') ? decodeRoutePath(path.slice(root.length)) : null
    if (local === null || (row.kind === 'home') !== (local === '')) continue
    const form = row.kind === 'product' ? new URLSearchParams(query).get('form') ?? undefined : undefined
    if (row.href !== entryHref(site.slug,encodeRouteSlug(local),lang,form)) continue
    if (entries.has(row.href)) {
      entries.delete(row.href)
      ambiguous.add(row.href)
    } else entries.set(row.href,row)
  }
  return { entries, description:settings.description }
})

// Match the same record and form, never an untranslated section or a record
// that happens to have a similar title. Both languages include themselves.
export function languageLinks(origin: string, entry: IndexEntry, zh: Entries, en: Entries) {
  const [path,query] = entry.href.split('?')
  const form = new URLSearchParams(query).get('form') ?? undefined
  const chinese = productFormHref(path,form)
  const english = productFormHref(path + '?lang=en',form)
  const same = (row?: IndexEntry) => row?.kind === entry.kind && row.id === entry.id &&
    (entry.kind === 'section' || row.updatedAt === entry.updatedAt)
  if (same(zh.get(chinese)) && same(en.get(english))) {
    return { 'zh-CN':origin + chinese, en:origin + english }
  }
}
