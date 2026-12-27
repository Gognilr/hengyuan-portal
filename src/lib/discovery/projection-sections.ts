import type { Payload, PayloadRequest } from 'payload'
import type { Site } from '../../payload-types'
import { words } from '../design/text'
import { bulletinPolicy, bulletinProjection, bulletinWindow } from '../site/bulletins'
import { catalogueTerms, readCatalogueTerms } from '../site/catalogue-contract'
import { expandModules } from '../site/context'
import { completeModuleLocale } from '../site/module-locale'
import { dedicated, routeEnabled } from '../site/routes'
import { certificateDay, publicCertificate } from '../trust/certificate'
import { approvedTargets, currentDocument, documentProjection, validTargets, type DocumentProduct } from '../trust/document-policy'
import { documentProducts } from '../trust/document-read'
import type { IndexEntry } from './projection'

type Section = keyof typeof dedicated
type SiteRead = Pick<Site,'id'|'slug'|'updatedAt'|'designVersion'|'enabledModules'|'catalogTerms'>

/** The public destination of a library item is its section, not a file or
 * submission endpoint. Only include names and text the section itself shows. */
export async function indexSections(payload:Payload,site:SiteRead,lang:'zh'|'en',
  details:IndexEntry[],hasServices:boolean,transactionID?:PayloadRequest['transactionID'],metadataOnly=false):Promise<IndexEntry[]> {
  const en = lang === 'en'
  const enabled = expandModules(site)
  const labels:Record<Section,string> = {
    products:!enabled.products ? (en ? 'Reference prices' : '参考报价') :
      readCatalogueTerms(site.catalogTerms)?.[lang]?.title || (enabled.prices && !hasServices
        ? (en ? 'Products and prices' : '产品与报价') : catalogueTerms(site,lang,hasServices).title),
    news:!enabled.procurement ? (en ? 'News' : '新闻动态') : enabled.news
      ? (en ? 'News and public notices' : '新闻与公告') : (en ? 'Procurement and disclosures' : '招采与公示'),
    careers:en ? 'Careers' : '人才招聘',
    downloads:en ? 'Document library' : '资料下载',
    certificates:en ? 'Certificates and patents' : '资质证书与专利',
    suppliers:en ? 'Supplier services' : '供应商服务',
    support:en ? 'Self-service and FAQs' : '自助服务与常见问题',
    ir:en ? 'Investor relations' : '投资者关系',
  }
  const entries = new Map<Section,IndexEntry>()
  for (const key of Object.keys(labels) as Section[]) {
    if (!routeEnabled(site,key)) continue
    entries.set(key,{kind:'section',id:site.id,updatedAt:site.updatedAt,badge:en ? 'Section' : '栏目',
      title:labels[key],subtitle:'',terms:[],href:'/sites/' + site.slug + '/' + key + (en ? '?lang=en' : '')})
  }
  function include(key:Section,updatedAt:string,...terms:unknown[]) {
    const entry = entries.get(key)
    if (!entry) return
    if (Date.parse(updatedAt) > Date.parse(entry.updatedAt)) entry.updatedAt = updatedAt
    entry.terms.push(...terms.map(words).filter(Boolean))
  }
  for (const row of details) {
    if (row.kind === 'product') include('products',row.updatedAt)
    if (row.kind === 'post') include('news',row.updatedAt)
  }
  if (metadataOnly) return [...entries.values()]
  const context = {publicSiteScope:site.id}
  const base = () => ({locale:lang,fallbackLocale:false,context:{...context},overrideAccess:false,depth:0,draft:false,
    ...(transactionID ? {req:{transactionID}} : {}),
    where:{site:{equals:site.id}},limit:0,pagination:false,sort:'id'} as const)
  const [jobs,faqs,certificates,reports,documents] = await Promise.all([
    enabled.careers ? payload.find({...base(),collection:'jobs',
      select:{site:true,publicationState:true,title:true,jobCode:true,department:true,location:true,
        responsibilities:true,requirements:true,updatedAt:true}}) : null,
    enabled.selfService ? payload.find({...base(),collection:'faqs',
      select:{site:true,question:true,answer:true,updatedAt:true}}) : null,
    enabled.certificates ? payload.find({...base(),collection:'certificates'}) : null,
    enabled.investorRelations ? payload.find({...base(),collection:'ir-reports',context:{...context,...bulletinProjection},
      select:{site:true,title:true,summary:true,bulletin:true,reportCode:true,publishedAt:true,updatedAt:true}}) : null,
    enabled.downloads ? payload.find({...base(),collection:'documents',context:{...context,...documentProjection},
      select:{site:true,publicationState:true,accessMode:true,revision:true,sourceRef:true,license:true,issuedAt:true,
        expiresAt:true,withdrawnAt:true,applicability:true,category:true,docCode:true,version:true,title:true,
        summary:true,languageTag:true,publishedAt:true,updatedAt:true,createdAt:true}}) : null,
  ])
  for (const row of jobs?.docs ?? []) {
    if (row.site === site.id && row.publicationState === 'approved' && completeModuleLocale('jobs',row)) {
      include('careers',row.updatedAt,row.title,row.jobCode,row.department,row.location,row.responsibilities,row.requirements)
    }
  }
  for (const row of faqs?.docs ?? []) {
    if (row.site === site.id && completeModuleLocale('faqs',row)) include('support',row.updatedAt,row.question,row.answer)
  }
  const today = certificateDay()
  for (const row of certificates?.docs ?? []) {
    if (row.site !== site.id || !completeModuleLocale('certificates',row)) continue
    const item = publicCertificate(row,today)
    if (item) include('certificates',row.updatedAt,item.title,item.certCode,item.issuer,item.holder,item.scope)
  }
  for (const row of reports?.docs ?? []) {
    const availability = bulletinWindow(row,lang)
    if (!availability || row.site !== site.id || !completeModuleLocale('ir-reports',row)) continue
    include('ir',row.updatedAt,row.title,row.reportCode,
      !availability.archived && row.summary,!availability.archived && bulletinPolicy(row.bulletin)?.correction)
  }
  // A description has a separate grant from an original. Reuse the live
  // applicability and publication checks without opening private PDF bytes.
  const docs = documents?.docs ?? []
  const products = enabled.products && docs.some(row => validTargets(row.applicability) && row.applicability.length)
    ? await documentProducts(payload,site.id,lang,transactionID) : new Map<number,DocumentProduct>()
  for (const row of docs) {
    if (!currentDocument(row,site.id,lang) || !completeModuleLocale('documents',row) ||
        !approvedTargets(row.category,row.applicability,products)) continue
    include('downloads',row.updatedAt,row.title,row.docCode,row.summary,row.version)
  }
  return [...entries.values()]
}
