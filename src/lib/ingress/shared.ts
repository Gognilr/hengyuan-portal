import { connect } from 'node:tls'
import { isIP } from 'node:net'
import { join } from 'node:path'
import { mkdir, chmod, readFile, readdir, rmdir, unlink } from 'node:fs/promises'
import { X509Certificate } from 'node:crypto'
import { portalPublicOrigin } from '../server/publicOrigin'
import type { IngressView } from './contract'
import { nonce, reject, type certificatePair } from './evidence'
import { replace } from './ledger'

// The app can only read the public leaf of the proxy's deployment certificate.
export async function deploymentCertificate() {
  const file=process.env.PORTAL_SHARED_DEFAULT
  if(!file)return
  const leaf=new X509Certificate(await readFile(file))
  const host=new URL(portalPublicOrigin()).hostname
  if(!(isIP(host)?leaf.checkIP(host):leaf.checkHost(host)) ||
      leaf.validFromDate.getTime()>Date.now() || leaf.validToDate.getTime()<=Date.now())return
  return leaf.fingerprint256
}

export async function useDeploymentCertificate() {
  const dir=process.env.PORTAL_SHARED_DIR
  const fingerprint=await deploymentCertificate()
  if(!dir||!process.env.PORTAL_SHARED_PROXY||!fingerprint)reject('部署证书未配置、已到期或与当前地址不符。')
  await replace(join(dir,'request'),'default\n',0o640)
  return fingerprint
}

export async function pruneShared(expected:string) {
  const dir=process.env.PORTAL_SHARED_DIR
  if(!dir || (await sharedView(false)).fingerprint!==expected)return false
  const keep=(await readFile(join(dir,'request'),'utf8')).trim()
  if(keep!=='default'&&!/^[a-f0-9]{32}$/.test(keep))return false
  for(const item of await readdir(dir,{withFileTypes:true})){
    if(!item.isDirectory() || !/^[a-f0-9]{32}$/.test(item.name)||item.name===keep)continue
    for(const filename of ['site.key','site.crt'])await unlink(join(dir,item.name,filename)).catch(()=>{})
    await rmdir(join(dir,item.name))
  }
  return true
}

// The probe always dials the configured internal reverse proxy. Its peer may
// be a self-signed loopback certificate. Report its identity, never trust it
// as proof of domain ownership or as a root CA.
export async function sharedView(admin:boolean):Promise<IngressView['shared']> {
  const origin=portalPublicOrigin()
  const url=new URL(origin)
  const canReplace=admin && !!process.env.PORTAL_SHARED_DIR && !!process.env.PORTAL_SHARED_PROXY
  const basic={origin,canReplace,defaultFingerprint:canReplace?await deploymentCertificate().catch(()=>undefined):undefined}
  const proxy=process.env.PORTAL_SHARED_PROXY
  if(!proxy||url.protocol!=='https:')return basic
  return new Promise(resolve=>{
    const socket=connect({host:proxy,port:Number(url.port||443),rejectUnauthorized:false,
      servername:isIP(url.hostname)?undefined:url.hostname})
    const fail=()=>{socket.destroy();resolve({...basic,error:'共用入口无法核验。'})}
    socket.setTimeout(3000,fail)
    socket.on('error',fail)
    socket.once('secureConnect',()=>{
      const leaf=socket.getPeerX509Certificate()
      if(!leaf)return fail()
      const match=isIP(url.hostname)?leaf.checkIP(url.hostname):leaf.checkHost(url.hostname)
      resolve({...basic,issuer:leaf.issuer,expiresAt:leaf.validToDate.toISOString(),fingerprint:leaf.fingerprint256,
        ...(!match||leaf.validFromDate.getTime()>Date.now()||leaf.validToDate.getTime()<=Date.now()?{error:'证书地址或时间不匹配。'}:{})})
      socket.destroy()
    })
  })
}

export async function replaceShared(pair:Awaited<ReturnType<typeof certificatePair>>) {
  const dir=process.env.PORTAL_SHARED_DIR
  if(!dir||!process.env.PORTAL_SHARED_PROXY)reject('当前入口尚未配置共用证书部署服务。',503)
  const id=nonce()
  const path=join(dir,id)
  await mkdir(path,{mode:0o750})
  await chmod(path,0o2750)
  await replace(join(path,'site.crt'),pair.certificate,0o640)
  await replace(join(path,'site.key'),pair.privateKey,0o640)
  await replace(join(dir,'request'),id+'\n',0o640)
}
