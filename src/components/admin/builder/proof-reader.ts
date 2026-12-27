import { proofActions, proofDevices, proofId, proofStates, type ProofDetail, type ProofList,
  type ProofPage, type ProofRow, type ProofSetup } from '../../../lib/builder/proof-contract'
import { encodeRouteSlug, readablePageSlug, validSlug } from '../../../lib/site/routes'
import type { SiteRow } from './contracts'
import { isObject, isRevision, numericId } from './transport'

export const proofHash = (siteId:string,recordId:string)=>'#proof/'+siteId+'/'+recordId
export const proofTime = (time:string)=>new Date(time).toLocaleString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'})
const date = (value:unknown):value is string=>typeof value==='string' && Number.isFinite(Date.parse(value))
const stamp = (value:unknown)=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value)
const people = (rows:unknown)=>Array.isArray(rows) &&
  rows.every(row=>isObject(row) && numericId(row.id) && typeof row.name==='string')
const coordinate = (v:unknown)=>typeof v==='number' && Number.isInteger(v) && v>=0 && v<=10000
function page(x:unknown,site:SiteRow) {
  return isObject(x) && numericId(x.pageId) && isRevision(x.revision) && (x.locale==='zh' || x.locale==='en') &&
    (site.locales.includes(x.locale) || x.manager===true && x.canOpen===false)
}
function summary(x:unknown,site:SiteRow):x is ProofRow & Record<string,unknown> {
  return isObject(x) && proofId(x.recordId) && isRevision(x.version) && page(x,site) && date(x.expiresAt) &&
    typeof x.manager==='boolean' && typeof x.canOpen==='boolean' && (x.canOpen || x.manager) &&
    (x.status==='active' || !x.canOpen && (x.status==='revoked' || x.status==='expired')) &&
    (x.blocked===undefined || x.blocked===true && x.manager && !x.canOpen) &&
    (x.title===undefined || typeof x.title==='string') && (x.pending===0 || isRevision(x.pending))
}
export function proofList(x:unknown,site:SiteRow):x is ProofList {
  return isObject(x) && x.siteId===site.id && Array.isArray(x.rows) && x.rows.every(row=>summary(row,site)) &&
    Array.isArray(x.pages) && x.pages.every(item=>isObject(item) && page(item,site) && typeof item.title==='string')
}
export function proofSetup(x:unknown,site:SiteRow,selected:ProofPage):x is ProofSetup {
  return isObject(x) && x.siteId===site.id && x.pageId===selected.pageId && x.revision===selected.revision &&
    x.locale===selected.locale && typeof x.title==='string' && stamp(x.candidateId) && people(x.people)
}

export function proofDetail(x:unknown,site:SiteRow,recordId:string):x is ProofDetail {
  if (!isObject(x) || x.siteId!==site.id || !summary(x,site) || x.recordId!==recordId ||
      !x.canOpen || typeof x.title!=='string' || typeof x.purpose!=='string' || typeof x.scene!=='string' ||
      !isRevision(x.currentRevision) || typeof x.canComment!=='boolean' || !people(x.people) ||
      !date(x.ticketUntil) || Date.parse(x.ticketUntil)<=Date.now() || Date.parse(x.ticketUntil)>Date.parse(x.expiresAt) ||
      Date.parse(x.ticketUntil)>Date.now()+300000 || !stamp(x.candidateId) ||
      !validSlug(site.slug) || !readablePageSlug(x.slug,x.slug==='home') || typeof x.previewPath!=='string') return false
  const path = '/sites/'+site.slug+(x.slug==='home'?'':'/'+encodeRouteSlug(x.slug))
  if (!x.previewPath.startsWith(path+'?')) return false
  const url = new URL(x.previewPath,window.location.origin)
  const token = url.searchParams.get('preview')
  if (url.origin!==window.location.origin || url.pathname!==path || url.hash || url.searchParams.size!==2 ||
      url.searchParams.get('lang')!==x.locale || !token || token.length>2048 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return false
  if (!Array.isArray(x.anchors) || !x.anchors.length || !x.anchors.every(a=>isObject(a) && typeof a.path==='string' &&
      typeof a.label==='string' && typeof a.before==='string' && (a.current===undefined || typeof a.current==='string'))) return false
  const paths = new Set(x.anchors.map(a=>a.path))
  return Array.isArray(x.threads) && x.threads.every(t=>isObject(t) && proofId(t.id) && isObject(t.point) &&
    typeof t.point.device==='string' && Object.hasOwn(proofDevices,t.point.device) && paths.has(t.point.anchor) &&
    coordinate(t.point.x) && coordinate(t.point.y) && typeof t.state==='string' && Object.hasOwn(proofStates,t.state) &&
    typeof t.text==='string' && typeof t.author==='string' && date(t.time) && (t.handler===undefined || typeof t.handler==='string') &&
    typeof t.canResolve==='boolean' && typeof t.canRecheck==='boolean' && Array.isArray(t.responses) &&
    t.responses.every(r=>isObject(r) && typeof r.action==='string' && Object.hasOwn(proofActions,r.action) &&
      typeof r.author==='string' && typeof r.text==='string' && date(r.time)))
}
