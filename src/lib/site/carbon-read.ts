import { cache } from 'react'
import { getPayload, type Payload, type PayloadRequest } from 'payload'
import config from '@payload-config'
import { moduleEnabled } from '../../access/publicSite'
import type { Site } from '../../payload-types'
import type { Locale, PortalMenu, PortalSite } from '../design/public-model'
import type { CarbonFeature, CarbonLinks, CarbonRecord } from '../../components/site/carbon-d/model'
import { applicationPair, columnUse, type Use } from '../../components/site/carbon-d/detail-model'
import { categoryDesigns } from '../../components/site/carbon-d/catalogue-copy'
import { catalogueTree } from './catalogue-contract'
import { addressableProducts, productPath } from './product-routes'
import { productCovers } from './product-covers'
import { technicalTables } from './materials/technical-projection'
import { publishedTechnical } from './materials/technical-read'
import { technicalDraft } from './materials/technical-validation'
import { technicalProjection } from './materials/technical-access'
import { pageRouteEnabled, validSlug } from './routes'
import { relId } from '../trust/records'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { planLayout } from '../design/registry'
import { carbonLayout } from '../design/carbon-layout'
import { expandModules } from './context'
import { carbonStories, carbonStoryOrigin } from './carbon-stories'
import { postIdentity, visiblePost } from './news'
import { publicProtected } from '../intake/protected-public'

type Owner = Pick<Site,'id'|'slug'|'siteStatus'|'_status'|'designVersion'|'enabledModules'> & Pick<PortalSite,'identity'>
export type CarbonDirectory = {records:CarbonRecord[]; categories:NonNullable<CarbonLinks['categories']>}
type CarbonCategory = CarbonDirectory['categories'][number]
const empty = ():CarbonDirectory => ({records:[],categories:[]})

// Request-local sharing only. Never read from the studio queue, populate raw
// relationships, or expose product technicalData to the client.
const catalogue = cache(async (site:number,slug:string,lang:Locale,withDocuments:boolean,preview?:PayloadRequest):Promise<CarbonDirectory> => {
  const payload = preview?.payload ?? await getPayload({config})
  const base = {overrideAccess:false,draft:false,locale:lang,fallbackLocale:false,depth:0,
    limit:0,pagination:false,context:{publicSiteScope:site},
    ...(preview?.transactionID && {req:{transactionID:preview.transactionID}})} as const
  const root = '/sites/' + slug
  const [groups,products] = await Promise.all([
    payload.find({...base,collection:'product-categories',where:{site:{equals:site}},
      sort:['sortOrder','id'],select:{site:true,name:true,slug:true,parentId:true,sortOrder:true}}),
    payload.find({...base,collection:'products',context:{...base.context,...technicalProjection},
      where:{and:[{site:{equals:site}},{_status:{equals:'published'}}]},sort:['name','id'],
      select:{site:true,_status:true,slug:true,name:true,updatedAt:true,category:true,entryKind:true,
        image:true,imageRevision:true,focalX:true,focalY:true,mobileFocalX:true,mobileFocalY:true,
        grades:true,applications:true,technicalData:true}}),
  ])
  const tree = catalogueTree(groups.docs.filter(g=>g.site===site && validSlug(g.slug) && hasVisiblePublicationText(g.name)))
  const ordered = Array.from(tree.values(),v=>v.category)
  const categoryHref = (key:string) => root+'/products?'+(lang==='en'?'lang=en&':'')+'category='+encodeURIComponent(key)
  const labels = new Map<string,string|null>()
  for (const group of ordered) labels.set(group.slug,labels.has(group.slug) ? null : group.name)
  const categories:CarbonCategory[] = categoryDesigns(lang).map(item=>({
    slug:item.slug,label:labels.get(item.slug) ?? item.label,href:categoryHref(item.slug),
  }))
  for (const [key,label] of labels) {
    if (label && !categories.some(c=>c.slug===key)) categories.push({slug:key,label,href:categoryHref(key)})
  }
  const rows = addressableProducts(products.docs,site).filter(p=>hasVisiblePublicationText(p.name) && p.entryKind!=='service')
  const covers = preview ? undefined : await productCovers(payload,site,lang,rows)
  const records = await Promise.all(rows.map(async row=>{
    const technical = preview ? {sheets:technicalTables(row,lang),samples:[]} : await publishedTechnical(payload,site,lang,row)
    const source:unknown = row.technicalData
    const documents = withDocuments && technical && technicalDraft(source)
      ? source.references.flatMap(ref=>ref.kind==='document' && technical.sheets.some(s=>s.id===ref.sheetId)
        ? [{id:ref.targetId,sheet:ref.sheetId,version:ref.version,fixed:ref.fixed}] : []) : undefined
    return {id:row.id,revision:row.updatedAt,name:row.name,slug:row.slug,
      href:root+productPath(row.slug)+(lang==='en'?'?lang=en':''),image:covers?.get(row.id),
      category:tree.get(Number(relId(row.category)))?.category.slug,technical,documents}
  }))
  return {records,categories}
})

export function carbonDirectory(site:Owner,lang:Locale,preview?:PayloadRequest) {
  if (site.designVersion!=='v1' || site.identity?.key!=='carbon' || site.siteStatus!=='active' ||
      site._status!=='published' || !validSlug(site.slug) || !moduleEnabled(site,'products') ||
      (lang==='en' && !moduleEnabled(site,'bilingual'))) return Promise.resolve(empty())
  return catalogue(site.id,site.slug,lang,!preview && moduleEnabled(site,'downloads'),preview)
}

export function carbonSheetHref(href:string,sheet:string,columns:string[]) {
  const [path,search] = href.split('?')
  const query = new URLSearchParams(search)
  query.set('sheet',sheet)
  for (const column of columns) query.append('column',column)
  return path+'?'+query+'#technical-sheet'
}

// A template may reference the explicitly identified R14 sheet or a unique
// published application pair. A duplicate identity cannot choose an owner.
export function carbonFeature(records:readonly CarbonRecord[]):CarbonFeature|undefined {
  const candidates = records.flatMap(record=>(record.technical?.sheets ?? []).flatMap(sheet=>{
    return applicationPair(sheet).length === 2 && sheet.rows.length > 0 ?
      [{sheet,href:record.href,samples:record.technical?.samples ?? []}] : []
  }))
  const original = candidates.filter(c=>c.sheet.id==='r14-needle-coke')
  if (original.length) return original.length===1 ? original[0] : undefined
  return candidates.length===1 ? candidates[0] : undefined
}

// Only expose a page variant if the corresponding sections are live here.
// The design paths are editorial hints, not unconditional destinations.
async function carbonPages(payload:Payload,site:Owner,lang:Locale) {
  const paths = ['plant','about','responsibility','research','institute','contact','privacy',
    ...(moduleEnabled(site,'procurement') ? ['cooperation','procurement'] : [])]
  const base = {overrideAccess:false,draft:false,depth:0,locale:lang,fallbackLocale:false,
    pagination:false,limit:0,context:{publicSiteScope:site.id}} as const
  const [pages,redirects] = await Promise.all([
    payload.find({...base,collection:'pages',where:{site:{equals:site.id},_status:{equals:'published'},slug:{in:paths}},
      select:{slug:true,site:true,pageRole:true,isHome:true,_status:true,layout:true,title:true,leadMode:true}}),
    payload.find({...base,collection:'redirects',context:{...base.context,discoveryRedirect:true},
      where:{site:{equals:site.id},active:{equals:true},from:{in:paths.map(key=>'/'+key)}},select:{site:true,from:true}}),
  ])
  const ready = new Map<string,{scene?:string;keys:Set<string>}>()
  for (const p of pages.docs) {
    if (p.site!==site.id || p._status!=='published' || p.isHome || !p.pageRole || p.pageRole==='home' ||
      !paths.includes(p.slug) || !hasVisiblePublicationText(p.title) || !pageRouteEnabled(site,p.slug,false) ||
      (p.slug==='contact' && p.pageRole!=='contact') || pages.docs.some(other=>other.id!==p.id && other.slug===p.slug) ||
      redirects.docs.some(row=>row.site===site.id && row.from==='/'+p.slug)) continue
    const plan = planLayout({layout:p.layout ?? [],locale:lang,pageRole:p.pageRole,
      leadMode:p.leadMode ?? 'auto',enabledModules:expandModules(site)})
    const template = plan.leadKey && !plan.finder ? carbonLayout(plan.blocks,lang,{slug:p.slug,role:p.pageRole}) : undefined
    ready.set(p.slug,{scene:template?.scene,keys:new Set(plan.blocks.map(b=>b.key))})
  }
  return ready
}

export async function carbonLinks(payload:Payload,site:Owner,lang:Locale,home:string,menu:readonly PortalMenu[],
  directory:CarbonDirectory,search:boolean,path:string,scene?:string):Promise<CarbonLinks> {
  const en = lang==='en'
  const root = '/sites/'+site.slug
  const at = (path:string,tab?:string) => root+path+(en?'?lang=en':'')+(tab?(en?'&':'?')+'tab='+tab:'')
  const nav = menu.flatMap(item=>[item,...(item.children ?? [])]).filter(item=>!item.disabledReason && !item.approvedExternal)
  const ready = await carbonPages(payload,site,lang)
  const page = (slug:string) => ready.has(slug) ? at('/'+slug) : undefined
  const menuPage = (slug:string) => nav.find(item=>item.href===at('/'+slug))?.href
  const products = moduleEnabled(site,'products')
  const downloads = moduleEnabled(site,'downloads')
  const {records,categories} = directory
  const feature = carbonFeature(records)
  const use = (names:string[],kind:Use) => {
    const matches = records.filter(row=>names.includes(row.name.trim().toLowerCase()))
    if (matches.length===1) return matches[0].href
    const columns = feature?.sheet.columns.filter(c=>columnUse(c)===kind)
    return feature && columns?.length===1 ? feature.href+(en?'&':'?')+'app='+encodeURIComponent(columns[0].target) : undefined
  }
  const institute = scene==='CD24' ? at('/'+path) : page('institute') ?? page('research') ??
    nav.find(item=>item.href.startsWith(root+'/research/'))?.href
  const procurement = moduleEnabled(site,'procurement')
  const cooperation = scene==='CD32' ? path :
    ['procurement','cooperation'].find(key=>ready.get(key)?.scene==='CD32')
  const contact = page('contact')
  const sales = ready.get('contact')?.scene==='CD71' && ['cd17-lead','cd17-list'].every(key=>ready.get('contact')?.keys.has(key))
  const branches = cooperation && ready.get(cooperation)?.keys
  const procurementBranches = (['raw','supplies','cooperation'] as const).filter((key,index)=>
    branches && branches.has('cd32-'+key) && branches.has('cd'+(59+index)+'-lead'))
  const subpage = (base:string|undefined,owner:string,view:string) => {
    const entry = [...ready].find(([key,p])=>at('/'+key)===base && p.scene===owner)
    return entry?.[1].keys.has(view.toLowerCase()+'-lead') ? base+(en?'&':'?')+'view='+view : undefined
  }
  const news = moduleEnabled(site,'news')
  let greenStory:string|undefined, feedback:string|undefined
  if (scene==='CD28') {
    const green = carbonStories.find(story=>story.scene==='CD72')
    if (news && green) {
      const {docs} = await payload.find({collection:'posts',overrideAccess:false,locale:lang,fallbackLocale:false,
        draft:false,depth:0,limit:2,context:{publicSiteScope:site.id},
        where:{site:{equals:site.id},_status:{equals:'published'},slug:{equals:green.slug}},
        select:{...postIdentity,newsSource:true}})
      const story = docs[0]
      if (docs.length===1 && story.category==='company_news' && visiblePost(story,site.id,lang) &&
        carbonStoryOrigin(story)===green) greenStory=at('/news/'+green.slug)
    }
    const channel = contact && await publicProtected(site.id,lang,'complaint')
    if (contact && channel && channel.queue==='complaint' && channel.locale===lang &&
      (channel.open || channel.guidance.trim())) feedback=contact+'#complaint'
  }
  const compare = feature && carbonSheetHref(feature.href,feature.sheet.id,
    applicationPair(feature.sheet).map(c=>c.id))
  return {home,categories,compare,institute,research:institute,plant:page('plant'),tour:menuPage('tour'),about:page('about'),
    contact,sitemap:menuPage('sitemap') ?? at('','sitemap'),privacy:page('privacy'),responsibility:page('responsibility'),
    sales:sales ? at('/contact','sales')+'#sales' : undefined,greenStory,feedback,procurementBranches,
    microstructure:subpage(institute,'CD24','CD25'),greenCoke:subpage(page('plant'),'CD20','CD79'),
    careers:moduleEnabled(site,'careers') ? at('/careers') : undefined,
    suppliers:moduleEnabled(site,'suppliers') ? at('/suppliers') : undefined,
    procurement:procurement && cooperation ? at('/'+cooperation) : undefined,
    tenders:procurement ? at('/news','procurement') : undefined,
    disclosure:procurement ? at('/news','disclosure') : undefined,
    news:news ? at('/news') : undefined,search:search ? '#carbon-search' : undefined,
    certificates:moduleEnabled(site,'certificates') ? at('/certificates') : undefined,
    ...(products && {products:at('/products'),catalogue:at('/products'),uses:at('/products','uses'),
      applications:at('/products','applications'),
      nipple:use(['接头焦','nipple coke','joint coke'],'nipple'),
      electrode:use(['电极焦','electrode coke'],'electrode'),
      anode:use(['负极焦','anode coke'],'anode')}),
    ...(downloads && {downloads:at('/downloads'),methods:products ? at('/downloads','methods') : undefined,
      quality:menuPage('quality') ?? at('/downloads','quality')})}
}
