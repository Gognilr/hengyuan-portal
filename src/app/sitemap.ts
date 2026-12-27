import type { MetadataRoute } from 'next'
import { getPayload, type Payload, type Where } from 'payload'
import config from '@payload-config'
import {portalPublicOrigin} from '@/lib/server/publicOrigin'
import {liveSite,moduleEnabled,postEnabled} from '@/access/publicSite'
import { hasAsciiControl } from '../lib/ascii-controls'
import { dedicated, pageRouteEnabled, routeEnabled } from '../lib/site/routes'
import { addressableProducts, productPath } from '../lib/site/product-routes'
import { postIdentity, visiblePost } from '../lib/site/news'
import { bulletinProjection } from '../lib/site/bulletins'
import type {Site} from '@/payload-types'
export const dynamic='force-dynamic'

type Row={id:number|string;slug?:string|null;updatedAt:string;site?:unknown;name?:string|null;title?:string|null;englishReady?:boolean|null;_status?:string|null;category?:string|null;isHome?:boolean|null;designVersion?:Site['designVersion'];enabledModules?:Site['enabledModules']}
type Collection='sites'|'pages'|'products'|'posts'
const pageSize=50
async function* rows(p:Payload,collection:Collection,where:Where,siteId?:number):AsyncGenerator<Row> {
  let cursor=0
  for(;;){
    const result=await p.find({collection,where:{and:[where,{id:{greater_than:cursor}}]},sort:'id',limit:pageSize,depth:0,
      ...(collection==='posts' && {locale:'zh' as const,fallbackLocale:false as const,draft:false}),
      overrideAccess:false,context:siteId===undefined?{}:{publicSiteScope:siteId,...(collection==='posts' && bulletinProjection)},
      select:{slug:true,updatedAt:true,...(collection==='sites'?{enabledModules:true,designVersion:true}:{site:true}),
        ...(collection==='products'?{name:true,_status:true}:{}),
        ...(collection==='pages'?{isHome:true}:{}),...(collection==='posts'?postIdentity:{})}})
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
  if((!nested&&parts.length!==1)||parts.some(x=>!x||x==='.'||x==='..'||/[\\?#]/.test(x)||hasAsciiControl(x)))throw Error('PORTAL_SITEMAP_INVALID_CONTENT_SLUG')
  return parts.map(encodeURIComponent).join('/')
}
export default async function sitemap():Promise<MetadataRoute.Sitemap> {
  const base=portalPublicOrigin(),p=await getPayload({config}),out:MetadataRoute.Sitemap=[{url:base+'/',priority:1}],seen=new Set([base+'/'])
  function add(path:string,doc:Row,priority:number) {
    const url=base+path
    if(seen.has(url))return // CMS home/static routes have one canonical entry.
    if(out.length>=50000)throw Error('PORTAL_SITEMAP_INDEX_REQUIRED') // never publish a truncated list
    seen.add(url);out.push({url,lastModified:new Date(doc.updatedAt),priority})
  }
  for await (const site of rows(p,'sites',liveSite)){
    const root='/sites/'+segment(site.slug), siteId=Number(site.id)
    add(root,site,0.95)
    for(const sub of Object.keys(dedicated))if(routeEnabled(site,sub))add(root+'/'+sub,site,0.8)
    const published:Where={and:[{_status:{equals:'published'}},{site:{equals:siteId}}]}
    for(const collection of ['pages','products','posts'] as const){
      if(collection==='products'){
        if(!moduleEnabled(site,'products'))continue
        // Do not publish the first owner before all later batches are known.
        const products:Row[]=[]
        for await(const doc of rows(p,collection,published,siteId))products.push(doc)
        for(const doc of addressableProducts(products,siteId)){
          const path=productPath(doc.slug)
          if(path&&doc.name?.trim())add(root+path,doc,0.85)
        }
        continue
      }
      if(collection==='posts'&&!moduleEnabled(site,'news')&&!moduleEnabled(site,'procurement'))continue
      for await(const doc of rows(p,collection,published,siteId)){
        if(collection==='pages'&&(doc.isHome||!pageRouteEnabled(site,doc.slug,false)))continue
        if(collection==='posts'&&(!postEnabled(site,doc.category)||!visiblePost(doc,siteId,'zh')))continue
        add(root+'/'+(collection==='posts'?'news/':'')+segment(doc.slug,collection==='pages'),doc,0.8)
      }
    }
  }
  return out
}
