import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { editorialMediaFilter } from '../../access/inbox'
import { can, positiveId, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { record as object, records, words } from '../design/text'
import { bulletinWindow, linkedResult } from '../site/bulletins'
import { quoteProducts } from '../trust/quote-products'
import { quoteIssue, quoteKey, quoteTargetIssue } from '../trust/quotes'
import { relId } from '../trust/records'
import { documentById, fail, record, scoped, type Obj } from './command-utils'
import { enterpriseOwner } from './enterprise-records'
import type { BulletinDraft, MarketDraft, MarketEntry, MarketFile, MarketKind, MarketLibrary } from './market-contract'
import { ends } from './market-input'
import { releaseDigest } from './release-candidate'
import { sourceOf, type ScheduleRow } from './schedule-records'
import { database, getRevision } from './store'
import { channelOwner } from './channel-access'

export const resources = {quote:'prices',notice:'posts',result:'posts',disclosure:'posts',report:'ir-reports'} as const
type Collection = typeof resources[MarketKind]
const modules = {prices:'prices',posts:'procurement','ir-reports':'investorRelations'} as const
export type Authority = 'edit'|'publish'|'withdraw'|'read'
export function marketRight(user:unknown,site:string,collection:Collection,action:Authority,nativeId:number|null) {
  const read = scopes(user,'read',collection).some(s=>s.site===+site && !s.locale && !s.newsOnly &&
    (!s.objectId || s.objectId===nativeId))
  return read && (action==='read' || can(user,action,site,collection,nativeId ?? undefined))
}

// A grant on one news article must not expose the procurement desk, or
// the site's notice file picker. Resolve object grants before listing tasks.
export async function marketFlags(req:PayloadRequest,siteId:string,site:unknown,live:unknown) {
  async function available(collection:Collection,category?:'procurement'|'disclosure') {
    const module = modules[collection]
    if (!moduleEnabled(site,module) || object(live)?._status==='published' && !moduleEnabled(live,module)) return false
    const grants = scopes(req.user,'read',collection).filter(s=>s.site===+siteId && !s.locale && !s.newsOnly)
    if (grants.some(s=>!s.objectId)) return true
    if (!grants.length) return false
    return !!await req.payload.db.findOne<{id:number}>({req,collection,select:{id:true},where:{
      site:{equals:+siteId},id:{in:grants.map(s=>s.objectId!)},...(category && {category:{equals:category}})}})
  }
  const prices = await available('prices')
  const procurement = await available('posts','procurement')
  const disclosures = await available('posts','disclosure')
  const reports = await available('ir-reports')
  const kinds = {quote:prices,notice:procurement,result:procurement,disclosure:disclosures,report:reports}
  const flags = {prices,procurement,disclosures:disclosures || reports}
  let pending = false
  if (prices || procurement || flags.disclosures) {
    const db = await database(req), owner = await channelOwner(db,siteId)
    if (owner) {
      const drafts = await db.all<{kind:MarketKind;native_id:number|null}>(sql`
        SELECT json_extract(content,'$.draft.kind') kind,native_id FROM market_records
          WHERE site_id=${siteId} AND owner=${owner.owner} AND json_extract(content,'$.state')='draft'`)
      pending = drafts.some(d=>kinds[d.kind] && marketRight(req.user,siteId,resources[d.kind],'read',d.native_id))
    }
  }
  return {flags,kinds,pending}
}

export type MarketWork = {
  draft:MarketDraft; live:MarketDraft|null; liveRevision?:number; state:'draft'|'published'|'withdrawn'
  history:MarketEntry['history']; submission?:{actor:string;grant:string;basis:string}
}
export type MarketRow = {
  id:string; revision:number; nativeId:number|null; collection:Collection; native?:Obj
  work:MarketWork; stored:boolean; plan?:ScheduleRow
}
type Stored = {record_key:string;revision:number;native_id:number|null;collection:Collection;content:string;owner:string}
type Media = {id:number;filename:string;site:number;revision:number;expiresAt?:string|null;updatedAt:string;fileDigest?:string|null}

async function filesFor(req:PayloadRequest,site:string) {
  const media = new Map<number,Media>()
  if (!scopes(req.user,'read','media').some(s=>s.site===+site)) return media
  const {docs} = await req.payload.db.find<Media>({req,collection:'media',pagination:false,limit:0,sort:'-id',
    where:{and:[await editorialMediaFilter(req),{site:{equals:+site}},{category:{equals:'notice'}},
      {visibility:{equals:'private'}},{mimeType:{equals:'application/pdf'}}]},
    select:{site:true,filename:true,revision:true,expiresAt:true,updatedAt:true,fileDigest:true}})
  for (const file of docs) {
    if (file.site===+site && file.filename && can(req.user,'read',site,'media',file.id) &&
        (!file.expiresAt || Date.parse(file.expiresAt)>Date.now()) && positiveId(file.revision)) media.set(file.id,file)
  }
  return media
}

function oldDraft(collection:Collection,row:Obj,media:Map<number,Media>):MarketDraft {
  if (collection==='prices') return {
    kind:'quote',product:Number(relId(row.product)) || 0,productRevision:words(row.productRevision),
    formKey:words(row.formKey),gradeCode:words(row.gradeCode),gradeName:words(row.gradeName),
    unitCode:words(row.unitCode),unit:words(row.unitCode),currency:row.currency==='USD'?'USD':'CNY',
    quoteKind:words(row.quoteKind),taxBasis:words(row.taxBasis),deliveryPlace:words(row.deliveryPlace),
    deliveryTerm:words(row.deliveryTerm),price:Number(row.price),quotedAt:words(row.quotedAt),
    validUntil:words(row.validUntil),historyPublic:row.historyPublic===true,sourceRef:words(row.sourceRef),note:words(row.note),
  }
  const report = collection==='ir-reports'
  const kind = report ? 'report' : row.category==='disclosure' ? 'disclosure' :
    row.procurementStage==='awarded' ? 'result' : 'notice'
  const attachments:MarketFile[] = (report ? [row] : records(row.attachments)).flatMap(f=>{
    const mediaId = relId(f.file), approval = object(f.originalApproval)
    if (!positiveId(mediaId)) return []
    return [{mediaId,mediaRevision:media.get(mediaId)?.revision ?? 0,title:words(f.title),
      revision:words(approval?.revision),issuedAt:words(approval?.issuedAt)}]
  })
  const policy = object(row.bulletin)
  const correction = policy?.correctionOf
  return {kind,...(kind==='notice' && (row.procurementStage==='closed'||row.procurementStage==='bidding') &&
      {noticeStage:row.procurementStage}),title:words(row.title),code:words(report ? row.reportCode : row.noticeCode),slug:words(row.slug),
    summary:words(row.summary),content:words(row.content),publishedAt:words(row.publishedAt),deadline:words(row.deadline),
    until:words(policy?.until),archive:policy?.archive==='title'?'title':'hide',attachmentsUntil:words(policy?.attachmentsUntil),
    originId:kind==='result' ? Number(relId(row.relatedPost)) || null : null,originCode:words(policy?.originCode),
    correctionOf:positiveId(correction)?correction:null,correction:words(policy?.correction),
    reportCategory:row.category==='esg'||row.category==='governance'||row.category==='hrc_filing' ? row.category : 'periodic',
    attachments}
}

async function nativeRows(req:PayloadRequest,site:string,collection:Collection,draft=false) {
  const result = await req.payload.find({...scoped(req),collection,pagination:false,limit:0,sort:'-id',draft,
    where:{site:{equals:+site},...(collection==='posts' && {category:{in:['procurement','disclosure']}})}})
  const rows = new Map<number,Obj>()
  for (const row of result.docs) {
    if (row.site===+site && marketRight(req.user,site,collection,'read',row.id)) rows.set(row.id,record(row))
  }
  return rows
}

export async function marketContext(req:PayloadRequest,siteId:string) {
  const site = await documentById(req,'site',siteId)
  const live = await documentById(req,'site',siteId,'zh',false)
  const db = await database(req), owner = await enterpriseOwner(db,siteId)
  const {kinds:access} = await marketFlags(req,siteId,site,live)
  const kinds = (Object.keys(resources) as MarketKind[]).filter(k=>access[k])
  if (!kinds.length) fail('DENIED')
  const create = kinds.filter(k=>marketRight(req.user,siteId,resources[k],'edit',null))
  const products = await quoteProducts(req.payload,+siteId,access.quote ? null : [],'zh',req)
  const media = (access.notice || access.disclosure || access.report) && moduleEnabled(site,'downloads') ?
    await filesFor(req,siteId) : new Map<number,Media>()
  const stored = await db.all<Stored>(sql`SELECT record_key,revision,native_id,collection,owner,
    CASE WHEN owner=${owner.owner} THEN content ELSE '' END content FROM market_records WHERE site_id=${siteId}
    ORDER BY changed_at DESC`)
  const plans = await db.all<ScheduleRow>(sql`SELECT * FROM release_schedules WHERE site_id=${siteId}
    AND scope='market' ORDER BY id DESC`)
  const rows:MarketRow[] = []
  for (const collection of new Set(kinds.map(k=>resources[k]))) {
    const source = await nativeRows(req,siteId,collection)
    for (const item of stored) {
      if (item.collection!==collection) continue
      const {native_id:nativeId,record_key:id,revision} = item
      const native = nativeId ? source.get(nativeId) : undefined
      if (nativeId) source.delete(nativeId)
      if (item.owner!==owner.owner || nativeId && !native ||
          !marketRight(req.user,siteId,collection,'read',nativeId)) continue
      const work:MarketWork = JSON.parse(item.content)
      if (resources[work.draft.kind]!==collection || work.live && work.live.kind!==work.draft.kind) fail('STALE')
      const latest = plans.find(p=>p.object_id===id)
      const target = latest && sourceOf(req,latest).target
      const plan = target && 'market' in target && target.baseRevision===revision ? latest : undefined
      rows.push({id,revision,nativeId,collection,native,work,stored:true,plan})
    }
    // Only unclaimed posts can have a separate, older native draft.
    // Preserve it without letting it replace the source of a withdrawal.
    const latest = collection==='posts' && source.size ? await nativeRows(req,siteId,'posts',true) : undefined
    for (const [nativeId,native] of source) {
      const pending = latest?.get(nativeId)
      const current = oldDraft(collection,native,media)
      const draft = pending?._status==='draft' ? oldDraft(collection,pending,media) : current
      if (draft.kind!==current.kind) continue
      const published = collection==='prices' ? native.publicationState==='approved' :
        collection==='posts' ? native._status==='published' : object(native.bulletin)?.withdrawn!==true
      const revision = Number.parseInt(releaseDigest(req,{collection,native,pending}).slice(0,12),16) || 1
      rows.push({id:collection+'/'+nativeId,revision,nativeId,collection,native,stored:false,
        work:{draft,live:published ? current : null,state:published && draft===current?'published':'draft',history:[]}})
    }
  }
  return {siteId,site,live,owner,siteRevision:await getRevision(req,'site',siteId),create,products,media,rows,plans}
}
export type MarketContext = Awaited<ReturnType<typeof marketContext>>

export function visitorPath(ctx:MarketContext,draft:MarketDraft,withdraw=false) {
  const base = '/sites/'+ctx.owner.slug
  if (draft.kind==='quote') {
    if (withdraw || !moduleEnabled(ctx.live,'products') || !ctx.products.has(draft.product)) return base+'/products#prices'
    const params = new URLSearchParams({quoteProduct:String(draft.product)})
    if (draft.formKey) params.set('quoteForm',draft.formKey)
    return base+'/products?'+params+'#prices'
  }
  if (draft.kind==='report') return base+'/ir'
  if (withdraw) return base+'/news?tab='+(draft.kind==='disclosure'?'disclosure':'procurement')
  return base+'/news/'+encodeURIComponent(draft.slug)
}
export function quoted(siteId:string,draft:MarketDraft) { return {...draft,site:+siteId} }
export function quoteProblem(ctx:MarketContext,draft:MarketDraft) {
  if (draft.kind!=='quote') return
  const value = quoted(ctx.siteId,draft)
  return quoteIssue(value) || quoteTargetIssue(value,ctx.products.get(draft.product))
}

function originUnavailable(ctx:MarketContext,row:MarketRow) {
  const {live} = row.work
  if (live?.kind!=='result' || !row.native || !live.originId && row.native.bulletin==null) return false
  const other = ctx.rows.find(r=>r.collection==='posts' && r.nativeId===live.originId && r.work.live?.kind==='notice')
  const origin = other?.native
  return !origin || !other || origin._status!=='published' || bulletinWindow(origin,'zh')?.archived!==false ||
    !linkedResult({...origin,id:other.nativeId,site:origin.site},{...row.native,id:row.nativeId,site:row.native.site})
}

function visibleState(row:MarketRow,unavailable:boolean):MarketEntry['status'] {
  const {state,live,submission} = row.work
  if (row.plan?.state==='queued') return 'scheduled'
  if (row.plan?.state==='paused') return 'paused'
  if (submission) return 'submitted'
  if (state==='published' && live && (row.native?.archived===true || Date.parse(ends(live))<=Date.now())) return 'expired'
  if (state==='published' && unavailable) return 'paused'
  return state
}
export function marketLibrary(req:PayloadRequest,ctx:MarketContext):MarketLibrary {
  const {siteId,siteRevision,rows,create} = ctx
  const entries = rows.map((row):MarketEntry=>{
    const {id,revision,nativeId,work,collection,plan} = row
    const {draft,live} = work
    const can = (action:Authority) => marketRight(req.user,siteId,collection,action,nativeId)
    const scheduled = plan?.state==='queued'
    const immutable = draft.kind==='quote' && (live!==null || work.state==='withdrawn')
    const comparable = draft.kind!=='quote' || quoteProblem(ctx,draft) ? [] : rows.flatMap(other=>{
      const previous = other.work.live
      return previous?.kind==='quote' && other.id!==id && !quoteProblem(ctx,previous) &&
        quoteKey(quoted(siteId,draft))===quoteKey(quoted(siteId,previous)) ? [previous.sourceRef] : []
    })
    const problem = quoteProblem(ctx,draft)
    const broken = originUnavailable(ctx,row)
    const status = visibleState(row,broken || !!problem)
    const history = [...work.history]
    for (const past of ctx.plans) {
      if (past.object_id!==id || !['queued','paused','expired','superseded'].includes(past.state)) continue
      const {target} = sourceOf(req,past)
      if (!('market' in target)) continue
      history.push({action:past.message || '核准排期',time:past.changed_at,
        revision:target.baseRevision+(past.publication_event_id?1:0)})
    }
    history.sort((a,b)=>b.time.localeCompare(a.time))
    return {id,revision,nativeId,draft,live,status,history,comparable,
      needsSave:!row.stored && work.state==='draft',
      canEdit:!scheduled && !immutable && can('edit'),canCancel:scheduled && can('publish'),
      canPublish:row.stored && !scheduled && !immutable && work.state==='draft' && can('publish') &&
        (draft.kind==='quote' || !draft.until || can('withdraw')),
      canWithdraw:!scheduled && !!live && can('withdraw'),
      message:plan?.message ?? (broken ? '关联原公告不可用或编号已变化，请重新核对。' : problem),
      visitorPath:live && !broken && !(status==='expired' && live.kind!=='quote' && live.archive==='hide') ?
        visitorPath(ctx,live) : undefined}
  })
  return {kind:'market',siteId,siteRevision,create,entries,
    products:[...ctx.products.values()].map(p=>({id:p.id,name:p.name,revision:p.updatedAt,forms:p.forms,
      grades:p.grades.map(g=>({code:g.gradeCode,name:g.gradeTag}))})),
    files:[...ctx.media.values()].map(f=>({id:f.id,revision:f.revision,name:f.filename}))}
}
