import { cache } from 'react'
import { getPayload, type PayloadRequest } from 'payload'
import { can, positiveId } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import type { Site } from '../../payload-types'
import { scoped } from '../builder/command-utils'
import type { SiteImageChoice } from '../builder/media-picker'
import { hasVisiblePublicationText } from '../builder/publication-language'
import type { Locale, PortalImage } from '../design/public-model'
import { words } from '../design/text'
import { relId } from '../trust/records'
import { catalogueTree, selectCatalogue } from './catalogue-contract'
import { technicalProjection } from './materials/technical-access'
import type { PublicTechnical } from './materials/technical-contract'
import { publishedTechnical } from './materials/technical-read'
import { technicalDraft } from './materials/technical-validation'
import { productCovers } from './product-covers'
import { addressableProducts, productPath } from './product-routes'
import { validSlug } from './routes'

export type ShowcaseCategory = { slug:string; label:string; href:string }
export type ShowcaseProduct = {
  id:number; revision:string; name:string; slug:string; href:string
  category?:string; summary?:string; seriesCode?:string; image?:PortalImage
  technical?:PublicTechnical; sample?:PublicTechnical['samples'][number]
  documents?:readonly {id:number;sheet:string;version:string;fixed:boolean}[]
}
export type ProductShowcase = {
  records:ShowcaseProduct[]; categories:ShowcaseCategory[]; featured:ShowcaseProduct[]
}
type Owner = Pick<Site,'id'|'slug'|'siteStatus'|'_status'|'enabledModules'>
const empty = ():ProductShowcase => ({records:[],categories:[],featured:[]})

/** Editorial ordering references the published product itself. Samples never
 * become extra directory rows, nor do missing translations borrow other names. */
const catalogue = cache(async (site:number,slug:string,lang:Locale,live:boolean,withDocuments:boolean,
  req?:PayloadRequest,media?:Map<number,SiteImageChoice>,featuredLimit?:number):Promise<ProductShowcase> => {
  if (!live && (!req || !can(req.user,'read',site,'products',undefined,lang))) return empty()
  const payload = req?.payload ?? await getPayload({config:(await import('@payload-config')).default})
  // The public branch deliberately does not inherit studio grants. A staging
  // site has no public scope, so the editor needs a complete collection grant.
  const base = {draft:false,limit:0,pagination:false,...(live
    ? {overrideAccess:false,locale:lang,fallbackLocale:false as const,depth:0,
        ...(req?.transactionID && {req:{transactionID:req.transactionID}})}
    : scoped(req!,lang))} as const
  const context = live ? {publicSiteScope:site} : {}
  const root = '/sites/'+slug
  const groups = live || can(req?.user,'read',site,'product-categories',undefined,lang)
    ? await payload.find({...base,collection:'product-categories',context,where:{site:{equals:site}},
        sort:['sortOrder','id'],select:{site:true,name:true,slug:true,parentId:true,sortOrder:true}})
    : {docs:[]}
  const identity = {site:true,_status:true,slug:true,name:true,updatedAt:true,entryKind:true,
    featured:true,catalogueOrder:true,featuredOrder:true} as const
  const query = {...base,collection:'products' as const,context,
    where:{site:{equals:site},_status:{equals:'published'}},sort:['name','id']}
  const limited = featuredLimit !== undefined
  // Check all exact slug owners before filtering. A featured strip needs only
  // these light fields until its final product IDs and revisions are known.
  const chosen = limited ? selectCatalogue(addressableProducts(
    (await payload.find({...query,select:identity})).docs,site).filter(row=>row.site===site &&
      hasVisiblePublicationText(row.name) && row.entryKind!=='service'),[],{featuredOnly:true},lang)
    .slice(0,featuredLimit) : undefined
  const products = chosen?.length === 0 ? {docs:[]} : await payload.find({
    ...query,context:{...context,...technicalProjection},
    where:{...query.where,...(chosen && {id:{in:chosen.map(row=>row.id)}})},
    select:{...identity,category:true,seriesCode:true,summary:true,
      image:true,imageRevision:true,focalX:true,focalY:true,mobileFocalX:true,mobileFocalY:true,
      grades:true,applications:true,technicalData:true}})
  const tree = catalogueTree(groups.docs.filter(g=>g.site===site && validSlug(g.slug) && hasVisiblePublicationText(g.name)))
  const labels = new Map<string,string|null>()
  for (const {category} of tree.values()) {
    labels.set(category.slug,labels.has(category.slug) ? null : category.name)
  }
  const categories = Array.from(labels).flatMap(([slug,label])=>label ? [{slug,label,
    href:req ? '' : root+'/products?'+(lang==='en'?'lang=en&':'')+'category='+encodeURIComponent(slug)}] : [])
  const eligible = addressableProducts(products.docs,site).filter(p=>p.site===site &&
    hasVisiblePublicationText(p.name) && p.entryKind!=='service')
  const rows = chosen ? chosen.flatMap(pre => eligible.filter(row =>
    row.id===pre.id && row.slug===pre.slug && row.updatedAt===pre.updatedAt && row.featured===true))
    : selectCatalogue(eligible,[],{},lang)
  const preview = req ? {req,media:media ?? new Map<number,SiteImageChoice>()} : undefined
  async function project(row:typeof rows[number]):Promise<ShowcaseProduct> {
    const technical = live || can(req?.user,'read',site,'technical',row.id,lang)
      ? await publishedTechnical(payload,site,lang,row,preview,limited) : undefined
    const source:unknown = row.technicalData
    const documents = withDocuments && technical && technicalDraft(source)
      ? source.references.flatMap(ref=>ref.kind==='document' && technical.sheets.some(s=>s.id===ref.sheetId)
        ? [{id:ref.targetId,sheet:ref.sheetId,version:ref.version,fixed:ref.fixed}] : []) : undefined
    const category = tree.get(Number(relId(row.category)))?.category.slug
    return {id:row.id,revision:row.updatedAt,slug:row.slug,name:row.name,
      summary:words(row.summary) || undefined,seriesCode:words(row.seriesCode) || undefined,
      href:req ? '' : root+productPath(row.slug)+(lang==='en'?'?lang=en':''),
      category:category && labels.get(category) ? category : undefined,
      image:limited ? technical?.samples[0]?.image : undefined,
      technical,sample:technical?.samples[0],...(documents && {documents})}
  }
  // Reads using the same studio request must keep its context and transaction
  // intact. Anonymous reads can share work without sharing editor privileges.
  const records:ShowcaseProduct[] = []
  if (preview) {
    for (const row of rows) records.push(await project(row))
  } else records.push(...await Promise.all(rows.map(project)))
  // A page preview grants access to the displayed image only, never the
  // backup cover or photos belonging to a sample below the cut.
  const covers = await productCovers(payload,site,lang,rows.filter((_,i)=>!records[i].image),preview)
  for (const item of records) item.image ??= covers.get(item.id)
  const byId = new Map(records.map(row=>[row.id,row]))
  const featured = selectCatalogue(rows,[],{featuredOnly:true},lang).map(row=>byId.get(row.id)!)
  return {records,categories,featured}
})

export function productShowcase(site:Owner,lang:Locale,preview?:PayloadRequest,
  media?:Map<number,SiteImageChoice>,includeDocumentReferences = false,featuredLimit?:number):Promise<ProductShowcase> {
  const live = site.siteStatus==='active' && site._status==='published'
  if ((featuredLimit !== undefined && !positiveId(featuredLimit)) ||
      !positiveId(site.id) || !validSlug(site.slug) || (!live && (!preview || site.siteStatus!=='staging')) ||
      !moduleEnabled(site,'products') || (lang==='en' && !moduleEnabled(site,'bilingual'))) return Promise.resolve(empty())
  if (preview) {
    const {locale,fallbackLocale,context} = preview
    return catalogue(site.id,site.slug,lang,live,false,preview,media,featuredLimit).finally(() => {
      Object.assign(preview,{locale,fallbackLocale,context})
    })
  }
  return catalogue(site.id,site.slug,lang,live,includeDocumentReferences &&
    moduleEnabled(site,'downloads'),undefined,undefined,featuredLimit)
}
