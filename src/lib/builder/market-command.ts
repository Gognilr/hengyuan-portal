import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { currentAccount } from '../../access/current'
import { scheduledExecution } from '../../access/scheduled'
import { assignedDesignPack } from './brand-identity'
import { fail, id, positive, record, signature, type Obj, type Reply } from './command-utils'
import type { MarketCommand, MarketDraft, MarketReceipt } from './market-contract'
import { ends, parseMarket, starts } from './market-input'
import { publishMarket } from './market-publish'
import { marketContext, marketLibrary, marketRight, quoteProblem, resources,
  type Authority, type MarketContext, type MarketRow } from './market-records'
import { reviewMarket } from './market-review'
import { marketPlan } from './market-schedule'
import { grantStamp } from './publication-access'
import { verifyWriteSet } from './release-candidate'
import { transitionSchedule } from './schedule-records'
import { appendEvent, beginRequest, completeRequest, database, firstRow } from './store'

export async function readMarket(req:PayloadRequest,siteId:string) {
  const ctx = await marketContext(req,siteId)
  const library = marketLibrary(req,ctx)
  if (library.create.includes('disclosure') && await assignedDesignPack(req,ctx.site)==='ruilai') {
    library.ruilaiDesign = true
  }
  return library
}

export function replayMarket(req:PayloadRequest,siteId:unknown,stored:Obj) {
  const site = id(siteId), {collection,action,nativeId} = stored
  if (stored.kind!=='market' || site!==stored.siteId || stored.grant!==grantStamp(req.user,site) ||
      collection!=='prices' && collection!=='posts' && collection!=='ir-reports' ||
      action!=='edit' && action!=='publish' && action!=='withdraw' ||
      !marketRight(req.user,site,collection,action,nativeId===null?null:positive(nativeId))) fail('DENIED')
  return record(stored.receipt)
}

function newRow(ctx:MarketContext,draft:MarketDraft):MarketRow {
  if (!ctx.create.includes(draft.kind)) fail('DENIED')
  return {id:randomUUID(),collection:resources[draft.kind],revision:0,nativeId:null,stored:false,
    work:{draft,live:null,state:'draft',history:[]}}
}

function validateSave(ctx:MarketContext,row:MarketRow,draft:MarketDraft) {
  if (draft.kind!==row.work.draft.kind || resources[draft.kind]!==row.collection) fail('SCOPE_VIOLATION')
  if (draft.kind==='quote') {
    const issue = quoteProblem(ctx,draft)
    if (issue) fail('INVALID_PLAN','/product',issue)
    return
  }
  if (row.native && row.collection==='posts' && row.native.slug!==draft.slug)
    fail('SCOPE_VIOLATION','/slug','请保留原公告网址。')
  for (const a of draft.attachments) {
    if (ctx.media.get(a.mediaId)?.revision!==a.mediaRevision) fail('STALE','/attachments','请重新选择本站可用的附件。')
  }
  const relation = draft.originId ?? draft.correctionOf
  if (relation && !ctx.rows.some(r=>r.id!==row.id && r.nativeId===relation && r.collection===row.collection &&
      r.work.live?.kind===(draft.kind==='result'?'notice':draft.kind))) fail('SCOPE_VIOLATION','/originId','请选择本站可用的原文。')
}

async function storeRow(req:PayloadRequest,ctx:MarketContext,row:MarketRow,native:number|null,action:string) {
  const {siteId,owner} = ctx, {id,collection,work,revision} = row
  const time = new Date().toISOString()
  work.history.unshift({action,time,revision:revision+1})
  const content = JSON.stringify(work)
  const saved = await firstRow<{revision:number}>(await database(req),row.stored ?
    sql`UPDATE market_records SET native_id=${native},revision=revision+1,content=${content},changed_at=${time}
      WHERE site_id=${siteId} AND owner=${owner.owner} AND record_key=${id} AND revision=${revision}
        AND collection=${collection} AND native_id IS ${row.nativeId} RETURNING revision` :
    sql`INSERT INTO market_records (site_id,owner,record_key,collection,native_id,revision,content,changed_at)
      VALUES (${siteId},${owner.owner},${id},${collection},${native},${revision+1},${content},${time}) RETURNING revision`)
  if (saved?.revision!==revision+1) fail('STALE')
  return saved.revision
}
type Confirmed = Awaited<ReturnType<typeof reviewMarket>>
type Mutation = Exclude<MarketCommand,{action:'check'}>
async function change(req:PayloadRequest,ctx:MarketContext,row:MarketRow,cmd:Mutation,review?:Confirmed) {
  const {siteId} = ctx, {work,id,plan} = row, {action,requestId} = cmd
  const actorId = String(req.user!.id)
  const queued = action==='publish' && !!review?.check.runAt
  const executed = action==='withdraw' || action==='publish' && !queued
  const affected = action==='withdraw' ? work.live : work.draft
  const changeScope = review && affected ? {
    start:starts(affected),end:ends(affected),previousRevision:work.liveRevision,
    archive:affected.kind==='quote' ? affected.historyPublic : affected.archive,
    ...(affected.kind!=='quote' && {originId:affected.originId,correctionOf:affected.correctionOf,
      attachmentsUntil:affected.attachmentsUntil,attachments:affected.attachments.map(a=>[a.mediaId,a.mediaRevision])}),
  } : undefined
  let native = row.nativeId
  if (action==='save') {
    validateSave(ctx,row,cmd.draft)
    work.draft = cmd.draft
    work.state = 'draft'
    delete work.submission
  } else if (action==='cancel') {
    if (plan?.state!=='queued') fail('STALE')
    await transitionSchedule(req,plan,'cancelled',requestId)
  } else if (!review) fail('FORMAT')
  else if (action==='submit') work.submission = {actor:actorId,grant:grantStamp(req.user,siteId),basis:review.basis}
  else if (executed) {
    native = await publishMarket(req,ctx,row,review.approvals,action==='withdraw')
    work.live = action==='withdraw' ? null : work.draft
    work.liveRevision = action==='withdraw' ? undefined : row.revision+1
    work.state = action==='withdraw' ? 'withdrawn' : 'published'
    delete work.submission
  }
  const operation = queued ? 'schedule' : action
  const label = {save:'保存草稿',submit:'送核',publish:'核准公开',withdraw:'撤回公开',cancel:'取消排期',schedule:'核准排期'}[operation]
  const revision = queued ? row.revision : await storeRow(req,ctx,row,native,label)
  if (review && !queued) verifyWriteSet(review.candidate,[{kind:'market',id,revision}])
  const eventId = await appendEvent(req,{siteId,actorId,requestId,action:'market-'+operation,objectKind:'market',
    objectId:id,fromRev:row.revision || null,toRev:revision,outcome:'success',details:JSON.stringify({
      kind:work.draft.kind,nativeId:native,basis:review?.basis,paths:review?.check.fields.map(f=>f.path),
      runAt:review?.check.runAt,scope:review?.candidate.scope,changeScope})})
  if (action==='publish' && review && !scheduledExecution(req))
    await marketPlan(req,ctx,row,eventId,review.confirmation.commitment,review.revisionSet,queued)
  const receipt:MarketReceipt = {id,revision,eventId,...(queued && {scheduled:true}),
    ...(executed && {visitorPath:review?.check.visitorPath})}
  return {receipt,native}
}

export async function writeMarket(req:PayloadRequest,siteId:string,input:Obj):Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const cmd = parseMarket(input)
  const {action} = cmd
  const actorId = req.user.id, grant = grantStamp(req.user,siteId)
  if ('requestId' in cmd) {
    const operation = 'sites/'+siteId+'/market'
    const claim = await beginRequest(req,{actorId,requestId:cmd.requestId,operation,inputHash:signature(operation,input)})
    if (claim.state==='conflict') fail('KEY_REUSED')
    if (claim.state==='pending') return {status:202,body:{state:'pending',requestId:cmd.requestId}}
    if (claim.state==='ready') return {status:200,body:replayMarket(req,siteId,record(claim.result))}
    if (claim.state!=='claimed') fail('RETRY_LATER')
  }
  const ctx = await marketContext(req,siteId)
  const row = cmd.id ? ctx.rows.find(r=>r.id===cmd.id) : action==='save' ? newRow(ctx,cmd.draft) : undefined
  if (!row) fail('NOT_FOUND')
  if (ctx.siteRevision!==cmd.siteRevision || row.revision!==cmd.baseRevision) fail('STALE')
  const op = action==='check' ? cmd.operation : action
  const right:Authority = op==='save' || op==='submit' ? 'edit' : op==='withdraw' ? 'withdraw' : 'publish'
  const allowed = (user:unknown) => marketRight(user,siteId,row.collection,right,row.nativeId) &&
    (op!=='publish' || row.work.draft.kind==='quote' || !row.work.draft.until ||
      marketRight(user,siteId,row.collection,'withdraw',row.nativeId))
  if (!allowed(req.user)) fail('DENIED')
  const job = scheduledExecution(req)
  if (job && (action!=='publish' || row.plan?.state!=='queued' || String(row.plan.id)!==job.scheduleId)) fail('STALE')
  if (row.plan?.state==='queued' && !job && op!=='cancel') fail('STALE','/schedule','请先取消原计划。')
  if (op!=='cancel' && op!=='withdraw' && (row.work.draft.kind==='quote' &&
      (row.work.live || row.work.state==='withdrawn') || op!=='save' && row.work.state!=='draft'))
    fail('SCOPE_VIOLATION','/draft','请先保存待核稿，已公开的价格请另行续报。')
  if (op!=='save' && op!=='withdraw' && !row.stored) fail('STALE','/draft','请先保存本站待核稿。')
  const review = op==='save' || op==='cancel' ? undefined : await reviewMarket(req,ctx,row,op,
    'revisionSet' in cmd ? cmd.revisionSet : undefined)
  if (action==='check') {
    if (!review) fail('FORMAT')
    return {status:200,body:review.check}
  }
  if (job && review?.check.runAt) fail('STALE')
  const {receipt,native} = await change(req,ctx,row,cmd,review)
  const actor = await currentAccount(req)
  if (!actor || !allowed(actor) || grantStamp(actor,siteId)!==grant) fail('DENIED')
  review?.assertFresh()
  await completeRequest(req,{actorId,requestId:cmd.requestId,siteId,result:{kind:'market',siteId,grant,
    collection:row.collection,nativeId:native,action:right,receipt}})
  return {status:200,body:receipt}
}
