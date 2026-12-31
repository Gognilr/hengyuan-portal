import { sql } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'
import { chmod, mkdir, readFile, rename, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { firstRow } from '../builder/store'
import { validSlug } from '../site/routes'
import { nonce, privateCA, reject } from './evidence'
import type { BindingView, GatewayStatus, IngressView } from './contract'

type Configuration = {
  mode:'upload'|'managed'
  renew:boolean
  certId?:string
  uploaded?:BindingView['uploaded']
}
export type Entry = {
  filingCandidate?:boolean
  inspection?:BindingView['inspection']
  id:string; siteId:number; transfer:number; host:string; route:BindingView['route']
  generation:string; verifiedAt?:string; dnsError?:string
  staged?:Configuration; active?:Configuration
  fingerprint?:string; lastError?:string; checked?:number; retryDNS?:boolean
}
export type Book = {version:string; entries:Entry[]; events:IngressView['events']; sharedFingerprint?:string; pendingShared?:boolean}
export type Status = {revision:string; checkedAt:number; entries:GatewayStatus[]}
export const folder=()=>process.env.PORTAL_INGRESS_DIR || reject('尚未配置域名网关。',503)
export async function read<T>(name:string,fallback:T):Promise<T> {
  try{return JSON.parse(await readFile(join(folder(),name),'utf8'))}
  catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return fallback;throw e}
}
export function book() {return read<Book>('bindings.json',{version:'0',entries:[],events:[]})}
export async function status(){
  const value=await read<Status>('status.json',{revision:'',checkedAt:0,entries:[]})
  return Math.abs(Date.now()-value.checkedAt)<120000?value:null
}
export const observed=(s:Status|null,row:Entry)=>s?.entries.find(v=>v.id===row.id&&v.generation===row.generation)
export async function replace(path:string,data:string,mode=0o600) {
  const tmp=path+'.'+nonce()
  try {
    await writeFile(tmp,data,{mode,flag:'wx'})
    if(mode!==0o600)await chmod(tmp,mode)
    await rename(tmp,path)
  } finally {await unlink(tmp).catch(()=>{})}
}
export const save=(name:string,data:unknown)=>replace(join(folder(),name),JSON.stringify(data))

// The web server and the background reconciler share one volume. Serialize even
// across Next server bundles. A stopped process leaves no half-written book.
export async function exclusive<T>(fn:()=>Promise<T>) {
  const lock=join(folder(),'.writer')
  try {await mkdir(lock,{mode:0o700})}
  catch(e) {
    if ((e as NodeJS.ErrnoException).code!=='EEXIST') throw e
    const info=await stat(lock).catch(()=>null)
    if (info && Date.now()-info.mtimeMs>180000)await rmdir(lock).catch(()=>{})
    reject('另一项入口变更正在提交，请稍后重试。',409)
  }
  try{return await fn()}finally{await rmdir(lock)}
}

export async function website(payload:Payload,siteId:number) {
  const site=await firstRow<{slug:string;transfer:number;live:number}>(payload.db.drizzle,sql
    `SELECT slug, site_status='active' AND _status='published' AS live,
       COALESCE((SELECT MAX(id) FROM builder_events WHERE site_id=CAST(s.id AS TEXT)
         AND object_kind='site' AND action='transfer' AND outcome='success'),0) AS transfer
       FROM sites s WHERE id=${siteId} AND design_version='v1'`)
  if (!site || !validSlug(site.slug))return
  return site
}

export function audit(data:Book,actor:string,action:string,row:Pick<Entry,'siteId'|'host'>) {
  data.events.unshift({at:new Date().toISOString(),actor,action,host:row.host,...(row.siteId&&{siteId:row.siteId})})
  data.events.length=Math.min(500,data.events.length)
}

export function fresh(row:Entry) {
  return !!row.verifiedAt && !row.dnsError && Date.now()-Date.parse(row.verifiedAt)<86400000
}

// Public registration follows the domain being prepared. Private test names
// must never replace a public filing or public-facing profile.
export async function filingHost(siteId:number,transfer:number,published?:string) {
  if(!process.env.PORTAL_INGRESS_DIR || privateCA())return ''
  const rows=(await book()).entries.filter(r=>r.siteId===siteId && r.transfer===transfer && fresh(r))
  if (published) return rows.find(r=>r.host===published)?.host??''
  return (rows.find(r=>r.filingCandidate)??rows.find(r=>r.route==='primary')??rows[0])?.host??''
}

export async function activeRoute(payload:Payload,target:{host:string}|{siteId:number}) {
  const data=await book()
  const row=data.entries.find(e=>'host' in target?e.host===target.host:e.siteId===target.siteId&&e.route==='primary')
  if(!row||row.route==='pending'||!row.active||!fresh(row))return null
  const primary=data.entries.find(e=>e.siteId===row.siteId&&e.transfer===row.transfer&&e.route==='primary')
  if(!primary?.active||!fresh(primary))return null
  const site=await website(payload,row.siteId)
  if(!site?.live||site.transfer!==row.transfer)return null
  if(!privateCA()){
    const { publicDomainFiling }=await import('../builder/filing')
    if(!await publicDomainFiling(payload,row.siteId,primary.host))return null
  }
  if((await book()).version!==data.version)return null
  return {siteId:row.siteId,slug:site.slug,primary:primary.host,alias:primary!==row}
}
