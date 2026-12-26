import { moduleEnabled, postEnabled } from '../../access/publicSite'
import { facetLabel, materialFilter, type Material } from '../../components/pilot/materials'
import { directoryVisible, isLegacySite, type SitePolicy } from '../builder/legacy'
import { slicePage, validSlug } from './routes'

// Rendering helpers only. Never fetch an arbitrary first 50/100 and then page
// that partial result. For DB-backed pagination use the server's scoped query
// and do NOT slice again. These helpers take a complete, ordered, public set.
type SiteRow = SitePolicy & {
  id: string | number
  name?: string | null
  shortName?: string | null
  siteStatus?: string | null
  _status?: string | null
  enabledModules?: unknown
}

function active(site: SiteRow) {
  return site.siteStatus === 'active' && site._status === 'published' &&
    (site.designVersion == null || site.designVersion === 'legacy' || site.designVersion === 'v1')
}

function destination(site: SiteRow, lang: unknown) {
  if (!active(site) || !directoryVisible(site) || !validSlug(site.slug)) return []
  const locale = lang === 'en' && moduleEnabled(site, 'bilingual') ? '?lang=en' : ''
  const name = site.name?.trim() || site.shortName?.trim() || site.slug
  // Rebuild the URL: no preview, intake, receipt, query or tracking parameters.
  return [{ id: site.id, slug: site.slug, name, shortName: site.shortName?.trim() || name,
    href: '/sites/' + site.slug + locale }]
}

function paginate<T>(items: readonly T[], page: unknown) {
  return { ...slicePage(items, page), totalDocs: items.length }
}

export function directoryPage(sites: readonly SiteRow[], page: unknown, lang: unknown) {
  return paginate(sites.flatMap(site => destination(site, lang)), page)
}

// Only the pre-existing, ungrouped legacy switcher has an implicit audience.
// A public directory group never supplies a station-to-station link grant.
export function legacySwitch(source: SiteRow, target: SiteRow) {
  return active(source) && active(target) && validSlug(source.slug) && validSlug(target.slug) &&
    isLegacySite(source) && isLegacySite(target) && !source.directoryGroup && !target.directoryGroup &&
    directoryVisible(source) && directoryVisible(target)
}

export function memberTargets(source: SiteRow, sites: readonly SiteRow[], lang: unknown) {
  if (!active(source) || !validSlug(source.slug)) return []
  return sites.flatMap(site => String(site.id) !== String(source.id) &&
    site.slug !== source.slug && legacySwitch(source, site) ? destination(site, lang) : [])
}

type Post = {
  category?: string | null
  _status?: string | null
  site?: number | string | { id: number | string } | null
  publishedAt?:string|null; title?:string|null; summary?:string|null
}

export function newsPage<T extends Post>(site: SiteRow, posts: readonly T[], tab: unknown, page: unknown,
  filters:{year?:string;q?:string} = {}) {
  const filter = ['news', 'procurement', 'disclosure'].find(v => v === tab) ?? 'all'
  const query = filters.q?.trim().toLowerCase()
  return paginate(posts.filter(row => {
    const owner = typeof row.site === 'object' ? row.site?.id : row.site
    if (!active(site) || row._status !== 'published' || owner == null ||
        String(owner) !== String(site.id)) return false
    if (!postEnabled(site,row.category)) return false
    if (filters.year && row.publishedAt?.slice(0,4) !== filters.year) return false
    if (query && ![row.title,row.summary].some(text => text?.toLowerCase().includes(query))) return false
    const tab = row.category === 'company_news' || row.category === 'industry_news' ? 'news' : row.category
    return filter === 'all' || filter === tab
  }), page)
}

type Filters = { page?: unknown; q?: unknown; category?: unknown; use?: unknown; app?: unknown }
type Row = Material & { category?: string | number | { slug?: string | null } | null; searchTerms?: readonly string[] }

export function productPage<T extends Row>(products: readonly T[], filters: Filters) {
  const text = (v: unknown) => typeof v === 'string' ? v.trim() : ''
  const app = text(filters.app)
  const category = text(filters.category)
  const use = app ? facetLabel([...products], app) : text(filters.use)
  // An unknown translated row may not silently become an unfiltered catalogue.
  if (app && !use) return paginate<T>([], filters.page)
  // Keep the old standard directory's summary match without dropping the
  // shared material matching for grade, application and series.
  const keyword = text(filters.q)
  const matches = new Set(materialFilter([...products], use, keyword))
  if (keyword) {
    const term = keyword.toLocaleLowerCase()
    const eligible = new Set(materialFilter([...products], use, ''))
    for (const row of products) {
      if (eligible.has(row) && (row.summary?.toLocaleLowerCase().includes(term) ||
          row.searchTerms?.some(value => value.toLocaleLowerCase().includes(term)))) matches.add(row)
    }
  }
  return paginate(products.filter(row => {
    const slug = typeof row.category === 'object' ? row.category?.slug : row.category
    return matches.has(row) && (!category || category === 'all' || category === slug)
  }), filters.page)
}
