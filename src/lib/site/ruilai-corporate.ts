import { getPayload, type Payload } from 'payload'
import config from '@payload-config'
import { sql } from '@payloadcms/db-sqlite'
import type { RuilaiOwner as Owner } from '../../components/site/ruilai-d/model'
import { field, type SearchParams } from '../../components/site/operation-paths'
import { moduleEnabled } from '../../access/publicSite'
import { getSiteCertificates } from '../portal-data'
import type { Locale } from '../design/public-model'
import { knownProduction } from '../builder/delivery-contract'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { sharedDownload } from '../builder/sharing-contract'
import { sharedDocuments } from '../builder/sharing-public'
import { firstRow } from '../builder/store'
import { documentLink, validTargets } from '../trust/document-policy'
import { publicDocuments } from '../trust/document-read'
import { publicFormNames } from './applications'
import { deliveryProjection } from './delivery-projection'
import { substanceIndex } from './delivery-read'
import { technicalProjection } from './materials/technical-access'
import type { PublicTechnicalSheet } from './materials/technical-contract'
import { technicalTables } from './materials/technical-projection'
import { completeModuleLocale } from './module-locale'
import { addressableProducts, productFormHref, productPath } from './product-routes'
import { validSlug } from './routes'

export type ResearchProduct = {
  id:number;slug:string;form?:string;href:string;title:string;parent:string
  substance?:{name:string;cas:string;formula:string}
  produced:boolean;sheets:PublicTechnicalSheet[]
}
export type ResearchFile = {
  id:string;title:string;summary?:string|null;category:string;code?:string|null;version:string
  language:string;targets:string[];expiresAt?:string|null;sourceName?:string;href?:string
  scope:{id:number;form?:string;href?:string}[]
}
export type RuilaiResearchData = {
  products:ResearchProduct[];files:ResearchFile[];withdrawn?:boolean
  certificates?:{id:number;certCode:string;title:string}[]
}

async function catalogue(payload:Payload,site:Owner,locale:Locale):Promise<ResearchProduct[]> {
  if (!moduleEnabled(site,'products')) return []
  const {docs} = await payload.find({collection:'products',locale,fallbackLocale:false,depth:0,draft:false,
    overrideAccess:false,context:{publicSiteScope:site.id,...deliveryProjection,...technicalProjection},
    limit:0,pagination:false,sort:'id',where:{and:[{site:{equals:site.id}},{_status:{equals:'published'}}]},
    select:{site:true,_status:true,slug:true,name:true,entryKind:true,forms:true,substanceId:true,
      applications:true,grades:true,technicalData:true}})
  const rows = addressableProducts(docs,site.id).filter(row=>row.site===site.id && row.entryKind!=='service' &&
    hasVisiblePublicationText(row.name))
  const identities = await substanceIndex(payload,site.id,locale,rows)
  return rows.flatMap((row):ResearchProduct[]=>{
    const href = '/sites/'+site.slug+productPath(row.slug)+(locale==='en'?'?lang=en':'')
    const common = {id:row.id,slug:row.slug,parent:row.name,substance:identities.get(row.substanceId ?? 0)}
    // A grade or application column on a parent is never evidence for a form.
    const forms = Array.from(publicFormNames(row.forms),([form,title])=>{
      const record = row.forms?.find(candidate=>candidate.key===form)
      return {...common,form,title,href:productFormHref(href,form),sheets:[],
        produced:knownProduction(record?.producedAt,record?.productionRef)}
    })
    return [{...common,title:row.name,href,produced:false,sheets:technicalTables(row,locale)},...forms]
  })
}

async function library(payload:Payload,site:Owner,lang:Locale):Promise<ResearchFile[]> {
  if (!moduleEnabled(site,'downloads')) return []
  const [local,shared] = await Promise.all([
    publicDocuments(payload,site.id,lang),sharedDocuments(payload,String(site.id),site.slug,lang),
  ])
  const files = local.flatMap(({row,targets,available,target}):ResearchFile[]=>{
    const {version,languageTag} = row
    const applicability:unknown = row.applicability
    if (!version || !languageTag || !completeModuleLocale('documents',row) || !validTargets(applicability)) return []
    return [{id:String(row.id),title:row.title,summary:row.summary,category:row.category,code:row.docCode,
      version,language:languageTag,targets,expiresAt:row.expiresAt,
      href:available ? documentLink(site.slug,row.id,version,lang,target) : undefined,
      scope:applicability.map(binding=>({id:binding.productId,form:binding.formKey ?? undefined,
        href:available ? documentLink(site.slug,row.id,version,lang,binding) : undefined}))}]
  })
  // A sharing grant describes its original source. Never match its labels to
  // a local product or promote the source's targets to local form grants.
  for (const file of shared) files.push({
    id:file.id,title:file.title,summary:file.summary,category:file.category,code:file.docCode,
    version:file.version,language:file.languageTag,targets:file.targets,sourceName:file.sourceName,
    expiresAt:file.expiresAt,href:sharedDownload(site.slug,file.shareId,file.shareVersion,lang),scope:[],
  })
  return files.sort((a,b)=>a.title.localeCompare(b.title,lang))
}

// The legacy download route returns 410 only for a previously public
// original. The reading page must not turn any other miss into a disclosure.
async function withdrawnEdition(payload:Payload,site:Owner,lang:Locale,sp:SearchParams,products:ResearchProduct[]) {
  const id = field(sp.doc),version = field(sp.version)
  if (!moduleEnabled(site,'downloads') || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) || !version) return false
  const target = products.find(p=>p.slug===sp.product && p.form===sp.form)
  if ((sp.product!==undefined || sp.form!==undefined) && !target) return false
  const previous = await firstRow(payload.db.drizzle,sql`
    SELECT 1 FROM documents d WHERE d.site_id=${site.id} AND d.id=${Number(id)} AND d.version=${version}
      AND d.publication_state='withdrawn' AND d.withdrawn_at IS NOT NULL AND d.published_at IS NOT NULL
      AND d.access_mode='download' AND d.language_tag IN (${lang},'zh-en')
      ${target ? sql`AND EXISTS (SELECT 1 FROM json_each(d.applicability) WHERE
        json_extract(value,'$.productId')=${target.id} AND json_extract(value,'$.formKey') IS ${target.form ?? null})` : sql``}`)
  return !!previous
}

export async function readRuilaiResearch(site:Owner,lang:Locale,sp:SearchParams={}):Promise<RuilaiResearchData> {
  if (site.identity?.key!=='ruilai' || site.designVersion!=='v1' || site.siteStatus!=='active' ||
      site._status!=='published' || !validSlug(site.slug) || (lang==='en' && !moduleEnabled(site,'bilingual'))) {
    return {products:[],files:[]}
  }
  const payload = await getPayload({config})
  const [products,files,systems] = await Promise.all([catalogue(payload,site,lang),library(payload,site,lang),
    sp.view==='RD92' && moduleEnabled(site,'certificates') ? getSiteCertificates(site.id,lang) : undefined])
  const certificates = systems?.filter(row=>row.category==='system' && (row.term==='current' || row.term==='expiring'))
    .map(({id,certCode,title})=>({id,certCode,title}))
  return {products,files,certificates,withdrawn:await withdrawnEdition(payload,site,lang,sp,products)}
}
