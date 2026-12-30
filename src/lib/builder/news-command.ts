import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { fail, id, key, positive, record, signature, type Obj, type Reply } from './command-utils'
import { emptyNewsText, newsDay, rankNews, type NewsCommand, type NewsReceipt, type NewsText } from './news-contract'
import { newsDisplay, storeNewsRecord } from './news-display-store'
import { parseNews } from './news-input'
import { releasePost, restorePost, saveNewsDraft } from './news-post'
import { newsIndex, proofread, reviewNews } from './news-release'
import { displayRights, newsContext, signer, storyById, taskOf, taskRight, textOf,
  type NewsContext, type Story, type Work } from './news-state'
import { grantStamp } from './publication-access'
import { verifyWriteSet } from './release-candidate'
import { appendEvent, beginRequest, completeRequest } from './store'

type Right = 'edit'|'translate'|'publish'|'withdraw'|'restore'|'rules'|'publishRules'
function requireRight(user:unknown,site:string,post:string|null,right:Right) {
  if (right==='rules' || right==='publishRules') {
    const rights = displayRights(user,site)
    if (post || !(right==='rules' ? rights.design : rights.publishRules)) fail('DENIED')
  } else if (!['edit','translate','publish','withdraw','restore'].includes(right) ||
      !can(user,'read',site,'posts',post ?? undefined) || !can(user,right,site,'posts',post ?? undefined)) fail('DENIED')
}
export function replayNews(req:PayloadRequest,siteId:unknown,stored:Obj) {
  const site = id(siteId), receipt = record(stored.receipt)
  const postId = receipt.postId===null ? null : id(receipt.postId)
  if (stored.siteId!==site || stored.stamp!==grantStamp(req.user,site)) fail('DENIED')
  requireRight(req.user,site,postId,stored.right as Right)
  return {postId,eventId:id(receipt.eventId),revision:positive(receipt.revision)}
}
const stale = ():never => fail('STALE','/baseRevision','稿件、展示规则或待办已更新，请重新读取。')

function authorize(req:PayloadRequest,ctx:NewsContext,cmd:NewsCommand,row?:Story):Right {
  const action = cmd.action==='check' ? cmd.operation : cmd.action
  const {siteId} = ctx
  let right:Right
  if (action==='rules' || action==='publishRules' || action==='withdraw' || action==='restore') right = action
  else if (action==='claim' || action==='defer') {
    const task = row && taskOf(req.user,String(req.user!.id),ctx,row)
    if (!task || task.mine !== (action==='defer')) return stale()
    right = taskRight(task.kind)
  } else if (action==='publish' || action==='return') right = 'publish'
  else if (action==='proof' || action==='translate' || action==='submit' && 'locales' in cmd &&
      cmd.locales.length===1 && cmd.locales[0]==='en' && can(req.user,'translate',siteId,'posts',row?.post.id))
    right = 'translate'
  else right = 'edit'
  requireRight(req.user,siteId,cmd.postId,right)
  if (right==='translate' && !ctx.bilingual) fail('DENIED')
  if (row) {
    const {work} = row
    if (action==='restore' && !('versionId' in cmd) && !work.withdrawn || work.withdrawn && action!=='restore') return stale()
    if (work.submission && !['return','withdraw','publish','claim','defer'].includes(action)) return stale()
    if (work.claim && work.claim.actor!==String(req.user!.id) && taskRight(work.claim.kind)===right)
      fail('STALE','/task','任务已由其他人领取，请刷新队列。')
  }
  return right
}

function fixReturned(work:Work,locale:'zh'|'en',before:NewsText,after:NewsText) {
  if (!work.returned?.path.startsWith('/'+locale+'/')) return
  const field = work.returned.path.split('/')[2] as keyof NewsText
  if (before[field]!==after[field]) delete work.returned
}
async function edit(req:PayloadRequest,ctx:NewsContext,row:Story,cmd:NewsCommand) {
  const {work} = row, {siteId} = ctx
  const actor = signer(req,siteId)
  if (cmd.action==='claim') {
    const task = taskOf(req.user,actor.actor,ctx,row)
    if (!task || task.mine) return stale()
    work.claim = {...actor,kind:task.kind,expires:Date.now()+86400000}
    return
  }
  if (cmd.action==='defer') {
    if (!work.claim || work.claim.actor!==actor.actor) return stale()
    work.claim = {...work.claim,until:cmd.until,reason:cmd.reason,expires:Date.parse(cmd.until+'T00:00:00+08:00')}
    return
  }
  if (cmd.action==='save') {
    if (work.body && !cmd.draft.body) fail('STALE','/zh/body','请刷新编辑器后再保存，以保留原稿配图。')
    await saveNewsDraft(req,ctx,cmd.draft,row)
    if (work.returned?.path==='/zh/body') {
      if (!isDeepStrictEqual(work.body,cmd.draft.body)) delete work.returned
    } else fixReturned(work,'zh',row.draft,cmd.draft)
    if (cmd.draft.body) work.body=cmd.draft.body
    if (!isDeepStrictEqual(row.draft,cmd.draft)) {
      work.source++
      delete work.proof
    }
  } else if (cmd.action==='translate') {
    fixReturned(work,'en',work.translation,cmd.translation)
    work.translation = cmd.translation
    work.original = textOf(row.post)
    work.terms = cmd.terms
    work.basedOn = work.source
    delete work.proof
  } else if (cmd.action==='proof') {
    if (work.returned?.path.startsWith('/en/')) fail('INVALID_PLAN',work.returned.path,'请先修改退回的译文字段。')
    proofread(row)
    work.proof = {...actor,source:work.source}
  } else if (cmd.action==='return') {
    const locale = cmd.path.startsWith('/en/') ? 'en' : 'zh'
    if (!work.submission?.locales.includes(locale)) fail('SCOPE_VIOLATION','/path','请退回送核范围内的字段。')
    if (locale==='en') delete work.proof
    work.returned = {path:cmd.path,reason:cmd.reason}
    delete work.submission
  } else if (cmd.action==='restore') await restorePost(req,ctx,row,cmd.versionId)
  else fail('FORMAT')
  delete work.claim
}

type Review = Awaited<ReturnType<typeof reviewNews>>
async function confirmIndex(req:PayloadRequest,ctx:NewsContext,review:Review,story?:Story) {
  const {siteId} = ctx
  const display = await newsDisplay(req,siteId)
  const index = await newsIndex(req,siteId,review.lang)
  const after = rankNews(index,display.live).slice(0,review.limit)
  if (!isDeepStrictEqual(after.map(p=>p.id),review.after)) fail('STALE','/revisionSet','公开推荐或补位与核对结果不同。')
  if (story) {
    const withdrawal = !!story.work.withdrawn
    const included = index.some(p=>p.id===story.post.id)
    if (included===withdrawal) fail('RETRY_LATER')
    if (ctx.bilingual) {
      const other = review.lang==='zh' ? 'en' : 'zh'
      const expected = !withdrawal && (other==='zh' || review.keepEnglish || review.candidate.locales.includes('en'))
      if ((await newsIndex(req,siteId,other)).some(p=>p.id===story.post.id)!==expected) fail('RETRY_LATER')
    }
  } else if (!isDeepStrictEqual(display.live,review.display.draft)) fail('RETRY_LATER')
  await review.checkSigners()
  review.assertFresh()
}

async function mutate(req:PayloadRequest,ctx:NewsContext,cmd:NewsCommand,right:Right,requestId:string,
  row:Story|undefined,review:Review|undefined):Promise<NewsReceipt> {
  const {siteId} = ctx, {action,baseRevision} = cmd
  let {postId} = cmd
  let revision:number
  if (action==='rules' || action==='publishRules') {
    const current = review?.display ?? await newsDisplay(req,siteId)
    if (current.revision!==baseRevision) return stale()
    const draft = cmd.action==='rules' ? cmd.rules : current.draft
    if (draft.leadId) {
      const lead = storyById(ctx,draft.leadId)
      if (lead.work.withdrawn || draft.category!=='all' && draft.category!==lead.draft.category)
        fail('INVALID_PLAN','/leadId','请按当前栏目重新选择主推稿件，或使用自动补位。')
    }
    const live = action==='publishRules' ? draft : current.live
    revision = await storeNewsRecord(req,siteId,'display/'+siteId,baseRevision,{draft,live},!!current.revision)
  } else {
    let work:Work
    if (!row) {
      if (cmd.action!=='save' || !ctx.create) fail('DENIED')
      postId = await saveNewsDraft(req,ctx,cmd.draft)
      work = {source:1,terms:[],translation:emptyNewsText(),...(cmd.draft.body && {body:cmd.draft.body})}
    } else {
      work = row.work
      if (cmd.action==='submit') {
        if (!review || right!=='edit' && right!=='translate') fail('DENIED')
        work.submission = {...signer(req,siteId),basis:review.basis,locales:cmd.locales,right}
        delete work.claim
      } else if (cmd.action==='publish' || cmd.action==='withdraw') {
        if (!review) fail('FORMAT')
        await releasePost(req,ctx,row,cmd.locales,cmd.action==='withdraw',review.keepEnglish)
      } else await edit(req,ctx,row,cmd)
    }
    work.changedAt = new Date().toISOString()
    revision = await storeNewsRecord(req,siteId,'post/'+id(postId),baseRevision,work,!!row?.stored)
  }
  const released = action==='publish' || action==='withdraw' || action==='publishRules'
  if (review) {
    verifyWriteSet(review.candidate,[{kind:postId?'post':'news-display',id:postId ?? siteId,revision}])
    if (released) await confirmIndex(req,ctx,review,row)
    review.assertFresh()
  }
  requireRight(req.user,siteId,postId,right)
  const eventId = await appendEvent(req,{actorId:req.user!.id,requestId,siteId,objectKind:postId?'post':'news-display',
    objectId:postId ?? siteId,action:'news-'+action,fromRev:baseRevision || null,toRev:revision,outcome:'success',
    details:JSON.stringify({locales:'locales' in cmd ? cmd.locales : undefined,
      versionId:cmd.action==='restore' ? cmd.versionId : undefined,
      paths:cmd.action==='return' ? [cmd.path] : review?.check.fields.map(f=>f.path)})})
  return {postId,revision,eventId,...(released && review && {visitorPath:review.check.visitorPath})}
}

export async function writeNews(req:PayloadRequest,siteId:string,input:Obj):Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const cmd = parseNews(input)
  const ctx = await newsContext(req,siteId)
  if (!ctx) fail('NOT_FOUND')
  const row = cmd.postId ? storyById(ctx,cmd.postId) : undefined
  const actorId = req.user.id
  const requestId = cmd.action==='check' ? undefined : key(input.requestId)
  if (requestId) {
    const operation = 'sites/'+siteId+'/news'
    const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,input)})
    if (claim.state==='conflict') fail('KEY_REUSED')
    if (claim.state==='pending') return {status:202,body:{state:'pending',requestId}}
    if (claim.state==='ready') return {status:200,body:replayNews(req,siteId,record(claim.result))}
    if (claim.state!=='claimed') fail('RETRY_LATER')
  }
  if (cmd.siteRevision!==ctx.siteRevision || row && cmd.baseRevision!==row.revision) return stale()
  const right = authorize(req,ctx,cmd,row)
  if (cmd.action==='publish' && row && row.draft.publishedAt>newsDay())
    fail('PUBLISH_BLOCKED','/publishedAt','刊发日期尚未到，请安排定时发布。')
  const review = 'locales' in cmd ? await reviewNews(req,ctx,cmd,row) : undefined
  if (!requestId) {
    if (!review) fail('FORMAT')
    return {status:200,body:review.check}
  }
  const receipt = await mutate(req,ctx,cmd,right,requestId,row,review)
  const {postId,revision,eventId} = receipt
  await completeRequest(req,{actorId,requestId,siteId,result:{kind:'news',siteId,stamp:grantStamp(req.user,siteId),
    right,receipt:{postId,revision,eventId}}})
  return {status:200,body:receipt}
}

export async function planNews(req:PayloadRequest,siteId:string,input:Obj,runAt:number,expiresAt?:string) {
  const cmd = parseNews(input)
  if (cmd.action!=='publish' && cmd.action!=='publishRules' || 'requestId' in input) fail('FORMAT')
  const ctx = await newsContext(req,siteId)
  if (!ctx) fail('NOT_FOUND')
  const row = cmd.postId ? storyById(ctx,cmd.postId) : undefined
  if (cmd.siteRevision!==ctx.siteRevision || row && cmd.baseRevision!==row.revision) return stale()
  authorize(req,ctx,cmd,row)
  if (expiresAt) {
    if (!row || !cmd.locales.includes('zh')) fail('SCOPE_VIOLATION','/expiresLocal','截止时间作用于整稿，请核对中文原稿。')
    requireRight(req.user,siteId,cmd.postId,'withdraw')
  }
  if (row && row.draft.publishedAt>newsDay(runAt)) fail('INVALID_PLAN','/localTime','排期不能早于刊发日期。')
  const deadline = row?.live?.publicUntil ?? row?.post.publicUntil
  if (deadline && !expiresAt && (cmd.locales.includes('zh') || !(Date.parse(deadline)>runAt)))
    fail('INVALID_PLAN','/expiresLocal','原稿已有公开期限，请核对中文原稿并明确新的截止时间。')
  const review = await reviewNews(req,ctx,cmd,row)
  if (!(review.expiry>runAt)) fail('PUBLISH_BLOCKED','/localTime','计划时间超出素材许可，请重新核对。')
  const {siteRevision,postId,baseRevision,locales} = cmd
  const action:'publish'|'publishRules' = cmd.action
  return {target:{action,siteRevision,postId,baseRevision,locales,revisionSet:review.revisionSet},
    confirmation:review.confirmation}
}
