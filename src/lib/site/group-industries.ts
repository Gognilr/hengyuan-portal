import type { Site } from '../../payload-types'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { industryEntryRoutes, localIndustryItems } from '../design/group-industries'
import { getSiteProducts, getSiteRedirect } from '../portal-data'
import { getPublicSitePage } from './queries'

type PublicPage = NonNullable<Awaited<ReturnType<typeof getPublicSitePage>>>

// The two links are already resolved from the published manual lists. A
// template hint alone must never introduce a directory or grant a site link.
export async function groupIndustryLinks(site:Site,props:PublicPage):Promise<PublicPage> {
  const {page,bindings,lang} = props
  const group = page.group
  if (!bindings || props.site.identity?.key !== 'group' || page.state || !group || group.preview ||
      group.scene !== (lang === 'en' ? 'GD81' : 'GD05')) return props
  const en = lang === 'en'
  const suffix = en ? '?lang=en' : ''
  const root = '/sites/'+site.slug
  if (props.site.home !== root+suffix) return props
  const keys = ['gd05-tabs','gd05-hops'] as const
  const bound = (slug:string) => keys.some(key => bindings[key]?.items?.some(item =>
    !item.disabledReason && item.href === root+'/'+slug+suffix))
  const {directory,members} = industryEntryRoutes
  const next = {...bindings}
  if (site.enabledModules?.products && props.site.enabledModules?.products === true && bound(directory) &&
      !await getSiteRedirect(site.id,'/'+directory,site,lang)) {
    const catalogue = await getSiteProducts(site.id,lang)
    if (catalogue.products.some(row => hasVisiblePublicationText(row.name))) {
      for (const key of keys) {
        const items = bindings[key]?.items
        if (items) next[key] = {...bindings[key],items:localIndustryItems(items,key,root+'/'+directory+suffix,en)}
      }
    }
  }

  const city = bindings['gd05-linyi']?.action
  const business = bindings['gd05-carbon']?.action
  if (!city?.href || city.disabledReason || !business?.href || business.disabledReason || !bound(members) ||
      await getSiteRedirect(site.id,'/'+members,site,lang)) return {...props,bindings:next}
  // Ask the same anonymous GD26 projection as the directory itself. No
  // inference from a name, a navigation entry or another language's units.
  const directoryPage = await getPublicSitePage(site.slug,members,lang)
  const source = directoryPage?.page.group
  if (directoryPage?.site.identity?.key !== 'group' || directoryPage.page.state ||
      source?.scene !== 'GD26' || source.preview) return {...props,bindings:next}
  const matches = source.enterprise?.units.filter(unit => unit.detail === city.href &&
    unit.businesses.some(line => line.detail === business.href))
  if (matches?.length !== 1 || !matches[0].website) return {...props,bindings:next}
  const enterprise = {...(group.enterprise ?? {profiles:[],contacts:[]}),units:matches}
  return {...props,bindings:next,page:{...page,group:{...group,enterprise}}}
}
