import { moduleEnabled, type Module } from '../../access/publicSite'
import { hasAsciiControl } from '../ascii-controls'

export const dedicated = {
  products: ['products','prices'], news: ['news','procurement'], careers: ['careers'],
  downloads: ['downloads'], certificates: ['certificates'], suppliers: ['suppliers'],
  support: ['selfService'], ir: ['investorRelations'],
} as const satisfies Record<string, readonly Module[]>

// Static Next routes and platform paths cannot be backed by Page documents.
// Industry entry points do use Pages, but an ordinary page or alias cannot
// acquire their names, even while the corresponding module is switched off.
const platformRoots = new Set(['home','admin','api','sites',...Object.keys(dedicated)])
const industryRoots = new Set(['journal','applications','research','procurement','tour','members'])
export const reservedRoots = new Set([...platformRoots, ...industryRoots])

export function validSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}

const fold = (part: string) => part.normalize('NFKC').toLowerCase()

/** Already-decoded framework parameters and original database segments.
 * Never decode these a second time, or let one segment create another. */
export function readableSegment(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false
  const part = fold(value)
  return part !== '.' && part !== '..' && !/[/\\?#%\p{Cc}\p{Cs}]/u.test(part)
}

/** Only stored URL paths may contain an encoded form. Invalid encoding,
 * decoded separators, and double escapes have no usable route identity. */
export function decodeRoutePath(path: string): string | null {
  if (path === '/') return '/'
  if (!path.startsWith('/')) return null
  try {
    const parts = path.slice(1).split('/').map(part => decodeURIComponent(part))
    return parts.every(readableSegment) ? '/' + parts.join('/') : null
  } catch { return null }
}

/** For collision checks only. Never look up a visitor's page by this key. */
export function routeCollisionKey(path: string): string {
  if (!path) return ''
  const decoded = decodeRoutePath(path.startsWith('/') ? path : '/' + path)
  return decoded ? fold(decoded) : ''
}

export function encodeRouteSlug(slug: string): string {
  return slug.split('/').map(encodeURIComponent).join('/')
}

export function readablePageSlug(value: unknown, isHome: boolean): value is string {
  if (isHome) return value === 'home'
  if (typeof value !== 'string') return false
  const parts = value.split('/')
  return parts.length <= 4 && parts.every(readableSegment) && !platformRoots.has(fold(parts[0]))
}

export function validPageSlug(value: unknown, isHome: boolean): value is string {
  if (isHome) return value === 'home'
  if (typeof value !== 'string') return false
  const parts = value.split('/')
  return parts.length <= 4 && parts.every(validSlug) && !reservedRoots.has(parts[0])
}

export function validOrdinarySlug(value: unknown): value is string {
  return validPageSlug(value,false)
}

// The carbon D landing page can occupy an ordinary page name. Keep other
// uses of the same slug independent of the procurement switch.
export function carbonProcurementPage(page:{slug?:unknown;layout?:unknown}) {
  return page.slug==='cooperation' && Array.isArray(page.layout) &&
    page.layout.some(block=>block?.blockType==='intro' && block.blockKey==='cd32-lead')
}

export function ruilaiProcurementPage(page:{slug?:unknown;layout?:unknown}) {
  return page.slug==='cooperation' && Array.isArray(page.layout) &&
    page.layout.some(block=>block?.blockType==='intro' && block.blockKey==='rd11-lead')
}

// An industry record can keep using its own native creation path. A title,
// generic feature role or disabled module does not reserve a business URL.
export function industryPagePath(value: unknown, page: { featureKind?: unknown; tourStops?: unknown; pageRole?:unknown }) {
  if (typeof value !== 'string') return false
  if (value === 'journal') return page.pageRole === 'feature' && page.featureKind == null
  if (value === 'tour') return Array.isArray(page.tourStops) && page.tourStops.length > 0
  const parts = value.split('/')
  return parts.length === 2 && validSlug(parts[1]) && (
    (parts[0] === 'journal' && page.featureKind === 'journalIssue') ||
    (parts[0] === 'applications' && page.featureKind === 'application') ||
    (parts[0] === 'research' && page.featureKind === 'research'))
}

export function specialPage(page: { slug?:unknown;pageRole?:unknown;featureKind?:unknown;tourStops?:unknown }) {
  if (page.pageRole !== 'feature' || !industryPagePath(page.slug,page)) return null
  if (page.slug === 'tour' && page.featureKind == null) return 'tour'
  if (page.featureKind === 'application' && typeof page.slug === 'string' && page.slug.startsWith('applications/')) return 'application'
  if (page.slug === 'journal' || page.featureKind === 'journalIssue') return 'journal'
  return null
}

export function readableAliasSlug(value: unknown): value is string {
  return readablePageSlug(value,false) && !industryRoots.has(fold(value.split('/')[0]))
}

export function isDedicated(path: string) {
  const parts = path.split('/')
  if (parts.length === 1) return Object.hasOwn(dedicated,path)
  return parts.length === 2 && (parts[0] === 'products' || parts[0] === 'news') && readableSegment(parts[1])
}

export function routeEnabled(site: Parameters<typeof moduleEnabled>[0], path: string) {
  if (path === '' || path === 'home') return true
  const [first, detail] = path.split('/')
  if (isDedicated(path)) {
    if (detail && first === 'products') return moduleEnabled(site,'products')
    // News and procurement share the list. Detail reads also check category.
    return dedicated[first as keyof typeof dedicated].some(key => moduleEnabled(site,key))
  }
  return readablePageSlug(path,false) && (fold(first) !== 'procurement' || moduleEnabled(site,'procurement'))
}

export function pageRouteEnabled(site: Parameters<typeof moduleEnabled>[0], value: unknown, home: boolean): value is string {
  return readablePageSlug(value,home) && routeEnabled(site,value)
}

/** Stored legacy menus and actions can target a specific module inside a
 * shared route. Only the local target is checked here, never another site. */
export function publishedActionEnabled(site: Parameters<typeof moduleEnabled>[0], href: unknown,
  visiblePost?: (slug: string) => boolean, visibleProduct?: (slug: string) => boolean) {
  if (typeof href !== 'string' || !href.trim()) return false
  if (/^https?:\/\//i.test(href)) return true
  const [address, anchor] = href.split('#')
  const [raw, query] = address.split('?')
  const decoded = decodeRoutePath(raw.startsWith('/') ? raw : '/' + raw)
  if (!decoded) return false
  const parts = decoded.slice(1).split('/')
  if (parts[0] === 'sites') {
    if (parts[1] !== site.slug) return true
    parts.splice(0, 2)
  }
  const path = parts.join('/')
  if (!routeEnabled(site, path)) return false
  const params = new URLSearchParams(query)
  if (params.get('lang') === 'en' && !moduleEnabled(site,'bilingual')) return false
  if (anchor === 'inquiry' && !moduleEnabled(site,'inquiries')) return false
  if ((anchor === 'pricing' || anchor === 'prices') && path === 'products') return moduleEnabled(site,'prices')
  if (path === 'products') return moduleEnabled(site,'products')
  if (path.startsWith('products/')) return visibleProduct?.(parts[1]) === true
  if (path === 'news') {
    const tab = params.get('tab')
    if (tab === 'news') return moduleEnabled(site,'news')
    if (tab === 'procurement' || tab === 'disclosure') return moduleEnabled(site,'procurement')
  }
  // A hand-entered detail URL carries no authoritative category.
  if (path.startsWith('news/')) return visiblePost?.(parts[1]) === true
  return true
}

export function pageNumber(value: unknown): number {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return 1
  const n = Number(value)
  return Number.isSafeInteger(n) ? n : 1
}
export function slicePage<T>(values: readonly T[], value: unknown) {
  const page = pageNumber(value), offset = (page - 1) * 12
  return { page, totalPages: Math.ceil(values.length / 12), docs: values.slice(offset, offset + 12) }
}

const productTabs = new Set(['name','filter','filters','uses','applications','prices','grid','list'])

function productListTab(value: string, lang: 'zh' | 'en') {
  if (productTabs.has(value)) return true
  if (value === 'selection' || value === 'supply') return lang === 'zh'
  // Ruilai's item and list views use a product ID and an optional form key.
  // The catalogue resolves that key against the site's published entries.
  const match = /^(?:item|list)-([1-9]\d*)(?:-[a-z0-9][a-z0-9_-]{0,63})?$/.exec(value)
  return !!match && Number.isSafeInteger(Number(match[1]))
}

/** Return only to a known list, never a user-provided return URL. */
export function listHref(slug: string, list: 'products' | 'news', lang: 'zh' | 'en',
  filters: Record<string, unknown>) {
  const params = new URLSearchParams()
  if (lang === 'en') params.set('lang', 'en')
  for (const key of list === 'products' ? ['q','category','use','app','kind','order','tab','process','size'] : ['tab','year','q']) {
    const value = filters[key]
    if (typeof value === 'string' && value && value.length <= 128 && !hasAsciiControl(value)) {
      if (list === 'products' && key === 'tab' && !productListTab(value, lang)) continue
      params.set(key,value)
    }
  }
  if (list === 'products') {
    const grades = Array.isArray(filters.grade) ? filters.grade : [filters.grade]
    for (const value of new Set(grades)) {
      if (typeof value === 'string' && value.trim() && value.length <= 128 && !hasAsciiControl(value)) {
        params.append('grade',value)
        if (params.getAll('grade').length === 2) break
      }
    }
  }
  const page = pageNumber(filters.page)
  if (page > 1) params.set('page',String(page))
  return '/sites/' + encodeURIComponent(slug) + '/' + list + (params.size ? '?' + params : '')
}
