import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import {moduleEnabled,postEnabled,resolvePublicSite} from '@/access/publicSite'
import {privateMediaDir} from '@/access/mediaStorage'
import {editorialMediaFilter} from '@/access/inbox'
import {hasOriginal,relId} from './records'
import {serveOriginal,unavailable} from './original-response'
import {downloadDocument} from './document-download'
import {productPath} from '../site/product-routes'
import {domainAllows} from '../site/domain-request'
import {visiblePost} from '../site/news'
import {bulletinPolicy,bulletinProjection,bulletinWindow} from '../site/bulletins'
import {bulletinFiles} from './bulletin-files'

export async function downloadOriginal(req:Request, collection:'products'|'documents'|'ir-reports'|'posts', key:string) {
  const query=new URL(req.url).searchParams
  const siteSlug=query.get('site')
  if(!siteSlug || !key || (collection==='products' && !productPath(key))) return unavailable()
  const module={products:'products', documents:'downloads', 'ir-reports':'investorRelations', posts:undefined} as const
  const payload=await getPayload({config})
  if(!await domainAllows(payload,req,{siteSlug})) return unavailable()
  if(collection==='documents') return downloadDocument(payload,query,key)
  const site=await resolvePublicSite(payload,{siteSlug},module[collection])
  if(!site || !moduleEnabled(site,'downloads') ||
      (query.get('lang')==='en' && !moduleEnabled(site,'bilingual'))) return unavailable()
  const bySlug=collection==='products'||collection==='posts'
  const lang=query.get('lang')==='en'?'en':'zh'
  const load=()=>payload.find({collection,overrideAccess:false,depth:0,limit:2,draft:false,
    context:{publicSiteScope:site.id,...(collection!=='products' && bulletinProjection)},
    ...(collection!=='products' && {locale:lang,fallbackLocale:false} as const),
    where:{and:[{site:{equals:site.id}},{[bySlug?'slug':'id']:{equals:key}},...(bySlug?[{_status:{equals:'published'}}]:[])]}})
  const results=await load()
  if(results.docs.length!==1) return unavailable()
  const record:any=results.docs[0]
  if(String(relId(record.site))!==String(site.id) || (collection==='products' && record.slug!==key)) return unavailable()
  if(collection==='posts') {
    if(record.slug!==key || !visiblePost(record,site.id,lang)) return unavailable()
    const current=await resolvePublicSite(payload,{siteSlug,siteId:site.id},'downloads')
    if(!current || !postEnabled(current,record.category)) return unavailable()
  }
  const attachment=(owner:any)=>collection==='posts'?owner.attachments?.find((r:any)=>r.id===query.get('attachment')):owner
  const row=attachment(record)
  const relation=collection==='products'?row?.tdsFile:row?.file
  if(!hasOriginal(row?.originalApproval) || relId(relation)!==row.originalApproval.mediaId) return unavailable()
  if(collection!=='products' && record.bulletin != null) {
    const policy=bulletinPolicy(record.bulletin)
    const allowed=collection==='posts'?['site','lang','attachment','version']:['site','lang','version']
    if(!policy || query.get('version')!==String(policy.revision) || !bulletinWindow(record,lang)?.files ||
        (query.has('lang') && query.get('lang')!==lang) || (collection==='ir-reports' && String(record.id)!==key) ||
        (collection==='posts' && !query.get('attachment')) ||
        [...query.keys()].some(k=>!allowed.includes(k) || query.getAll(k).length!==1)) return unavailable()
    const media=(await bulletinFiles(payload,site.id,[row]))(row)
    if(!media) return unavailable()
    const response=await serveOriginal(row,relation,media,site.id,privateMediaDir())
    if(!response.ok) return response
    // A slow read must not extend an attachment window or a result whose
    // original notice, approved edition or entire module just disappeared.
    const current=await resolvePublicSite(payload,{siteSlug,siteId:site.id},'downloads')
    if(!current || (lang==='en' && !moduleEnabled(current,'bilingual')) ||
        (collection==='ir-reports' ? !moduleEnabled(current,'investorRelations') : !postEnabled(current,record.category))) {
      return unavailable()
    }
    const fresh=await load()
    const owner:any=fresh.docs[0]
    if(fresh.docs.length!==1 || owner.id!==record.id || owner.updatedAt!==record.updatedAt ||
        String(relId(owner.site))!==String(site.id) || bulletinPolicy(owner.bulletin)?.revision!==policy.revision ||
        !bulletinWindow(owner,lang)?.files) return unavailable()
    const live=attachment(owner)
    if(!live || live.originalApproval?.sha256!==row.originalApproval.sha256 ||
        live.originalApproval.mediaId!==row.originalApproval.mediaId || live.originalApproval.issuedAt!==row.originalApproval.issuedAt ||
        live.originalApproval.revision!==row.originalApproval.revision) return unavailable()
    const file=(await bulletinFiles(payload,site.id,[live]))(live)
    return file && file.updatedAt===media.updatedAt && file.filename===media.filename && bulletinWindow(owner,lang)?.files
      ? response : unavailable()
  }
  if(collection!=='products' && query.has('version')) return unavailable()
  // Private PDFs are not anonymously enumerable. Only the already approved owner's exact ID is resolved.
  const editorial = await editorialMediaFilter(await createLocalReq({}, payload), row.originalApproval.mediaId)
  const media=await payload.find({collection:'media',where:{and:[editorial,{id:{equals:relId(relation)}},{site:{equals:site.id}}]},limit:1,depth:0,overrideAccess:true})
  return serveOriginal(row,relation,media.docs[0],site.id,privateMediaDir())
}
