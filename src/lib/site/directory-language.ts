import { moduleEnabled } from '../../access/publicSite'
import { directoryVisible, type SitePolicy } from '../builder/legacy'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { resolveDesign, type DesignInput } from '../design/resolve'
import { validSlug } from './routes'

type Target = SitePolicy & {
  id:number; updatedAt:string; siteStatus?:string|null; _status?:string|null
  name?:string|null; shortName?:string|null; industrySector?:string|null
  enabledModules?:{ bilingual?:boolean|null }|null
}
type Home = {
  site:unknown; _status?:string|null; isHome?:boolean|null
  slug?:string|null; title?:string|null; pageRole?:string|null
}

function uniqueHomes(homes: readonly Home[]) {
  const bySite = new Map<number,Home|null>()
  for (const home of homes) {
    if (typeof home.site !== 'number' || home._status !== 'published' || !(home.isHome || home.slug==='home')) continue
    // Ambiguous legacy home rows must not silently resolve to an arbitrary translation.
    bySite.set(home.site,bySite.has(home.site) ? null : home)
  }
  return bySite
}

function publishedHome(site: Target, home?: Home | null) {
  return home && hasVisiblePublicationText(home.title) &&
    (site.designVersion !== 'v1' || (home.slug === 'home' && home.isHome === true && home.pageRole === 'home'))
}

/** Legacy home routes can render without a Page. A v1 entry needs its own
 * unique, published landing page even if the directory flag is still set. */
export function publicDirectory<T extends Target & DesignInput>(sites: readonly T[], homes: readonly Home[]) {
  const bySite = uniqueHomes(homes)
  return sites.filter(site => directoryVisible(site) && site.siteStatus === 'active' &&
    site._status === 'published' && validSlug(site.slug) && resolveDesign(site).kind !== 'unsupported' &&
    (site.designVersion !== 'v1' || (hasVisiblePublicationText(site.name) && publishedHome(site,bySite.get(site.id)))))
}

/** English inputs are published, depth-zero projections without locale fallback.
 * These are directory DTOs, never source objects to persist or re-use for grants. */
export function englishDirectory<T extends Target>(chinese:readonly T[], english:readonly Target[], homes:readonly Home[]) {
  const labels = new Map(english.map(row=>[row.id,row]))
  const bySite = uniqueHomes(homes)
  return chinese.map(site=>{
    const label=labels.get(site.id)
    const home=bySite.get(site.id)
    if (moduleEnabled(site,'bilingual') && label && moduleEnabled(label,'bilingual') &&
        label.slug===site.slug && label.updatedAt===site.updatedAt && label.designVersion===site.designVersion &&
        label._status==='published' && label.siteStatus==='active' && directoryVisible(label) &&
        hasVisiblePublicationText(label.name) && hasVisiblePublicationText(label.shortName) &&
        publishedHome(site,home)) {
      return {...site,name:label.name,shortName:label.shortName,industrySector:label.industrySector}
    }
    return {...site,enabledModules:{...site.enabledModules,bilingual:false}}
  })
}
