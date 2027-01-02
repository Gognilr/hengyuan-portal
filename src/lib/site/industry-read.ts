import { getPayload, type Payload, type Where } from 'payload'
import config from '@payload-config'
import type { Page, Product, Site, Post, Media } from '../../payload-types'
import { moduleEnabled } from '../../access/publicSite'
import type { PortalSite } from '../design/public-model'
import { getAllSites, getSitePage, type LocaleCode } from '../portal-data'
import { relId } from '../trust/records'
import { projectApplications, publicFormNames } from './applications'
import { ruilaiApplicationSections } from './ruilai-application'
import { expandModules } from './context'
import { deliveryDetails, substanceIndex } from './delivery-read'
import { deliveryProjection } from './delivery-projection'
import { publicSupply } from '../builder/supply-public'
import { validFormKey } from '../trust/document-policy'
import { projectTourStops } from './tour-stops'
import { projectJournal } from './journal'
import { postIdentity, visiblePost } from './news'
import { publicDocuments } from '../trust/document-read'
import { gradeOptions, publishedGradeTable } from './materials/grade-matrix'
import { technicalProjection } from './materials/technical-access'
import { publishedTechnical } from './materials/technical-read'
import { projectNotice } from './materials/procurement-notice'
import { bulletinProjection, noticeFields } from './bulletins'
import { memberTargets } from './operation-lists'
import { publicImages } from '../builder/footage-public'
import { outgoingSites } from '../builder/sharing-records'
import { addressableProducts, productPath } from './product-routes'
import { publishedProductOwners } from './product-read'
import { productCovers } from './product-covers'
import { encodeRouteSlug, pageRouteEnabled, validSlug, routeEnabled } from './routes'

// Call only from public route loaders. Authenticated preview and editor requests
// are not eligible for this projection, and never supply linked object records.
function visible(site: Site, locale: LocaleCode) {
  return site.siteStatus === 'active' && site._status === 'published' && validSlug(site.slug) &&
    (locale === 'zh' || moduleEnabled(site,'bilingual'))
}
function scope(site: Site, locale: LocaleCode) {
  return {overrideAccess:false,context:{publicSiteScope:site.id},locale,fallbackLocale:false,
    depth:0,draft:false} as const
}
const published = (site:Site): Where => ({and:[{site:{equals:site.id}},{_status:{equals:'published'}}]})
const ids = (values:unknown[]) => [...new Set(values.map(v=>Number(relId(v))).filter(n=>Number.isSafeInteger(n) && n>0))]

// Consume only the populated relationship from a scoped anonymous read.
// Never infer a stock image or accept a URL from free text in v1.
export function industryImage(site:Site,media: Media | null | number | undefined) {
  if (!media || typeof media !== 'object' || (media.site!=null && Number(relId(media.site))!==site.id) ||
      media.visibility!=='public' || media.purpose!=='editorial' || !['photo','brand'].includes(String(media.category)) ||
      !['image/jpeg','image/png','image/webp'].includes(String(media.mimeType)) || !media.filename ||
      /[/\\]/.test(media.filename) || media.filename.startsWith('.')) return
  return '/api/media/file/'+encodeURIComponent(media.filename)
}

async function issues(site: Site, locale: LocaleCode, year: unknown, path: string, total?:unknown) {
  const payload = await getPayload({config})
  const base = scope(site,locale)
  const {docs} = await payload.find({...base,collection:'pages',sort:'id',limit:0,pagination:false,
    where:{and:[published(site),{or:[{featureKind:{equals:'journalIssue'}},{slug:{equals:'journal'}}]}]},
    select:{site:true,slug:true,_status:true,title:true,pageHero:{summary:true},featureKind:true,
      journalKey:true,journalName:true,issueYear:true,issueNumber:true,issueTotal:true,issueDate:true,
      issueContents:true,archivePostIds:true,coverMedia:true,coverRevision:true,relatedDocuments:true}})
  const pages = docs.map(row=>({...row,summary:row.pageHero?.summary}))
  const descriptor = { id:site.id,slug:site.slug,_status:site._status ?? '',siteStatus:site.siteStatus ?? '',
    downloads:moduleEnabled(site,'downloads'),bilingual:moduleEnabled(site,'bilingual') }
  const selected = path==='journal' ? year : undefined
  // Detect duplicate years/paths over the entire site before narrowing assets.
  const serial = path === 'journal' ? total : undefined
  const preliminary = projectJournal(descriptor,locale,{pages,year:selected,total:serial})
  const root = '/sites/'+site.slug+'/'
  const entries = new Set(preliminary.entries.map(i=>i.href.split('?')[0]))
  const chosen = pages.filter(row=>(path==='journal'||row.slug===path) && entries.has(root+row.slug))
  const docIds = ids(chosen.flatMap(p=>p.relatedDocuments ?? []))
  const covers = ids(chosen.map(p=>p.coverMedia))
  const reports = ids(chosen.flatMap(p => Array.isArray(p.archivePostIds) ? p.archivePostIds : []))
  const [files,images,photos,posts] = await Promise.all([
    descriptor.downloads && docIds.length ? publicDocuments(payload,site.id,locale,{ ids:docIds,journal:true }) : [],
    site.designVersion !== 'v1' && covers.length ? payload.find({...base,collection:'media',limit:0,pagination:false,
      where:{and:[{site:{equals:site.id}},{category:{in:['photo','brand']}},{id:{in:covers}}]},
      select:{site:true,filename:true,alt:true,visibility:true,purpose:true,mimeType:true}}) : null,
    publicImages(payload,site.id,locale,covers),
    moduleEnabled(site,'news') && reports.length ? payload.find({...base,collection:'posts',limit:0,pagination:false,
      where:{and:[published(site),{id:{in:reports}},{category:{in:['company_news','industry_news']}}]},
      select:{...postIdentity,publishedAt:true}}) : null,
  ])
  const data = projectJournal(descriptor,locale,{pages,year:selected,total:serial,photos,
    reports:posts?.docs.filter(p=>visiblePost(p,site.id,locale)).map(p=>({...p})),
    documents:files.map(({row})=>({...row})),media:images?.docs.map(m=>({...m}))})
  if (path==='journal') return {kind:'journal',data} as const
  const issue = data.entries.find(i=>i.href.split('?')[0]===root+path)
  const archiveAvailable = pages.some(p => p.slug === 'journal' && p.site === site.id &&
    p._status === 'published' && p.title?.trim())
  return issue ? {kind:'journal',data:{...data,archiveAvailable,selectedTotal:issue.total && total === String(issue.total)
    ? issue.total : undefined},issue} as const : null
}

type Snapshot = Pick<Product,'id'|'site'|'slug'|'name'|'updatedAt'|'_status'|'substanceId'|'forms'|'entryKind'>
const productFields = {site:true,_status:true,slug:true,name:true,updatedAt:true,substanceId:true,forms:true,entryKind:true} as const

function productScope(site:Site,locale:LocaleCode) {
  return {...scope(site,locale),context:{publicSiteScope:site.id,...deliveryProjection}}
}

async function applicationTargets(payload:Payload,site:Site,locale:LocaleCode,page:Page) {
  const selected = ids(page.relatedProducts ?? [])
  if (!moduleEnabled(site,'products') || !selected.length) return []
  const {docs} = await payload.find({...productScope(site,locale),collection:'products',limit:0,pagination:false,
    where:{and:[published(site),{id:{in:selected}}]},select:productFields})
  const owners = await publishedProductOwners(payload,site.id,locale,docs.map(row => row.slug))
  return docs.filter(row => owners.get(row.slug) === row.id)
}

async function applications(payload:Payload,site:Site,locale:LocaleCode,products:readonly Snapshot[],page?:Page) {
  const pages = page ? [page] : (await payload.find({...scope(site,locale),collection:'pages',
    limit:0,pagination:false,sort:'id',
    where:{and:[published(site),{featureKind:{equals:'application'}}]},
    select:{site:true,_status:true,featureKind:true,relatedProducts:true,slug:true,title:true,
      applicationForms:true,isHome:true,pageHero:{summary:true}}})).docs
  const supply = await publicSupply(payload,site.id,products.filter(row => row.entryKind !== 'service'))
  return projectApplications({site,locale,pages,products,supply})
}

/** Match the listing's actual versions. The legacy display read can contain
 * fallback content and populated relations, neither can authorize a form. */
export async function readIndustryCatalogue(site:Site,locale:LocaleCode,inventory:readonly Product[]) {
  if (!visible(site,locale) || !moduleEnabled(site,'products') || !inventory.length) return []
  const payload = await getPayload({config})
  const revisions = new Map(inventory.map(p => [p.id,p.updatedAt]))
  const {docs} = await payload.find({...productScope(site,locale),collection:'products',limit:0,pagination:false,
    where:published(site),select:productFields})
  const products = addressableProducts(docs,site.id).filter(p => p.name?.trim() && revisions.get(p.id) === p.updatedAt)
  const [graph,substances] = await Promise.all([
    applications(payload,site,locale,products),substanceIndex(payload,site.id,locale,products.filter(p => p.entryKind !== 'service')),
  ])
  const identities = new Map(products.map(p => [p.id,substances.get(p.substanceId ?? 0)]))
  return graph.products.map(target => ({...target,substance:target.service ? undefined : identities.get(target.id)}))
}

export async function readIndustryPage(site:Site & Pick<PortalSite,'identity'>, path:string, locale:LocaleCode, year?: unknown,total?:unknown) {
  if (!visible(site,locale) || !routeEnabled(site,path) ||
      !/^(journal(\/[^/]+)?|applications\/[^/]+|tour|members)$/.test(path)) return null
  const page = await getSitePage(site.id,path,locale,undefined,site.slug,true) as Page | null
  if (!page || page._status!=='published' || page.site!==site.id || page.slug!==path || !page.title?.trim()) return null
  if (path==='journal' || (path.startsWith('journal/') && page.featureKind==='journalIssue')) {
    return issues(site,locale,year,path,total)
  }
  if (path==='members') {
    if (site.designVersion === 'v1') {
      const destinations = await outgoingSites(await getPayload({config}),String(site.id),site.slug,locale)
      return {kind:'members',data:destinations.flatMap(row => row.targetSiteId ? [{
        id:row.targetSiteId,slug:row.href.slice('/sites/'.length),name:row.title,shortName:row.title,
        href:row.href+(locale === 'en' ? '?lang=en' : '')}] : [])} as const
    }
    return {kind:'members',data:memberTargets(site,await getAllSites(locale),locale)} as const
  }
  if (path==='tour') {
    const data=projectTourStops({site,page,locale,stops:(page.tourStops??[]).map(p=>({
      key:p.key,title:p.title,body:p.body,order:p.sortOrder,
    }))})
    if (!data) return null
    const points = page.tourStops ?? []
    const photos = ids(points.map(p => p.image))
    const reading = ids(points.map(p => p.readingPageId))
    if (!photos.length && !reading.length) return {kind:'tour',data} as const
    const payload = await getPayload({config})
    const images = await publicImages(payload,site.id,locale,photos)
    const targets = reading.length ? (await payload.find({...scope(site,locale),collection:'pages',limit:0,pagination:false,
      where:{and:[published(site),{id:{in:reading}}]},
      select:{site:true,_status:true,title:true,slug:true,isHome:true}})).docs : []
    return {kind:'tour',data:{...data,points:data.points.map(point => {
      const source = points.find(p => p.key === point.key)
      const image = images.get(Number(relId(source?.image)))
      const target = targets.find(p => p.id === source?.readingPageId && p.id !== page.id &&
        p.site === site.id && p._status === 'published' && p.title?.trim() && pageRouteEnabled(site,p.slug,!!p.isHome))
      return {...point,...(site.designVersion==='v1' && site.identity?.key==='ruilai' && source?.image && {assignedImage:true}),
        ...(image && image.revision === source?.imageRevision && {
        image:{src:image.src,alt:image.alt || point.title}}),
        ...(target && {reading:{title:target.title,href:'/sites/'+site.slug+
          (target.isHome ? '' : '/'+encodeRouteSlug(target.slug))+(locale === 'en' ? '?lang=en' : '')}})}
    })}} as const
  }
  if (page.featureKind!=='application') return null
  const payload = await getPayload({config})
  const products = await applicationTargets(payload,site,locale,page)
  const graph = await applications(payload,site,locale,products,page)
  const data=graph.applications.find(row=>row.id===page.id)
  if (data && site.designVersion==='v1' && site.identity?.key==='ruilai' && page.pageRole && page.layout?.length) {
    const sections = ruilaiApplicationSections({layout:page.layout,locale,pageRole:page.pageRole,
      leadMode:page.leadMode ?? 'auto',enabledModules:expandModules(site)})
    if (sections) return {kind:'application',data:{...data,sections}} as const
  }
  return data ? {kind:'application',data} as const : null
}

export async function readProductCover(site:Site, current:Product, locale:LocaleCode) {
  if (!visible(site,locale) || !moduleEnabled(site,'products') || current._status !== 'published' ||
      !current.image || Number(relId(current.site)) !== site.id) return
  const covers = await productCovers(await getPayload({config}),site.id,locale,[current])
  return covers.get(current.id)
}

export async function readIndustryProduct(site: Site, current: Product, locale: LocaleCode, selection: string[], requestedForm?: unknown) {
  const path = productPath(current.slug)
  const formKey = validFormKey(requestedForm) ? requestedForm : undefined
  if (!visible(site,locale) || !moduleEnabled(site,'products') || current._status!=='published' ||
      !path || Number(relId(current.site))!==site.id || (requestedForm !== undefined && !formKey)) return null
  // Re-read a depth-zero snapshot so no populated relationship or content in
  // the wrong language can be mistaken for a current approval.
  const payload=await getPayload({config})
  const {docs}=await payload.find({...productScope(site,locale),collection:'products',limit:0,pagination:false,
    where:{and:[published(site),{slug:{equals:current.slug}}]},
    context:{publicSiteScope:site.id,...deliveryProjection,...technicalProjection},
    select:{...productFields,grades:true,specMatrix:true,applications:true,technicalData:true}})
  const doc=addressableProducts(docs,site.id).find(row => row.slug===current.slug)
  if (!doc || doc.id!==current.id || doc.updatedAt!==current.updatedAt ||
      (site.designVersion==='v1' && !doc.name?.trim()) ||
        (formKey !== undefined && (doc.entryKind === 'service' || !publicFormNames(doc.forms).has(formKey)))) return null
  // Use the authorized localized snapshot for display (including the legacy
  // locale policy). Only the depth-zero graph may contribute relationships.
  const source=site.designVersion==='v1' ? doc : current
  const table=publishedGradeTable({productId:doc.id,revision:doc.updatedAt,
    grades:formKey || doc.entryKind === 'service' ? [] : source.grades,
    specMatrix:formKey || doc.entryKind === 'service' ? [] : source.specMatrix},selection)
  const service = doc.entryKind === 'service'
  const technical = formKey || service ? undefined : await publishedTechnical(payload,site.id,locale,doc)
  // A slow PDF read cannot extend a supply decision or an application link.
  const facts=service ? undefined : await deliveryDetails(payload,site,locale,doc,formKey)
  const graph=await applications(payload,site,locale,[doc])
  const product=graph.products.find(row=>row.id===doc.id && row.formKey === formKey)
  if (!product) {
    if (formKey !== undefined) return null
    return {product:{id:doc.id,title:current.name,href:'/sites/'+site.slug+path+(locale==='en'?'?lang=en':''),
      supplyState:'unverified' as const,applications:[],formKey:undefined,...(service && {service:true as const})},table,
      grades:service ? [] : gradeOptions(source.grades),delivery:undefined,technical}
  }
  if (!facts) return {product,table,grades:[],delivery:undefined,technical}
  const choices=graph.products.map(({title,href,formKey}) => ({title,href,formKey}))
  const delivery={...facts,choices}
  return {product,table,grades:formKey ? [] : gradeOptions(source.grades),delivery,technical}
}

export async function readIndustryNotice(site:Site, post:Post, locale:LocaleCode) {
  if (!visible(site,locale) || !moduleEnabled(site,'procurement') ||
      (post.category!=='procurement' && post.category!=='disclosure') ||
      Number(relId(post.site))!==site.id || post._status!=='published') return null
  const payload=await getPayload({config})
  const {docs}=await payload.find({...scope(site,locale),collection:'posts',limit:0,pagination:false,
    context:{publicSiteScope:site.id,...bulletinProjection},sort:['-publishedAt','-id'],
    where:{and:[published(site),{category:{equals:post.category}}]},select:{...noticeFields,deadline:true}})
  const current=docs.find(row=>row.id===post.id && row.updatedAt===post.updatedAt)
  const notice=projectNotice({siteId:site.id,siteSlug:site.slug,locale,procurementEnabled:true},
    current,docs)
  return notice.state==='unavailable' ? null : notice
}
