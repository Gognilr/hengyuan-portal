import type { Payload } from 'payload'
import type { Site } from '../../payload-types'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { groupLayout } from '../design/group-layout'
import { serviceBranches } from '../design/group-services'
import type { Locale, PortalMenu, PortalSite } from '../design/public-model'
import { planLayout } from '../design/registry'
import { publicProtected } from '../intake/protected-public'
import { publicContacts } from '../intake/public'
import { expandModules } from './context'
import { pageRouteEnabled, routeEnabled } from './routes'

const stories = ['about/jetty','innovation/sample','about/archive']
const notes = ['马来西亚波德申炼厂','山东临邑高端碳材料研究院','2020 年影像档案']

// No navigation by guessed slug alone. The same localized, live destinations
// are used on the homepage and the interior pages of the group design.
export async function publicGroupLinks(payload:Payload,site:Site,lang:Locale,path:string,scene?:string):
  Promise<PortalSite['groupLinks']> {
  const home = path === 'home'
  const careers = path === 'careers'
  const compact = home || ['GD14','GD60','GD90'].includes(scene ?? '')
  // A selected D layout, the anonymous error shell (empty path) and the
  // dedicated D routes all use the same published footer destinations.
  if (!scene && path !== '' && !careers && !/^(?:journal|news)(?:\/|$)/.test(path)) return
  const targets = ['sitemap','privacy','contact','services','journal','gallery',...(careers ? stories : [])]
  const base = {overrideAccess:false,draft:false,locale:lang,fallbackLocale:false,depth:0,
    pagination:false,limit:0,context:{publicSiteScope:site.id}} as const
  const [pages,redirects] = await Promise.all([
    payload.find({...base,collection:'pages',where:{and:[{site:{equals:site.id}},
      {_status:{equals:'published'}},{slug:{in:targets}}]},
      select:{site:true,slug:true,pageRole:true,isHome:true,title:true,_status:true,layout:true,leadMode:true}}),
    payload.find({...base,collection:'redirects',context:{...base.context,discoveryRedirect:true},
      where:{and:[{site:{equals:site.id}},{active:{equals:true}},{from:{in:targets.map(key => '/'+key)}}]},
      select:{site:true,from:true}}),
  ])
  const en = lang === 'en'
  const modules = expandModules(site)
  const href = (key:string) => '/sites/'+site.slug+'/'+key+(en ? '?lang=en' : '')
  const current = (key:string) => {
    const rows = pages.docs.filter(p => p.site === site.id && p.slug === key)
    if (rows.length !== 1 || redirects.docs.some(r => r.site === site.id && r.from === '/'+key)) return
    const page = rows[0]
    if (page._status === 'published' && !page.isHome && page.pageRole && page.pageRole !== 'home' &&
      pageRouteEnabled(site,page.slug,false) && hasVisiblePublicationText(page.title)) return page
  }
  const link = (key:string,label:string) => ({label,href:href(key)})
  const people:PortalMenu[] = careers ? stories.flatMap((key,index) => {
    const page = current(key)
    return page ? [{...link(key,page.title),description:en ? undefined : notes[index]}] : []
  }) : []
  const contact = current('contact')
  const ready = contact?.pageRole === 'contact'
  const legal = ['sitemap','privacy','contact'].flatMap(key => {
    const page = current(key)
    return page?.pageRole === (key === 'contact' ? 'contact' : 'standard') ? [link(key,page.title)] : []
  })
  if (compact && !home) return {compact,people,services:[],legal}
  const [cards,feedback] = ready ? await Promise.all([publicContacts(site.id,lang),
    publicProtected(site.id,lang,'complaint')]) : [[],null] as const
  const directory = current('services')
  const plan = directory?.pageRole === 'standard' && planLayout({layout:directory.layout ?? [],
    pageRole:'standard',leadMode:directory.leadMode ?? 'auto',locale:lang,enabledModules:modules})
  const sections = new Set(plan && plan.leadKey && groupLayout(plan.blocks,false,lang)?.scene === 'GD60'
    ? plan.blocks.map(block => block.key) : [])
  const labels = en ? ['Products','Feedstocks','Supplies'] : ['产品咨询','原料采购','物资采购']
  const services = serviceBranches.flatMap((key,index) => {
    if (key !== 'product' && !modules.procurement) return []
    const prefix = 'gd'+(61+index)+'-'
    const target = sections.has(prefix+'card') && sections.has(prefix+'lead') ? 'services'
      : cards.some(card => card.key === key) ? 'contact' : undefined
    return target ? [{label:labels[index],href:href(target)+'#'+key}] : []
  })
  if (routeEnabled(site,'careers')) services.push(link('careers',en ? 'Careers' : '人才招聘'))
  if (feedback?.queue === 'complaint' && feedback.locale === lang && (feedback.open || feedback.guidance.trim())) {
    services.push({label:en ? 'Feedback' : '投诉建议',href:href('contact')+'#complaint'})
  }
  const journal = current('journal')?.pageRole === 'feature' ? link('journal',en ? 'Journal' : '恒源期刊') : undefined
  const gallery = current('gallery') ? href('gallery') : journal && journal.href+(en ? '&' : '?')+'view=films'
  return {compact,people,services,legal,journal,news:routeEnabled(site,'news') ? link('news',en ? 'News' : '新闻中心') : undefined,
    gallery:gallery ? {label:en ? 'Media library' : '影像中心',href:gallery} : undefined,
    contact:ready ? link('contact',contact.title) : undefined}
}
