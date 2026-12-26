import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import {moduleEnabled,postEnabled,resolvePublicSite} from '@/access/publicSite'
import {privateMediaDir} from '@/access/mediaStorage'
import {editorialMediaFilter} from '@/access/inbox'
import {hasOriginal,relId} from './records'
import {serveOriginal,unavailable} from './original-response'
import {downloadDocument} from './document-download'
import {productPath} from '../site/product-routes'
import {visiblePost} from '../site/news'

export async function downloadOriginal(req:Request, collection:'products'|'documents'|'ir-reports'|'posts', key:string) {
  const query=new URL(req.url).searchParams
  const siteSlug=query.get('site')
  if(!siteSlug || !key || (collection==='products' && !productPath(key))) return unavailable()
  const module={products:'products', documents:'downloads', 'ir-reports':'investorRelations', posts:undefined} as const
  const payload=await getPayload({config})
  if(collection==='documents') return downloadDocument(payload,query,key)
  const site=await resolvePublicSite(payload,{siteSlug},module[collection])
  if(!site || !moduleEnabled(site,'downloads') ||
      (query.get('lang')==='en' && !moduleEnabled(site,'bilingual'))) return unavailable()
  const bySlug=collection==='products'||collection==='posts'
  const lang=query.get('lang')==='en'?'en':'zh'
  const results=await payload.find({collection,overrideAccess:false,depth:0,limit:2,draft:false,context:{publicSiteScope:site.id},
    ...(collection==='posts' && {locale:lang,fallbackLocale:false} as const),
    where:{and:[{site:{equals:site.id}},{[bySlug?'slug':'id']:{equals:key}},...(bySlug?[{_status:{equals:'published'}}]:[])]}})
  if(results.docs.length!==1) return unavailable()
  const record:any=results.docs[0]
  if(String(relId(record.site))!==String(site.id) || (collection==='products' && record.slug!==key)) return unavailable()
  if(collection==='posts') {
    if(record.slug!==key || !visiblePost(record,site.id,lang)) return unavailable()
    const current=await resolvePublicSite(payload,{siteSlug,siteId:site.id},'downloads')
    if(!current || !postEnabled(current,record.category)) return unavailable()
  }
  const row=collection==='posts'?record.attachments?.find((r:any)=>r.id===query.get('attachment')):record
  const relation=collection==='products'?row?.tdsFile:row?.file
  if(!hasOriginal(row?.originalApproval) || relId(relation)!==row.originalApproval.mediaId) return unavailable()
  // Private PDFs are not anonymously enumerable. Only the already approved owner's exact ID is resolved.
  const editorial = await editorialMediaFilter(await createLocalReq({}, payload), row.originalApproval.mediaId)
  const media=await payload.find({collection:'media',where:{and:[editorial,{id:{equals:relId(relation)}},{site:{equals:site.id}}]},limit:1,depth:0,overrideAccess:true})
  return serveOriginal(row,relation,media.docs[0],site.id,privateMediaDir())
}
