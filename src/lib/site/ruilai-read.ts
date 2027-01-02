import type { Payload } from 'payload'
import type { Locale, PortalMenu } from '../design/public-model'
import type { RuilaiLinks, RuilaiOwner } from '../../components/site/ruilai-d/model'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { postIdentity, visiblePost } from './news'
import { ruilaiStoryOrigin } from './ruilai-news'
import { planLayout } from '../design/registry'
import { ruilaiLayout, ruilaiScene } from '../design/ruilai-layout'
import type { SearchParams } from '../../components/site/operation-paths'
import { readRuilaiResearch, type RuilaiResearchData } from './ruilai-corporate'
import { e9Scope } from './applications'
import { expandModules } from './context'
import { pageRouteEnabled } from './routes'
import { readRuilaiApplications, readRuilaiProducts, ruilaiUseLinks } from './ruilai-products'
import { projectTourStops } from './tour-stops'

// Resolve the actual owner of a section in this language. A redirected or
// withdrawn page cannot provide a shortcut via an R14 template.
async function destinations(payload:Payload,site:RuilaiOwner,lang:Locale) {
  const paths = ['about','tour','research','technology','contact','responsibility','privacy','sitemap',
    'journal','media','videos','procurement','cooperation']
  const base = {draft:false,overrideAccess:false,depth:0,locale:lang,fallbackLocale:false,
    limit:0,pagination:false,context:{publicSiteScope:site.id}} as const
  const [pages,redirects] = await Promise.all([
    payload.find({...base,collection:'pages',where:{site:{equals:site.id},slug:{in:paths},_status:{equals:'published'}},
      select:{site:true,_status:true,slug:true,pageRole:true,isHome:true,title:true,layout:true,leadMode:true,tourStops:true}}),
    payload.find({...base,collection:'redirects',context:{...base.context,discoveryRedirect:true},
      where:{site:{equals:site.id},active:{equals:true},from:{in:paths.map(key=>'/'+key)}},select:{site:true,from:true}}),
  ])
  const ready = new Map<string,{scene?:string;blocks:ReturnType<typeof planLayout>['blocks']}>()
  for (const p of pages.docs) {
    if (p.site!==site.id || p._status!=='published' || p.isHome || !p.pageRole || p.pageRole==='home' ||
        !paths.includes(p.slug) || !hasVisiblePublicationText(p.title) || !pageRouteEnabled(site,p.slug,false) ||
        (p.slug==='contact' && p.pageRole!=='contact') ||
        pages.docs.some(other=>other.id!==p.id && other.slug===p.slug) ||
        redirects.docs.some(row=>row.site===site.id && row.from==='/'+p.slug)) continue
    if (p.slug==='tour' && !projectTourStops({site,page:p,locale:lang,
      stops:(p.tourStops ?? []).map(row=>({...row,order:row.sortOrder}))})) continue
    const plan = planLayout({layout:p.layout ?? [],locale:lang,pageRole:p.pageRole,
      leadMode:p.leadMode ?? 'auto',enabledModules:expandModules(site)})
    const template = plan.leadKey && !plan.finder ? ruilaiLayout(plan.blocks,lang,{slug:p.slug,role:p.pageRole}) : undefined
    ready.set(p.slug,{scene:template?.scene,blocks:plan.blocks})
  }
  return ready
}

export async function ruilaiLinks(payload:Payload,site:RuilaiOwner,lang:Locale,home:string,
  menu:readonly PortalMenu[],search:boolean):Promise<RuilaiLinks> {
  const scope = e9Scope(site,lang)
  if (!scope || site.identity?.key!=='ruilai' || site.designVersion!=='v1') return {home:''}
  const modules = expandModules(site)
  const [ready,products,uses,stories] = await Promise.all([
    destinations(payload,site,lang),readRuilaiProducts(site,lang),
    modules.products ? readRuilaiApplications(site,lang) : [],
    modules.news ? payload.find({collection:'posts',draft:false,depth:0,overrideAccess:false,locale:lang,fallbackLocale:false,
      context:{publicSiteScope:site.id},pagination:false,limit:0,
      where:{site:{equals:site.id},_status:{equals:'published'},slug:{in:['emergency-drill','first-batch','management-systems']}},
      select:{...postIdentity,newsSource:true,summary:true,eventDate:true,coverImage:true,coverRevision:true}}) : undefined,
  ])
  const param = lang==='en'?'&':'?'
  const at = (slug:string) => scope.href('/'+slug)
  const live = (slug:string) => ready.has(slug) ? at(slug) : undefined
  function story(slug:string) {
    const rows = stories?.docs.filter(post=>post.slug===slug)
    const row = rows?.length===1 && rows[0]
    if (row && row.category==='company_news' && visiblePost(row,site.id,lang) &&
        Date.parse(row.publishedAt)<=Date.now() && ruilaiStoryOrigin(row)) return {...row,href:at('news/'+slug)}
  }
  const drill = story('emergency-drill'), quality = story('management-systems')
  const preferred = ['research','technology'].find(key=>ready.get(key)?.scene==='RD16')
  const research = preferred ? at(preferred) : live('research') ?? live('technology')
  function sub(slug:string|undefined,view:string) {
    if (!slug) return
    const owner = ready.get(slug)
    if (owner && owner.scene && ruilaiScene(owner.scene,owner.blocks,view)===view) return at(slug)+param+'view='+view
  }
  const nav = menu.flatMap(item=>[item,...(item.children ?? [])])
    .filter(item=>!item.disabledReason && !item.approvedExternal)
  const listed = (slug:string) => nav.find(item=>item.href===at(slug))?.href
  const tab = (key:string) => at('products')+param+'tab='+key
  const downloads = modules.downloads ? at('downloads') : undefined
  const contact = live('contact')
  const procurement = ['procurement','cooperation'].find(key=>ready.get(key)?.scene==='RD11')
  const supplies = sub(procurement,'RD12')
  const inquiry = modules.inquiries ? sub('contact','RD39') : undefined
  const newsTab = (key:string) => modules.news ? at('news')+param+'tab='+key : undefined
  return {
    home,...products,uses,...ruilaiUseLinks(uses),
    ...(modules.products && {products:at('products'),applications:tab('applications'),
      ...(lang==='zh' && {selection:tab('selection'),supply:tab('supply')})}),
    prices:modules.prices ? tab('prices')+'#pricing' : undefined,
    research,downloads,resources:sub(preferred,'RD28') ?? downloads,
    specifications:sub(preferred,'RD27'),quality:sub(preferred,'RD26'),
    about:live('about'),culture:sub('about','RD30'),plant:sub('about','RD31'),tour:live('tour'),
    contact,privacy:live('privacy'),responsibility:live('responsibility'),
    sitemap:live('sitemap') ?? (home ? home+param+'tab=sitemap' : undefined),
    news:modules.news ? at('news') : undefined,careers:modules.careers ? at('careers') : undefined,
    procurement:modules.procurement ? procurement ? at(procurement) : live('procurement') : undefined,
    disclosure:modules.procurement ? at('news')+param+'tab=disclosure' : undefined,
    drill:drill?.href,project:story('first-batch')?.href,
    drillStory:drill && drill.coverImage==null && drill.coverRevision==null
      ? {title:drill.title,summary:drill.summary,eventDate:drill.eventDate} : undefined,
    qualityStory:quality && {publishedAt:quality.publishedAt,eventDate:quality.eventDate},
    media:newsTab('media') ?? live('media'),publications:newsTab('publications') ?? live('journal'),
    videos:newsTab('videos') ?? live('videos'),
    raw:modules.procurement ? procurement ? at(procurement)+'#raw' : listed('procurement/raw') : undefined,
    supplies:modules.procurement ? supplies ? supplies+'#supplies' : listed('procurement/supplies') : undefined,
    inquiry:inquiry ?? (modules.inquiries && ready.get('contact')?.scene!=='RD18' ? contact : undefined),
    technicalContact:inquiry,
    search:search ? '#ruilai-search' : undefined,
  }
}

// Keep an explicit form or edition only when the same owner is public in
// both languages. A missing translation must never select the next product.
export async function ruilaiResearchAlternate(site:RuilaiOwner,lang:Locale,sp:SearchParams,current:RuilaiResearchData) {
  const params = new URLSearchParams()
  if (sp.type==='msds' || sp.type==='tds' || sp.type==='batch') params.set('type',sp.type)
  const product = sp.product!==undefined || sp.form!==undefined
  const edition = sp.doc!==undefined || sp.version!==undefined
  if (!product && !edition) return params
  if (!site.enabledModules?.bilingual || current.withdrawn) return
  const other = await readRuilaiResearch(site,lang==='zh'?'en':'zh')
  const active = current.products.find(item=>item.slug===sp.product && item.form===sp.form)
  if (product) {
    if (!active || !other.products.some(item=>item.id===active.id && item.slug===active.slug && item.form===active.form)) return
    params.set('product',active.slug)
    if (active.form) params.set('form',active.form)
  }
  if (edition) {
    const exact = (source:RuilaiResearchData)=>source.files.find(file=>file.id===sp.doc && file.version===sp.version &&
      (!active || file.scope.some(ref=>ref.id===active.id && ref.form===active.form)))
    const file = exact(current)
    if (!file || !exact(other)) return
    params.set('doc',file.id)
    params.set('version',file.version)
  }
  return params
}
