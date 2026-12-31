import { connect, getCACertificates } from 'node:tls'
import { readFile } from 'node:fs/promises'
import type { Payload } from 'payload'
import type { SiteManagementAccess } from '../../access/site-management'
import { publicDomainFiling } from '../builder/filing'
import { portalPublicOrigin } from '../server/publicOrigin'
import { commit, isolate, storePair, verifyResult } from './controller'
import { certificatePair, dnsProof, hostname, nonce, privateCA, reject, targets } from './evidence'
import { audit, book, exclusive, fresh, observed, status, website, type Entry } from './ledger'
import { replaceShared, useDeploymentCertificate } from './shared'

type Body=Record<string,unknown>
type Access={actorId:string;permissions:SiteManagementAccess;siteId?:number}
const actions={
  sharedDefault:['superAdmin','启用部署证书'],
  filing:['configure','选择备案复核域名'],
  bind:['domain','登记域名'],verify:['domain','核验域名'],remove:['domain','解除绑定'],
  upload:['certificate','上传证书'],apply:['certificate','选择托管签发'],inspect:['certificate','核验入口证书'],
  renew:['certificate','调整续期策略'],deploy:['deploy','提交证书部署'],
  activate:['switchTraffic','启用域名'],deactivate:['switchTraffic','停用域名'],shared:['superAdmin','更新共用证书'],
} as const
const conflict=()=>reject('设置已更新，请刷新后重试。',409)

async function inspect(host:string) {
  const ca=process.env.PORTAL_INGRESS_ROOT
  const trusted=ca?[...getCACertificates('default'),await readFile(ca,'utf8')]:undefined
  // Never dial an address supplied by an operator. Probe the configured
  // deployment target with the verified server name and full TLS validation.
  return new Promise<NonNullable<Entry['inspection']>>((resolve,fail)=>{
    const socket=connect({host:targets()[0],port:443,servername:host,ca:trusted,rejectUnauthorized:true})
    socket.once('error',fail)
    socket.setTimeout(6000,()=>socket.destroy(new Error()))
    socket.once('secureConnect',()=>{
      const leaf=socket.getPeerX509Certificate()
      socket.destroy()
      if(!leaf)return fail(new Error())
      resolve({issuer:leaf.issuer,expiresAt:leaf.validToDate.toISOString(),fingerprint:leaf.fingerprint256,at:new Date().toISOString()})
    })
  }).catch(()=>reject('入口未返回可信的匹配证书。请检查部署状态和证书链。',422))
}

export async function changeIngress(payload:Payload,body:Body,authorize:()=>Promise<Access>) {
  if(typeof body.action!=='string'||!Object.hasOwn(actions,body.action))reject('未知操作。')
  const action=body.action as keyof typeof actions
  const shared=action==='shared'||action==='sharedDefault'
  const [permission,label]=actions[action]
  const check=async()=>{
    const user=await authorize()
    if(!user.permissions[permission] || shared!==!user.siteId)reject('没有此操作权限。',403)
    return user
  }
  const {siteId,actorId}=await check()
  const data=await book()
  if(data.version!==body.version)conflict()
  const site=siteId?await website(payload,siteId):undefined
  if(siteId&&!site)reject('当前站点不可用。',404)
  const own=data.entries.filter(r=>r.siteId===siteId&&r.transfer===site?.transfer)
  const selected=own.find(r=>r.id===body.id)
  const needsEntry=!shared&&action!=='bind'
  if(needsEntry&&!selected)reject('请选择本站已登记的域名。',409)
  const host=shared?new URL(portalPublicOrigin()).hostname:action==='bind'?hostname(body.host):selected!.host
  const pair=action==='upload'||action==='shared'?await certificatePair(host,body.certificate,body.privateKey):undefined
  if(['renew','upload','apply'].includes(action)&&typeof body.renew!=='boolean')reject('请选择续期方式。')
  if(action==='activate'&&typeof body.alias!=='boolean')reject('请选择主域名或别名。')
  if(selected&&action!=='verify'&&action!=='remove'&&action!=='deactivate'&&!fresh(selected))reject('请先完成域名归属及解析核验。')
  // Resolve outside the writer lock and re-check the session and epoch afterwards.
  const proof=selected&&['verify','deploy','activate','inspect','renew'].includes(action)?await dnsProof(selected):undefined
  if(proof&&action!=='verify')reject(proof,422)
  const inspection=action==='inspect'?await inspect(host):undefined
  return exclusive(async()=>{
    const {permissions:p}=await check()
    const latest=await book()
    if(data.version!==latest.version)conflict()
    if(shared){
      if(action==='sharedDefault')latest.sharedFingerprint=await useDeploymentCertificate()
      else{
        await replaceShared(pair!)
        latest.sharedFingerprint=pair!.fingerprint
      }
      latest.pendingShared=true
      audit(latest,actorId,label,{siteId:0,host})
    } else {
      const current=await website(payload,siteId!)
      if(!current||!site||current.transfer!==site.transfer) return conflict()
      const rows=latest.entries.filter(e=>e.siteId===siteId&&e.transfer===current.transfer)
      if(action==='bind'){
        if(latest.entries.some(e=>e.host===host))reject('域名已登记，请先解除原绑定。',409)
        const row:Entry={id:nonce(),generation:nonce(),host,siteId:siteId!,transfer:current.transfer,route:'pending'}
        latest.entries.push(row)
        audit(latest,actorId,label,row)
      } else {
        const row=rows.find(e=>e.id===selected?.id)
        if(!row)return conflict()
        const renew=body.renew===true
        const gateway=await status()
        const state=observed(gateway,row)
        switch(action){
          case 'filing':
            if(privateCA())reject('隔离域名不能用于公网备案。')
            for(const candidate of rows)candidate.filingCandidate=candidate===row
            break
          case 'inspect': row.inspection=inspection; break
          case 'verify': verifyResult(rows,row,proof);break
          case 'remove':
            if(row.route!=='pending')reject('请先停用入口再解绑。')
            if(row.active&&!p.deploy)reject('撤下已部署证书需要部署权限。',403)
            latest.entries=latest.entries.filter(e=>e!==row)
            break
          case 'upload':
            row.staged={mode:'upload',renew,certId:await storePair(pair!),
              uploaded:{expiresAt:pair!.expiresAt,fingerprint:pair!.fingerprint}}
            break
          case 'apply': row.staged={mode:'managed',renew};break
          case 'deploy':
            if(!gateway)reject('网关离线，尚未部署。',503)
            if(!row.staged&&!row.active)reject('请先上传证书或选择托管申请。')
            if(row.staged){
              row.active=row.staged
              delete row.staged
              delete row.fingerprint
            }
            row.generation=nonce()
            break
          case 'renew':
            if(!row.active||row.staged)reject('请先完成待处理的证书部署。')
            if(!state?.ready)reject('待网关核验通过后可修改续期计划。')
            if(!p.deploy&&renew&&!row.active.renew)reject('开启自动换证需要部署权限。',403)
            row.fingerprint=state.fingerprint
            row.active.renew=renew
            row.generation=nonce()
            break
          case 'activate': {
            if(!current.live)reject('请先发布并恢复站点。')
            if(!state?.ready||!row.active)reject('请先部署并核验独立证书。')
            const primary=rows.find(other=>other.route==='primary')
            if(body.alias&&(!primary||primary===row||!observed(gateway,primary)?.live))reject('请先启用本站主域名。')
            if(!privateCA()&&!await publicDomainFiling(payload,siteId!,body.alias?primary!.host:host))
              reject('请先在备案与版权中复核、发布当前主域名的备案适用性。')
            if(!body.alias&&primary&&primary!==row)isolate(rows,primary)
            row.route=body.alias?'alias':'primary'
            row.fingerprint=state.fingerprint
            row.generation=nonce()
            break
          }
          case 'deactivate':isolate(rows,row);break
        }
        audit(latest,actorId,proof?label+'未通过':label,row)
      }
    }
    await commit(payload,latest)
  })
}
