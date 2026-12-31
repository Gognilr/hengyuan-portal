import { statfs } from 'node:fs/promises'
import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import pkg from '../../../../../package.json'
import { currentAccount } from '@/access/current'
import { privateHeaders } from '@/access/receipt'
import { hasPlatform, positiveId } from '@/access/policy'
import { isPlatformSuperAdmin, siteManagement } from '@/access/site-management'
import { builderSessionScope, sessionMatches } from '@/lib/builder/session'
import { portalPublicOrigin } from '@/lib/server/publicOrigin'
import { managedDomains } from '@/lib/site/domain-mode'
import type { IngressView } from '@/lib/ingress/contract'
import { changeIngress } from '@/lib/ingress/actions'
import { book, observed, status, website, type Book } from '@/lib/ingress/ledger'
import { challenge, IngressError, privateCA, reject, resolverUnavailable, targets } from '@/lib/ingress/evidence'
import { sharedView } from '@/lib/ingress/shared'

export const dynamic='force-dynamic'
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:privateHeaders})
async function input(req:Request):Promise<Record<string,unknown>> {
  const length=Number(req.headers.get('content-length'))
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json'||!req.body||
      !Number.isSafeInteger(length)||length<2||length>160000)reject('请提交有效的证书或设置。',400)
  const reader=req.body.getReader()
  let size=0
  const bytes=Buffer.alloc(length)
  try{
    for(;;){
      const part=await reader.read()
      if(part.done)break
      if(size+part.value.length>length)reject('请求过大。',413)
      bytes.set(part.value,size)
      size+=part.value.length
    }
    const body=JSON.parse(bytes.toString('utf8'))
    if(!body||typeof body!=='object'||Array.isArray(body))reject('请求格式无效。')
    return body
  }catch{reject('请求格式无效。')}
  finally{bytes.fill(0);void reader.cancel().catch(()=>{})}
}
async function services(){
  const disk=await statfs(process.env.PORTAL_MEDIA_DIR||process.cwd()).catch(()=>null)
  return {platform:pkg.version,node:process.version,payload:pkg.dependencies.payload,next:pkg.dependencies.next,
    storage:'本地文件系统',availableBytes:disk?disk.bavail*disk.bsize:null,mailConfigured:false}
}

async function handle(req:Request) {
  try {
    const write=req.method==='POST'
    if(process.env.PORTAL_BUILDER_V1!=='1')reject('工作室未启用。',404)
    if(req.headers.get('sec-fetch-site')==='cross-site'||(write&&(req.headers.get('origin')!==portalPublicOrigin()||
       req.headers.get('x-portal-action')!=='builder')))reject('请求来源无效。',403)
    const payload=await getPayload({config})
    const {user}=await payload.auth({headers:req.headers})
    if(user?.collection!=='users')reject('请登录。',401)
    const tx=await createLocalReq({user,fallbackLocale:false},payload)
    const body=write?await input(req):{}
    const search=new URL(req.url).searchParams
    const raw=write?body.siteId:search.has('siteId')?Number(search.get('siteId')):undefined
    if(raw!==undefined&&!positiveId(raw))reject('无效网站。')
    const siteId=raw as number|undefined
    const authorize=async()=>{
      const actor=await currentAccount(tx)
      if(!actor?._sid)reject('会话已失效。',401)
      const sessionScope=builderSessionScope(payload.secret,actor,actor._sid)
      if(!sessionMatches(sessionScope,req.headers.get('x-builder-session'),false))reject('请重新加载工作室。',403)
      const superAdmin=isPlatformSuperAdmin(actor)
      const permissions=siteId?siteManagement(actor,siteId):{
        superAdmin,read:hasPlatform(actor,'site.lifecycle'),configure:superAdmin,domain:false,
        certificate:superAdmin,deploy:superAdmin,switchTraffic:false}
      if(!permissions.read)reject('无权查看此配置。',403)
      return {siteId,permissions,actorId:String(actor.id),role:actor.role,sessionScope}
    }
    const enabled=managedDomains()
    if(write){
      if(!enabled)reject('未启用独立网关。',503)
      await changeIngress(payload,body,authorize)
    }
    const access=await authorize()
    const site=siteId?await website(payload,siteId):null
    if(siteId&&!site)reject('网站不可用。',404)
    const data:Book=enabled?await book():{version:'0',entries:[],events:[]}
    const gateway=enabled?await status():null
    const shared=await sharedView(enabled&&access.permissions.superAdmin)
    if(data.sharedFingerprint&&shared.fingerprint!==data.sharedFingerprint)shared.error='新证书尚未通过共用入口回读，请检查网关。'
    const rows=data.entries.filter(e=>!siteId||e.siteId===siteId&&e.transfer===site?.transfer)
    const view:IngressView={
      ...access,version:data.version,enabled,gatewayOnline:!!gateway,privateCA:privateCA(),targets:targets(),shared,
      services:siteId?undefined:await services(),
      events:data.events.filter(e=>!siteId||e.siteId===siteId&&rows.some(r=>r.host===e.host)).slice(0,50),
      tasks:rows.filter(e=>!!e.active).map(e=>({siteId:e.siteId,host:e.host,renew:!!e.active?.renew,status:observed(gateway,e)})),
      bindings:!siteId?[]:rows.map(e=>{
        const cert=e.staged||e.active
        return {id:e.id,host:e.host,...challenge(e.id,e.host),verifiedAt:e.verifiedAt,dnsError:e.retryDNS?resolverUnavailable:e.dnsError,
          mode:cert?.mode,renew:cert?.renew??true,route:e.route,deployed:!!e.active&&!e.staged,
          status:observed(gateway,e),uploaded:cert?.uploaded,inspection:e.inspection}
      }),
    }
    return reply(view)
  }catch(e){
    if(e instanceof IngressError)return reply({error:e.message},e.status)
    return reply({error:'入口服务暂不可用，请核对配置和存储状态。'},503)
  }
}

export {handle as GET,handle as POST}
