import { randomUUID } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import { currentAccount } from '../../access/current'
import { hasAction, siteIds } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { hasAsciiControl } from '../ascii-controls'
import { pageRouteEnabled } from '../site/routes'
import { CommandError, documentById, fail, fields, id, language, positive, record, scoped, type Language, type Obj } from './command-utils'
import { pageCandidate } from './page-preview'
import { projectPeople } from './project-access'
import { listRecords, putRecord } from './project-store'
import { proofId, type ProofDetail, type ProofList, type ProofNote, type ProofPage,
  type ProofPoint, type ProofRow, type ProofSetup } from './proof-contract'
import { canHandle, canView, capturePage, findProof, issuerValid, matches, projectManager, proofAnchors,
  proofRights, proofStamp, proofStatus, proofTicket, renderProof, scopeAvailable, withdrawalEpoch, type Member, type Proof, type ProofRecord,
  type Target, type Thread } from './proof-preview'
import { summaryText } from './publication-fields'
import { grantStamp, responsible } from './publication-access'
import { hasVisiblePublicationText } from './publication-language'
import { builderSessionScope, sessionMatches } from './session'
import { getRevision } from './store'

function text(value:unknown,limit:number) {
  if (typeof value!=='string' || value.length>limit || !hasVisiblePublicationText(value) ||
      hasAsciiControl(value,'TAB+LF') || summaryText(value)==='已隐藏敏感内容') {
    fail('INVALID_PLAN','/text','请填写有效说明，勿放入登录凭据、私密链接或业务来件。')
  }
  return value.trim()
}
const actor = (req:PayloadRequest) => id(String(req.user?.id))
const stale = ():never => fail('STALE','/version','试阅记录或页面已有变化，请重新打开原版核对。')
const manages = (req:PayloadRequest,siteId:string) =>
  projectManager(req.user,siteId) && hasAction(req.user,'preview',siteId,'pages')

export async function proofAvailable(req:PayloadRequest,siteId:string) {
  if (!hasAction(req.user,'preview',siteId,'pages')) return false
  if (manages(req,siteId)) return true
  for (const {data} of await listRecords<Proof>(req,siteId,'proof')) {
    if (proofRights(req,siteId,data).canOpen && await scopeAvailable(req,siteId,data)) return true
  }
  return false
}

export async function proofPending(req:PayloadRequest,siteId:string) {
  if (!manages(req,siteId)) return []
  const refs = []
  for (const {recordId,version,data} of await listRecords<Proof>(req,siteId,'proof')) {
    const pending = data.threads.filter(t=>t.state==='pending').length
    if (!proofRights(req,siteId,data).manager || proofStatus(data)!=='active' ||
        (!pending && data.threads.length)) continue
    const step = !await scopeAvailable(req,siteId,data) ? '试阅范围已失效，请核对邀请' :
      pending ? pending+' 条待决' : '等待反馈'
    const label = summaryText(data.page.title).slice(0,36)+' · '+(data.locale==='zh'?'中文':'英文')+
      ' v'+data.revision+' · '+recordId.slice(0,8)+' · '+step
    refs.push({recordId,version,label})
  }
  return refs
}

function visibleThreads(req:PayloadRequest,siteId:string,data:Proof) {
  const {owner,reviewer,assigned} = proofRights(req,siteId,data)
  return data.threads.filter(t=>owner || reviewer || assigned && matches(req,siteId,t.handler))
}
function summary(req:PayloadRequest,siteId:string,{recordId,version,data}:ProofRecord):ProofRow {
  const {manager,canOpen} = proofRights(req,siteId,data)
  const threads = manager ? data.threads : visibleThreads(req,siteId,data)
  return {recordId,version,pageId:data.pageId,revision:data.revision,locale:data.locale,status:proofStatus(data),
    expiresAt:data.expiresAt,manager,canOpen,pending:threads.filter(t=>t.state==='pending').length,
    ...(manager && {title:summaryText(data.page.title).slice(0,120)})}
}

async function list(req:PayloadRequest,siteId:string):Promise<ProofList> {
  if (!hasAction(req.user,'preview',siteId,'pages')) fail('DENIED')
  const rows:ProofRow[] = []
  for (const row of await listRecords<Proof>(req,siteId,'proof')) {
    const {manager,canOpen} = proofRights(req,siteId,row.data)
    if (!manager && !canOpen) continue
    const item = summary(req,siteId,row)
    if (item.status==='active' && !await scopeAvailable(req,siteId,row.data)) {
      if (!manager) continue
      item.canOpen = false
      item.blocked = true
    }
    if (item.canOpen) item.title = summaryText(row.data.page.title).slice(0,120)
    rows.push(item)
  }
  const pages:ProofPage[] = []
  if (manages(req,siteId)) {
    const site = await documentById(req,'site',siteId)
    const locales:Language[] = moduleEnabled(site,'bilingual') ? ['zh','en'] : ['zh']
    for (const locale of locales) {
      const found = await req.payload.find({...scoped(req,locale),collection:'pages',draft:true,sort:'id',
        pagination:false,limit:0,where:{site:{equals:+siteId}},select:{site:true,title:true,slug:true,isHome:true}})
      for (const page of found.docs) {
        const pageId = String(page.id)
        if (page.site!==+siteId || !canView(req.user,siteId,{pageId,locale}) ||
            !hasVisiblePublicationText(page.title) || !pageRouteEnabled(site,page.slug,!!page.isHome)) continue
        pages.push({pageId,locale,revision:await getRevision(req,'page',pageId),title:summaryText(page.title).slice(0,120)})
      }
    }
  }
  return {siteId,rows,pages}
}

// Re-evaluate the chosen user's current account at submission. A removed grant
// cannot bring an older invitation back to life when it is re-issued later.
async function people(req:PayloadRequest,siteId:string,target:Target,handling:boolean) {
  const allowed = handling ? canHandle : canView
  return projectPeople(req,siteId,user=>allowed(user,siteId,target))
}
async function member(req:PayloadRequest,siteId:string,target:Target,value:unknown,handling:boolean):Promise<Member> {
  const userId = id(value)
  const allowed = handling ? canHandle : canView
  const user = await responsible(req,userId)
  if (!user || user.id!==+userId || !siteIds(user).includes(+siteId) || !allowed(user,siteId,target)) {
    fail('SCOPE_VIOLATION','/person','所选成员已不在本页授权范围内。')
  }
  return {id:userId,stamp:grantStamp(user,siteId)}
}

async function basis(req:PayloadRequest,siteId:string,body:Obj) {
  const target = {pageId:id(body.pageId),locale:language(body.locale)}
  if (!projectManager(req.user,siteId) || !canView(req.user,siteId,target)) fail('DENIED')
  const withdrawal = await withdrawalEpoch(req,siteId,target.pageId)
  if (withdrawal<0) fail('INVALID_PLAN','/pageId','本页已撤回，不能开启试阅。')
  const page = await capturePage(req,siteId,target)
  const candidate = await pageCandidate(req,siteId,target.pageId,target.locale,'preview',undefined,undefined,page)
  const revision = candidate.revisionSet['page/'+target.pageId]
  if (revision!==positive(body.revision)) stale()
  if (!hasVisiblePublicationText(candidate.props.page.title) || candidate.props.page.state) fail('INVALID_PLAN')
  return {target,page,candidate,revision,withdrawal}
}

async function prepare(req:PayloadRequest,siteId:string,body:Obj):Promise<ProofSetup> {
  fields(body,['action','pageId','locale','revision'])
  const {target,candidate,revision} = await basis(req,siteId,body)
  return {siteId,...target,revision,candidateId:candidate.candidateId,title:summaryText(candidate.props.page.title),
    people:await people(req,siteId,target,false)}
}

function mayResolve(req:PayloadRequest,siteId:string,data:Proof,thread:Thread) {
  const {owner,assigned} = proofRights(req,siteId,data)
  return owner || assigned && matches(req,siteId,thread.handler)
}
function noteView(req:PayloadRequest,siteId:string,data:Proof,thread:Thread,names:Map<string,string>):ProofNote {
  const {owner,reviewer} = proofRights(req,siteId,data)
  const name = (userId:string)=>userId===actor(req) ? '我' : names.get(userId) ??
    (userId===data.creator.id ? '发起人' : userId===data.reviewer.id ? '评阅人' : '处理人')
  const {id:threadId,point,author,time,text:content,state,handler,responses} = thread
  return {id:threadId,point,author:name(author),time,text:content,state,
    ...(handler && {handler:owner && !names.has(handler.id) ? '原处理人权限已变化，请重新分派' : name(handler.id)}),
    canResolve:state==='pending' && mayResolve(req,siteId,data,thread),
    canRecheck:state!=='pending' && (owner || reviewer),
    responses:responses.map(r=>({...r,author:name(r.author)}))}
}

async function open(req:PayloadRequest,siteId:string,row:ProofRecord):Promise<ProofDetail> {
  const {data} = row
  const candidate = await renderProof(req,siteId,data)
  const {owner,reviewer} = proofRights(req,siteId,data)
  const page = candidate.props.page
  const scene = page.group?.scene ?? page.carbon?.scene ?? page.ruilai?.scene ?? (page.pageRole==='home'?'首页':'内页')
  const anchors = proofAnchors(candidate)
  const currentRevision = candidate.revisionSet['page/'+data.pageId]
  // Only the initiating manager can see a comparison with a newer saved
  // draft. A reviewer receives exactly one invited version.
  if (owner && currentRevision!==data.revision) {
    try {
      const latest = await pageCandidate(req,siteId,data.pageId,data.locale)
      const current = new Map(proofAnchors(latest).map(a=>[a.path,a.before]))
      for (const item of anchors) item.current = current.get(item.path) ?? '原位置已移除'
    } catch (error) {
      if (!(error instanceof CommandError) || !['INVALID_PLAN','STALE'].includes(error.code)) throw error
      for (const item of anchors) item.current = '新稿暂不可对照'
    }
  }
  const choices = owner ? await people(req,siteId,data,true) : []
  const names = new Map(choices.map(person=>[person.id,person.name]))
  if (!await issuerValid(req,siteId,data)) fail('NOT_FOUND')
  return {siteId,...summary(req,siteId,row),title:summaryText(page.title),currentRevision,scene,anchors,
    purpose:data.purpose,people:choices,canComment:owner || reviewer,
    threads:visibleThreads(req,siteId,data).map(t=>noteView(req,siteId,data,t,names)),
    ...proofTicket(req,siteId,row,candidate)}
}

async function checkAccess(req:PayloadRequest,siteId:string,data:Proof) {
  if (!proofRights(req,siteId,data).canOpen || !await scopeAvailable(req,siteId,data) ||
      !proofRights(req,siteId,data).canOpen) fail('NOT_FOUND')
}

// Called only after the check snapshot has closed. A revocation or transfer
// committed during that read must win, even if the old snapshot was valid.
export async function assertProofCheckCurrent(req:PayloadRequest,siteId:string,result:unknown):Promise<void> {
  if (req.transactionID || req.signal?.aborted) fail('RETRY_LATER')
  const reply = record(result)
  const current = await currentAccount(req)
  if (!current?._sid || current.id !== req.user?.id) fail('LOGIN')
  if (reply.siteId !== siteId || reply.actorId !== String(current.id) || reply.role !== current.role ||
      typeof reply.sessionScope !== 'string') fail('DENIED')
  req.user = current
  const row = await findProof(req,siteId,reply.recordId)
  await checkAccess(req,siteId,row.data)
  if (row.version < positive(reply.version)) fail('STALE')
  if (!sessionMatches(builderSessionScope(req.payload.secret,current,current._sid),reply.sessionScope,false)) fail('DENIED')
  if (req.signal?.aborted) fail('RETRY_LATER')
}

export async function readProof(req:PayloadRequest,siteId:string,body:Obj):Promise<object> {
  if (body.action==='list') {
    fields(body,['action'])
    return list(req,siteId)
  }
  if (body.action==='prepare') return prepare(req,siteId,body)
  if (body.action==='open' || body.action==='check') {
    fields(body,['action','recordId'])
    const row = await findProof(req,siteId,body.recordId)
    if (body.action==='open') return open(req,siteId,row)
    await checkAccess(req,siteId,row.data)
    return {siteId,recordId:row.recordId,version:row.version}
  }
  fail('FORMAT')
}

async function invite(req:PayloadRequest,siteId:string,body:Obj) {
  fields(body,['action','pageId','locale','revision','candidateId','reviewerId','purpose','expiresAt'])
  const {target,page,candidate,revision,withdrawal} = await basis(req,siteId,body)
  if (candidate.candidateId!==body.candidateId) stale()
  const reviewer = await member(req,siteId,target,body.reviewerId,false)
  const creator = {id:actor(req),stamp:grantStamp(req.user,siteId)}
  const {expiresAt} = body
  if (typeof expiresAt!=='string' || !Number.isFinite(Date.parse(expiresAt)) ||
      new Date(expiresAt).toISOString()!==expiresAt || Date.parse(expiresAt)<=Date.now()) {
    fail('INVALID_PLAN','/expiresAt','请选择之后的试阅截止时间。')
  }
  const data:Proof = {...target,page,revision,withdrawal,stamp:proofStamp(candidate),creator,reviewer,expiresAt,
    purpose:text(body.purpose,200),threads:[]}
  const recordId = randomUUID()
  const version = await putRecord(req,siteId,'proof',recordId,0,data)
  return {recordId,version,message:'已建立本站试阅邀请，仅所选成员在有效期内可评阅。'}
}

function point(value:unknown,anchors:ReturnType<typeof proofAnchors>):ProofPoint {
  const {device,anchor,x,y} = fields(value,['device','anchor','x','y'])
  if ((device!=='phone' && device!=='tablet' && device!=='desk') || typeof anchor!=='string' ||
      !anchors.some(a=>a.path===anchor) || typeof x!=='number' || typeof y!=='number' ||
      !Number.isInteger(x) || !Number.isInteger(y) || x<0 || y<0 || x>10000 || y>10000) fail('FORMAT')
  return {anchor,device,x,y}
}
const common = ['action','recordId','version']
async function respond(req:PayloadRequest,siteId:string,data:Proof,body:Obj,time:string) {
  const {action} = body
  fields(body,[...common,'threadId',action==='assign'?'handlerId':'text'])
  if (!proofId(body.threadId)) fail('FORMAT')
  const thread = visibleThreads(req,siteId,data).find(t=>t.id===body.threadId)
  if (!thread) fail('NOT_FOUND')
  const {owner,reviewer} = proofRights(req,siteId,data)
  const author = actor(req)
  if (action==='assign') {
    if (!owner || thread.state!=='pending') fail('DENIED')
    const handler = await member(req,siteId,data,body.handlerId,true)
    if (handler.id===thread.handler?.id && handler.stamp===thread.handler.stamp) fail('INVALID_PLAN')
    thread.handler = handler
    thread.responses.push({action,author,time,text:'已分派给本站获授权的处理人。'})
    return '已分派此条批注。'
  }
  const content = text(body.text,1200)
  if (action==='handled' || action==='retained') {
    if (!mayResolve(req,siteId,data,thread) || thread.state!=='pending') fail('DENIED')
    thread.state = action
  } else if (action==='recheck') {
    if ((!owner && !reviewer) || thread.state==='pending') fail('DENIED')
    thread.state = 'pending'
  } else if (action!=='reply') fail('FORMAT')
  thread.responses.push({action,author,time,text:content})
  return action==='recheck'?'已转回原版重新核对。':action==='reply'?'已回复原版批注。':'已记录处理意见。'
}

export async function writeProof(req:PayloadRequest,siteId:string,body:Obj,_requestId:string) {
  if (body.action==='invite') return invite(req,siteId,body)
  const {recordId,version,data} = await findProof(req,siteId,body.recordId)
  const rights = proofRights(req,siteId,data)
  const revoke = body.action==='revoke'
  if (revoke ? !rights.manager : !rights.canOpen) fail('NOT_FOUND')
  if (version!==positive(body.version)) stale()
  const time = new Date().toISOString()
  let message:string
  if (revoke) {
    fields(body,common)
    if (proofStatus(data)!=='active') stale()
    data.revokedAt = time
    message = '试阅已撤销，旧链接和原版图片已停止授权。'
  } else {
    const candidate = await renderProof(req,siteId,data)
    if (body.action==='comment') {
      fields(body,[...common,'point','text'])
      if (!rights.owner && !rights.reviewer) fail('DENIED')
      data.threads.push({id:randomUUID(),author:actor(req),time,text:text(body.text,1200),state:'pending',
        point:point(body.point,proofAnchors(candidate)),responses:[]})
      message = '批注已保留在原版。'
    } else message = await respond(req,siteId,data,body,time)
    if (!proofRights(req,siteId,data).canOpen || !await issuerValid(req,siteId,data)) fail('NOT_FOUND')
  }
  return {recordId,version:await putRecord(req,siteId,'proof',recordId,version,data),message}
}

export async function replayProof(req:PayloadRequest,siteId:string,recordId:string,action:string):Promise<void> {
  const {data} = await findProof(req,siteId,recordId)
  const rights = proofRights(req,siteId,data)
  if (action==='revoke') {
    if (!rights.manager || !data.revokedAt) fail('NOT_FOUND')
    return
  }
  if (!rights.canOpen || (action==='invite' || action==='assign') && !rights.owner ||
      (action==='comment' || action==='recheck') && !rights.owner && !rights.reviewer ||
      (action==='handled' || action==='retained') && !rights.owner && !rights.assigned) fail('NOT_FOUND')
  await renderProof(req,siteId,data)
}
