import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { issuePreview, previewLifetime } from '../../access/preview'
import { readingLines, records, words } from '../design/text'
import { pageRouteEnabled, validSlug } from '../site/routes'
import { documentById, fail, scoped, signature, type Language, type Obj } from './command-utils'
import { pageCandidate, type PageCandidate } from './page-preview'
import { proofId, type ProofAnchor, type ProofPoint, type ProofState, type proofActions } from './proof-contract'
import { readRecord } from './project-store'
import { projectAccess } from './project-access'
import { grantStamp, responsible } from './publication-access'
import { summaryText } from './publication-fields'
import { database, firstRow } from './store'

export type Member = { id:string; stamp:string }
export type Thread = {
  id:string; point:ProofPoint; author:string; time:string; text:string; state:ProofState
  handler?:Member
  responses:{ action:keyof typeof proofActions; author:string; text:string; time:string }[]
}
export type Proof = {
  pageId:string; revision:number; locale:Language; page:Obj; stamp:string; withdrawal:number
  purpose:string; creator:Member; reviewer:Member; expiresAt:string; revokedAt?:string
  threads:Thread[]
}
export type ProofRecord = { recordId:string; version:number; data:Proof }
export type Target = Pick<Proof,'pageId'|'locale'>

export const projectManager = projectAccess
export function canView(user:unknown,siteId:string,{pageId,locale}:Target) {
  return can(user,'preview',siteId,'pages',pageId,locale) && can(user,'read',siteId,'pages',pageId,locale)
}
export function canHandle(user:unknown,siteId:string,target:Target) {
  return canView(user,siteId,target) && can(user,'edit',siteId,'pages',target.pageId,target.locale)
}
export function matches(req:PayloadRequest,siteId:string,person?:Member) {
  return !!person && person.id === String(req.user?.id) && person.stamp === grantStamp(req.user,siteId)
}
export function proofStatus(data:Proof) {
  return data.revokedAt ? 'revoked' as const : Date.parse(data.expiresAt)>Date.now() ? 'active' as const : 'expired' as const
}
export function proofRights(req:PayloadRequest,siteId:string,data:Proof) {
  const visible = canView(req.user,siteId,data)
  const manager = visible && projectManager(req.user,siteId)
  const owner = manager && matches(req,siteId,data.creator)
  const reviewer = visible && matches(req,siteId,data.reviewer)
  const assigned = canHandle(req.user,siteId,data) && data.threads.some(t=>matches(req,siteId,t.handler))
  const canOpen = proofStatus(data)==='active' && (owner || reviewer || assigned)
  return {manager,owner,reviewer,assigned,canOpen}
}

export async function issuerValid(req:PayloadRequest,siteId:string,data:Proof) {
  const issuer = await responsible(req,data.creator.id)
  return !!issuer && String(issuer.id)===data.creator.id && projectManager(issuer,siteId) &&
    canView(issuer,siteId,data) && grantStamp(issuer,siteId)===data.creator.stamp
}

export async function findProof(req:PayloadRequest,siteId:string,value:unknown) {
  if (!proofId(value)) fail('FORMAT')
  const row = await readRecord<Proof>(req,siteId,'proof',value)
  if (!row || row.recordId!==value) fail('NOT_FOUND')
  return row
}

// A read-only projection may remain open while a different transaction
// withdraws the page or revokes the invitation. Check both after the read too.
export async function withdrawalEpoch(req:PayloadRequest,siteId:string,pageId:string) {
  const event = await firstRow<{withdrawal:number;publication:number}>(await database(req,true),sql`
    SELECT COALESCE(MAX(CASE WHEN action='page-unpublish' THEN id END),0) AS withdrawal,
      COALESCE(MAX(CASE WHEN action='publish' THEN id END),0) AS publication
    FROM builder_events WHERE site_id=${siteId} AND object_kind='page'
    AND object_id=${pageId} AND outcome='success' AND action IN ('publish','page-unpublish')`)
  if (!event) fail('RETRY_LATER')
  return event.withdrawal>event.publication ? -1 : event.withdrawal
}
export async function scopeAvailable(req:PayloadRequest,siteId:string,data:Proof) {
  if (!await issuerValid(req,siteId,data) || data.withdrawal!==await withdrawalEpoch(req,siteId,data.pageId)) return false
  const base = scoped(req,data.locale)
  const site = await req.payload.findByID({...base,collection:'sites',id:+siteId,draft:true,disableErrors:true,
    select:{designVersion:true,siteStatus:true,enabledModules:true}})
  if (!site || site.id!==+siteId || site.designVersion!=='v1' || site.siteStatus==='paused' ||
      data.locale==='en' && !moduleEnabled(site,'bilingual')) return false
  const page = await req.payload.findByID({...base,collection:'pages',id:+data.pageId,draft:true,disableErrors:true,
    select:{site:true,slug:true,isHome:true}})
  return !!page && page.site===site.id && page.id===+data.pageId && pageRouteEnabled(site,page.slug,!!page.isHome)
}
export async function requireProofAccess(req:PayloadRequest,siteId:string,pageId:string,locale:Language,proof:unknown) {
  const {data} = await findProof(req,siteId,proof)
  if (data.pageId!==pageId || data.locale!==locale || !proofRights(req,siteId,data).canOpen ||
      !await scopeAvailable(req,siteId,data)) fail('NOT_FOUND')
  return data
}

// The invitation keeps only the localized render inputs. It never stores
// browser tickets, other language editions, file bytes or form submissions.
export async function capturePage(req:PayloadRequest,siteId:string,{pageId,locale}:Target) {
  const source = await documentById(req,'page',pageId,locale)
  if (source.site!==+siteId) fail('NOT_FOUND')
  const names = ['id','site','slug','isHome','pageRole','title','pageHero','layout','leadMode','intakePlacement',
    'featureKind','relatedProducts','relatedDocuments','applicationBody','applicationForms','applicationSource',
    'tourStops','journalKey','journalName','issueTotal','issueYear','issueNumber','issueContents','issueDate',
    'archivePostIds','coverMedia','coverRevision']
  return Object.fromEntries(names.filter(k=>source[k]!=null).map(k=>[k,source[k]]))
}

// Rebuild the exact renderer DTO under the reader's current permissions.
// Exclude the clock of the mutable draft so a text edit does not retarget a
// previous invitation. A changed dependency must never silently replace it.
export function proofStamp(candidate:PageCandidate) {
  const media = [...candidate.media].sort(([a],[b])=>a-b)
  return signature('proof-render-v1',JSON.parse(JSON.stringify({target:candidate.target,props:candidate.props,media})))
}

export async function renderProof(req:PayloadRequest,siteId:string,data:Proof) {
  if (!proofRights(req,siteId,data).canOpen || !await issuerValid(req,siteId,data)) fail('NOT_FOUND')
  if (data.withdrawal!==await withdrawalEpoch(req,siteId,data.pageId)) fail('NOT_FOUND')
  const candidate = await pageCandidate(req,siteId,data.pageId,data.locale,'preview',undefined,undefined,data.page)
  if (proofStamp(candidate)!==data.stamp) fail('STALE','/recordId','原版所需的素材、页面或访问范围已变化，请负责人重新核对后邀请。')
  if (!proofRights(req,siteId,data).canOpen) fail('NOT_FOUND')
  return candidate
}
export async function proofPreviewCandidate(req:PayloadRequest,siteId:string,pageId:string,locale:Language,proof:unknown) {
  const {data} = await findProof(req,siteId,proof)
  if (data.pageId!==pageId || data.locale!==locale) fail('NOT_FOUND')
  return renderProof(req,siteId,data)
}

export function proofTicket(req:PayloadRequest,siteId:string,row:ProofRecord,candidate:PageCandidate) {
  const now = Date.now()
  const ticketUntil = Math.min(now+previewLifetime,Date.parse(row.data.expiresAt),
    ...[...candidate.media.values()].map(item=>item.expiresAt ? Date.parse(item.expiresAt) : Infinity))
  if (!(ticketUntil>now) || !proofRights(req,siteId,row.data).canOpen) fail('NOT_FOUND')
  const token = issuePreview(req.payload.secret,req.user,candidate.target,now,siteId,row.data.pageId,
    {view:'proof',proofId:row.recordId,candidateId:candidate.candidateId})
  if (!token) fail('DENIED')
  return {candidateId:candidate.candidateId,slug:candidate.target.page,ticketUntil:new Date(ticketUntil).toISOString(),
    previewPath:candidate.path+'?'+new URLSearchParams({preview:token,lang:row.data.locale})}
}

export function proofAnchors({props:{page}}:PageCandidate) {
  const anchors:ProofAnchor[] = []
  function add(path:string,label:string,content:string) {
    anchors.push({path,label,before:summaryText(content).slice(0,220)})
  }
  add('/page','整页',page.title)
  add('/title','页面标题',page.title)
  if (page.eyebrow) add('/pageHero/eyebrow','栏目眉标',page.eyebrow)
  if (page.description) add('/pageHero/summary','页面导语',page.description)
  for (const [index,block] of records(page.layout).entries()) {
    if (!validSlug(block.blockKey)) continue
    const path = '/layout/'+block.blockKey
    const title = words(block.title) || words(block.heading)
    const body = readingLines(block.body).map(line=>line.text).join(' ')
    const label = '第 '+(index+1)+' 区段'
    add(path,label,title || body || words(block.variant))
    if (title) add(path+'/title',label+' · 标题',title)
    if (body) add(path+'/body',label+' · 正文',body)
  }
  return anchors
}
