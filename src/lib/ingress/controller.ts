import type { Payload } from 'payload'
import { join } from 'node:path'
import { mkdir, readdir, unlink } from 'node:fs/promises'
import { publicDomainFiling } from '../builder/filing'
import { pruneShared } from './shared'
import { portalPublicOrigin } from '../server/publicOrigin'
import { managedDomains } from '../site/domain-mode'
import { audit, book, exclusive, folder, fresh, observed, replace, save, status, website, type Book, type Entry } from './ledger'
import { dnsProof, hostname, nonce, privateCA, reject, resolverUnavailable, type certificatePair } from './evidence'

export type Pair=Awaited<ReturnType<typeof certificatePair>>
export async function storePair(pair:Pair) {
  const id=nonce(),dir=join(folder(),'certs')
  await mkdir(dir,{recursive:true,mode:0o700})
  await replace(join(dir,id+'.key'),pair.privateKey)
  await replace(join(dir,id+'.crt'),pair.certificate)
  return id
}

export function isolate(rows:Entry[],row:Entry) {
  const wasPrimary=row.route==='primary'
  for (const other of rows) {
    if (other!==row && !(wasPrimary&&other.siteId===row.siteId&&other.route==='alias'))continue
    other.route='pending'
    other.generation=nonce()
  }
}

export function verifyResult(rows:Entry[],row:Entry,error?:string) {
  row.checked=Date.now()
  if(error===resolverUnavailable && row.verifiedAt){
    row.retryDNS=true
    return
  }
  delete row.retryDNS
  if(error){
    isolate(rows,row)
    row.dnsError=error
    delete row.verifiedAt
    // Restoring a TXT record alone must not re-enable a stopped job.
    if(row.active)row.staged??=row.active
    delete row.active
  } else {
    row.verifiedAt=new Date().toISOString()
    delete row.dnsError
  }
}

// Never build a live route from the site's display domain. Re-read the
// publication and ownership epoch on every lease, including after restarts.
export async function publishPlan(payload:Payload,data:Book) {
  const entries=[]
  for(const row of data.entries){
    if (!row.active||!fresh(row)) continue
    const site=await website(payload,row.siteId)
    if(!site||site.transfer!==row.transfer)continue
    if(hostname(row.host)!==row.host)reject('入口环境与绑定域名不一致。')
    const primary=data.entries.find(r=>r.siteId===row.siteId&&r.transfer===row.transfer&&r.route==='primary'&&fresh(r)&&r.active)
    const live=!!(site.live && row.route!=='pending' && primary &&
      (privateCA() || await publicDomainFiling(payload,row.siteId,primary.host)))
    entries.push({id:row.id,generation:row.generation,host:row.host,slug:site.slug,
      primary:live&&primary?primary.host:row.host,mode:row.active.mode,renew:row.active.renew,
      certId:row.active.certId,issued:!!row.fingerprint,live})
  }
  await save('desired.json',{revision:data.version,entries})
}

export async function commit(payload:Payload,data:Book) {
  data.version=nonce()
  await save('bindings.json',data)
  await publishPlan(payload,data)
}

async function collectFiles(data:Book){
  const dir=join(folder(),'certs')
  const files=await readdir(dir).catch(()=>[])
  const keep=new Set(data.entries.flatMap(e=>[e.active?.certId,e.staged?.certId]))
  for (const file of files) {
    if (/^[0-9a-f]{32}\.(crt|key)$/.test(file)&&!keep.has(file.slice(0,32)))await unlink(join(dir,file))
  }
}

export async function refreshIngress(payload:Payload) {
  if(!managedDomains())return
  const [before,snapshot]=await Promise.all([book(),status()])
  const recheck=before.entries.filter(e=>e.verifiedAt&&Date.now()-(e.checked||0)>(e.retryDNS?60_000:3_600_000)).slice(0,6)
  const proofs=await Promise.all(recheck.map(async row=>[row.id,await dnsProof(row)] as const))
  await exclusive(async ()=>{
    const data=await book()
    let changed=false
    for(const row of data.entries.slice()){
      const site=await website(payload,row.siteId)
      if(!site || site.transfer!==row.transfer){
        data.entries=data.entries.filter(e=>e!==row)
        audit(data,'系统','归属变更，已撤销入口和续期',row)
        changed=true
        continue
      }
      const proof=before.version===data.version&&proofs.find(([id])=>row.id===id)
      if(proof){
        const retry=row.retryDNS
        verifyResult(data.entries,row,proof[1])
        if(row.retryDNS){
          if(!retry)audit(data,'系统',resolverUnavailable,row)
        }else if(proof[1]){audit(data,'系统','权属核验失败，已暂停入口和续期',row);changed=true}
        else if(retry)audit(data,'系统','DNS 核验恢复',row)
      }
      const result=observed(snapshot,row)
      if(!result)continue
      if(result.error!==row.lastError){
        audit(data,'网关',result.error?'异常 · '+result.error:'核验恢复',row)
        row.lastError=result.error
      }
      if(result.ready&&result.fingerprint&&result.fingerprint!==row.fingerprint){
        audit(data,'网关',row.fingerprint&&result.renewedAt?'自动续期并验证成功':'证书部署核验通过',row)
        row.fingerprint=result.fingerprint
      }
    }
    if(changed)data.version=nonce()
    if(JSON.stringify(before)!==JSON.stringify(data))await save('bindings.json',data)
    await publishPlan(payload,data)
    await collectFiles(data)
    if(data.pendingShared&&data.sharedFingerprint&&await pruneShared(data.sharedFingerprint)){
      delete data.pendingShared
      audit(data,'网关','共用证书部署核验通过',{siteId:0,host:new URL(portalPublicOrigin()).hostname})
      await save('bindings.json',data)
    }
  })
}
