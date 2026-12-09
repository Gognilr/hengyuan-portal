import type { MetadataRoute } from 'next'
import { getPayload, type Payload, type Where } from 'payload'
import config from '@payload-config'
import {liveSite,moduleEnabled,type Module} from '@/access/publicSite'
import type {Site} from '@/payload-types'
export const dynamic='force-dynamic'

function originForSitemap(){
  const raw=process.env.NEXT_PUBLIC_APP_URL
  if(!raw)throw Error('PORTAL_SITEMAP_ORIGIN_REQUIRED')
  const u=new URL(raw)
  const localHttp=u.protocol==='http:'&&process.env.PORTAL_PROFILE!=='production'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)
  if((u.protocol!=='https:'&&!localHttp)||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('PORTAL_SITEMAP_ORIGIN_INVALID')
  return u.origin
}
type Row={id:number|string;slug?:string|null;updatedAt:string;site?:unknown;isHome?:boolean|null;enabledModules?:Site['enabledModules']}
type Collection='sites'|'pages'|'products'|'posts'
const pageSize=50
async function* rows(p:Payload,collection:Collection,where:Where,siteId?:number):AsyncGenerator<Row> {
  let cursor=0
  for(;;){
    const result=await p.find({collection,where:{and:[where,{id:{greater_than:cursor}}]},sort:'id',limit:pageSize,depth:0,
      overrideAccess:false,context:siteId===undefined?{}:{publicSiteScope:siteId},
      select:{slug:true,updatedAt:true,...(collection==='sites'?{enabledModules:true}:{site:true}),...(collection==='pages'?{isHome:true}:{})}})
    if(!result.docs.length)return
    for(const doc of result.docs as Row[]){
      const id=Number(doc.id)
      if(!Number.isSafeInteger(id)||id<=cursor||(siteId!==undefined&&Number(doc.site)!==siteId))throw Error('PORTAL_SITEMAP_SCOPE_OR_CURSOR_MISMATCH')
      cursor=id;yield doc
    }
    // Independent of the adapter's maxLimit and page count; probe for exhaustion by key.
  }
}
function segment(value:string|undefined|null,nested=false) {
  const parts=(value||'').split('/')
  if((!nested&&parts.length!==1)||parts.some(x=>!x||x==='.'||x==='..'||/[\\?#\u0000-\u001f\u007f]/.test(x)))throw Error('PORTAL_SITEMAP_INVALID_CONTENT_SLUG')
  return parts.map(encodeURIComponent).join('/')
}
export default async function sitemap():Promise<MetadataRoute.Sitemap> {
  const base=originForSitemap(),p=await getPayload({config}),out:MetadataRoute.Sitemap=[{url:base+'/',priority:1}],seen=new Set([base+'/'])
  function add(path:string,doc:Row,priority:number) {
    const url=base+path
    if(seen.has(url))return // CMS home/static routes have one canonical entry.
    if(out.length>=50000)throw Error('PORTAL_SITEMAP_INDEX_REQUIRED') // never publish a truncated list
    seen.add(url);out.push({url,lastModified:new Date(doc.updatedAt),priority})
  }
  for await (const site of rows(p,'sites',liveSite)){
    const root='/sites/'+segment(site.slug), siteId=Number(site.id)
    add(root,site,0.95)
    const list: [string,Module[]][]=[['products',['products','prices']],['news',['news','procurement']],['careers',['careers']],['downloads',['downloads']],['certificates',['certificates']],['suppliers',['suppliers']],['support',['selfService']],['ir',['investorRelations']]]
    for(const [sub,gates] of list)if(gates.some(k=>moduleEnabled(site,k)))add(root+'/'+sub,site,0.8)
    const published:Where={and:[{_status:{equals:'published'}},{site:{equals:siteId}}]}
    for(const collection of ['pages','products','posts'] as const){
      if(collection==='products'&&!moduleEnabled(site,'products'))continue
      if(collection==='posts'&&!moduleEnabled(site,'news')&&!moduleEnabled(site,'procurement'))continue
      for await(const doc of rows(p,collection,published,siteId)){
        if(collection==='pages'&&(doc.isHome||doc.slug==='home'||list.some(([path])=>doc.slug===path)||
             /^(products|news)\/[^/]+$/.test(doc.slug||'')))continue // specific Next routes take precedence over the CMS catch-all
        add(root+'/'+(collection==='products'?'products/':collection==='posts'?'news/':'')+segment(doc.slug,collection==='pages'),doc,collection==='products'?0.85:0.8)
      }
    }
  }
  return out
}
