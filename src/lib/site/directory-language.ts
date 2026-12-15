import { moduleEnabled } from '../../access/publicSite'
import { directoryVisible, type SitePolicy } from '../builder/legacy'
import { hasVisiblePublicationText } from '../builder/publication-language'

type Target = SitePolicy & {
  id:number; updatedAt:string; siteStatus?:string|null; _status?:string|null
  name?:string|null; shortName?:string|null; industrySector?:string|null
  enabledModules?:{ bilingual?:boolean|null }|null
}
type Home = {
  site:unknown; _status?:string|null; isHome?:boolean|null
  slug?:string|null; title?:string|null; pageRole?:string|null
}

/** English inputs are published, depth-zero projections without locale fallback.
 * These are directory DTOs, never source objects to persist or re-use for grants. */
export function englishDirectory<T extends Target>(chinese:readonly T[], english:readonly Target[], homes:readonly Home[]) {
  const labels = new Map(english.map(row=>[row.id,row]))
  const bySite = new Map<number,Home|null>()
  for (const home of homes) {
    if (typeof home.site !== 'number' || home._status !== 'published' || !(home.isHome || home.slug==='home')) continue
    // Ambiguous legacy home rows must not silently resolve to an arbitrary translation.
    bySite.set(home.site,bySite.has(home.site) ? null : home)
  }
  return chinese.map(site=>{
    const label=labels.get(site.id)
    const home=bySite.get(site.id)
    if (moduleEnabled(site,'bilingual') && label && moduleEnabled(label,'bilingual') &&
        label.slug===site.slug && label.updatedAt===site.updatedAt && label.designVersion===site.designVersion &&
        label._status==='published' && label.siteStatus==='active' && directoryVisible(label) &&
        hasVisiblePublicationText(label.name) && hasVisiblePublicationText(label.shortName) &&
        home && hasVisiblePublicationText(home.title) &&
        (site.designVersion!=='v1' || (home.slug==='home' && home.isHome===true && home.pageRole==='home'))) {
      return {...site,name:label.name,shortName:label.shortName,industrySector:label.industrySector}
    }
    return {...site,enabledModules:{...site.enabledModules,bilingual:false}}
  })
}
