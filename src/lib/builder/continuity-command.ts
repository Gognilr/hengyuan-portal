import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can, hasPlatform, policyVersion } from '../../access/policy'
import { documentById, fail, fields, id, key, positive, record, requireGrant, signature, type Reply } from './command-utils'
import { continuityActions, type ContinuityAction, type ContinuityReceipt, type ContinuityView } from './continuity-contract'
import { continuityLocal } from './continuity-local'
import { projectTransfer } from './project-store'
import { responsible } from './publication-access'
import { appendEvent, beginRequest, completeRequest, database, firstRow, getRevision, isBuilderTransaction } from './store'

type Signer = {actorId:string; policyVersion:number}
type Approval = {
  siteId:string; transfer:number; revision:number; digest:string; binding:string; expiresAt:string
  applicant:Signer; approver?:Signer; operator?:Signer
}
type EventRow = {
  id:number; object_id:string; actor_id:string; request_id:string; action:string; outcome:string
  time:string; details:string; from_rev:number; to_rev:number
}
const hour = 60 * 60 * 1000
const hash = /^[a-f0-9]{64}$/
const phases = {request:'requested',approve:'approved',window:'scheduled',cancel:'cancelled'} as const
const actions = Object.keys(continuityActions) as ContinuityAction[]

function stale():never {
  fail('STALE','/continuity','站点、恢复点、审批或授权已变化，请重新读取后核对。')
}

function permissions(req:PayloadRequest,siteId:string) {
  requireGrant(req,siteId,'site')
  const recovery = hasPlatform(req.user,'recovery')
  const environment = hasPlatform(req.user,'environment')
  if (!req.user || (!recovery && !environment)) fail('DENIED')
  const who = {actorId:String(req.user.id),policyVersion:policyVersion(req.user)}
  return {who,recovery,environment}
}

function signer(value:unknown):Signer {
  const item = record(value)
  return {actorId:id(item.actorId),policyVersion:positive(item.policyVersion)}
}

// The last event wins, including cancellation. Never look back through a
// transfer, a broken event or an invalidated approval for an older window.
async function latest(req:PayloadRequest,siteId:string,transfer:number) {
  const row = await firstRow<EventRow>(await database(req),sql`
    SELECT id,object_id,actor_id,request_id,action,outcome,time,details,from_rev,to_rev
    FROM builder_events WHERE site_id=${siteId} AND object_kind='continuity' ORDER BY id DESC LIMIT 1`)
  if (!row || row.id <= transfer) return null
  const action = actions.find(name => row.action === 'continuity-'+name)
  if (!action || row.outcome !== 'success' || row.object_id !== siteId || !row.details) fail('RETRY_LATER')
  const data = record(JSON.parse(row.details))
  if (data.siteId !== siteId || data.transfer !== transfer || data.revision !== row.from_rev ||
      data.revision !== row.to_rev || typeof data.binding !== 'string' || !hash.test(data.binding) ||
      typeof data.digest !== 'string' || !hash.test(data.digest) || typeof data.expiresAt !== 'string' ||
      !Number.isFinite(Date.parse(data.expiresAt)) || !Number.isFinite(Date.parse(row.time)) ||
      Date.parse(data.expiresAt) > Date.parse(row.time)+hour) fail('RETRY_LATER')
  const applicant = signer(data.applicant)
  const approver = data.approver === undefined ? undefined : signer(data.approver)
  const operator = data.operator === undefined ? undefined : signer(data.operator)
  if (applicant.actorId === approver?.actorId || (operator && !approver) ||
      (action === 'request' && (applicant.actorId !== row.actor_id || approver)) ||
      (action === 'approve' && (approver?.actorId !== row.actor_id || operator)) ||
      (action === 'window' && operator?.actorId !== row.actor_id)) fail('RETRY_LATER')
  const details:Approval = {siteId,transfer,revision:positive(data.revision),digest:data.digest,binding:data.binding,
    expiresAt:data.expiresAt,applicant,approver,operator}
  return {eventId:String(row.id),actorId:row.actor_id,requestId:row.request_id,action,details}
}

// Only policy generations are recorded. Resolve all participants again in
// the same transaction, including temporary grants and account freezes.
async function validSigners(req:PayloadRequest,details:Approval) {
  const {siteId,applicant,approver,operator} = details
  async function allowed(who:Signer,role:'recovery'|'environment') {
    const user = await responsible(req,who.actorId)
    return () => !!user && policyVersion(user) === who.policyVersion &&
      can(user,'configure',siteId,'sites',siteId) && hasPlatform(user,role)
  }
  const checks = [await allowed(applicant,'recovery')]
  if (approver) checks.push(await allowed(approver,'recovery'))
  if (operator) checks.push(await allowed(operator,'environment'))
  return () => Date.parse(details.expiresAt) > Date.now() && checks.every(check => check())
}

async function context(req:PayloadRequest,siteId:string) {
  const {who,recovery,environment} = permissions(req,siteId)
  if (!await isBuilderTransaction(req)) fail('DENIED')
  await documentById(req,'site',siteId)
  const transfer = await projectTransfer(req,siteId)
  const revision = await getRevision(req,'site',siteId)
  const {binding,point,result,resultEvent,...environmentInfo} = await continuityLocal(req,siteId,transfer)
  const {isolated,compatible,issue} = environmentInfo
  const ready = isolated && compatible && !issue && !!point && hash.test(point.digest) && hash.test(binding)
  const event = await latest(req,siteId,transfer)
  const details = event?.details
  const same = details && details.binding === binding && details.digest === point?.digest && details.revision === revision
  const readback = same && event?.action === 'window' && event.eventId === resultEvent ? result : null
  const valid = same && ready ? await validSigners(req,details) : undefined
  const phase = !event ? 'idle' : valid?.() ? phases[event.action] : 'expired'
  const eventId = event?.eventId ?? null
  const version = (last:string|null,state:ContinuityView['phase']) => signature('continuity',{
    siteId,transfer,revision,binding,digest:point?.digest ?? null,ready,last,state,who,recovery,environment,
  })
  const options:ContinuityAction[] = []
  let next:string
  if (readback) {
    next = !recovery ? '请由备份运维核对本次回执。' : readback.status === 'failed'
      ? '请保留失败副本，排查原因后重新申请。' : '请核对本站提取清单和其他站点摘要。共享库未覆盖。'
  } else if (!ready) {
    next = issue || '请先核对隔离环境、备份清单与配套版本。'
  } else if (phase === 'requested') {
    if (recovery && who.actorId !== details?.applicant.actorId) options.push('approve')
    next = options.length ? '请核对本站恢复点后审批。' : '等待另一位有本站权限的备份运维审批。'
  } else if (phase === 'approved') {
    if (environment) options.push('window')
    next = environment ? '请核对环境与程序版本后安排停写核对。' : '等待环境与发布运维安排停写核对。'
  } else if (phase === 'scheduled') {
    next = '工作室仅记录核对安排，未执行停写。请在隔离环境按恢复手册核对并回读结果。'
  } else {
    next = recovery ? '请核对备份范围和恢复点后申请本站隔离提取。' : '等待备份运维申请和审批。'
  }
  if (ready && (readback || phase === 'idle' || phase === 'expired' || phase === 'cancelled')) {
    if (recovery) options.push('request')
  } else if (ready && (recovery || (environment && phase === 'scheduled'))) {
    options.push('cancel')
  }
  const view:ContinuityView = {siteId,version:version(eventId,phase),recovery,environment,...environmentInfo,
    point:recovery ? point : null,result:recovery ? readback : null,phase,eventId,
    expiresAt:details?.expiresAt ?? null,next,actions:options}
  return {view,who,transfer,revision,point,binding,event,version,valid}
}

export async function replayContinuity(req:PayloadRequest,operation:string,site:unknown,requestId:string,
  result:unknown):Promise<ContinuityReceipt> {
  const siteId = id(site)
  const stored = record(result)
  if (operation !== 'sites/'+siteId+'/continuity' || stored.kind !== 'continuity' || stored.siteId !== siteId) fail('NOT_FOUND')
  const {view,event,who,valid} = await context(req,siteId)
  if (!event || event.eventId !== stored.eventId || event.action !== stored.action || event.actorId !== who.actorId ||
      event.requestId !== requestId || stored.version !== view.version || !valid?.()) stale()
  return {siteId,eventId:event.eventId,action:event.action,version:view.version}
}

export async function continuityCommand(req:PayloadRequest,siteId:string,method:string,input:unknown):Promise<Reply> {
  if (method === 'GET') return {status:200,body:(await context(req,siteId)).view}
  if (method !== 'POST') fail('NOT_FOUND')
  const {who,recovery,environment} = permissions(req,siteId)
  const body = fields(input,['requestId','version','action'])
  const requestId = key(body.requestId)
  const action = actions.find(name => name === body.action)
  if (!action || typeof body.version !== 'string' || !hash.test(body.version)) fail('FORMAT')
  if (action === 'window' ? !environment : action !== 'cancel' && !recovery) fail('DENIED')
  const operation = 'sites/'+siteId+'/continuity'
  const {actorId} = who
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,body)})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'ready') return {status:200,body:await replayContinuity(req,operation,siteId,requestId,claim.result)}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  const {view,event,version,transfer,revision,binding,point,valid} = await context(req,siteId)
  if (view.version !== body.version) stale()
  if (!point || !view.actions.includes(action)) fail('DENIED','/action','当前授权或审批状态不允许此操作，请重新核对。')
  let details:Approval
  if (action === 'request') {
    details = {siteId,transfer,revision,binding,digest:point.digest,
      expiresAt:new Date(Date.now()+hour).toISOString(),applicant:who}
  } else {
    if (!event || !valid?.()) stale()
    details = {...event.details}
    if (action === 'approve') details.approver = who
    if (action === 'window') details.operator = who
  }
  // Record the decision only. This command never stops writers or starts a restore.
  const eventId = await appendEvent(req,{actorId,siteId,requestId,action:'continuity-'+action,
    objectKind:'continuity',objectId:siteId,fromRev:revision,toRev:revision,outcome:'success',details:JSON.stringify(details)})
  const receipt:ContinuityReceipt = {siteId,eventId,action,version:version(eventId,phases[action])}
  await completeRequest(req,{actorId,siteId,requestId,result:{kind:'continuity',...receipt}})
  if (action !== 'request' && !valid?.()) stale()
  return {status:200,body:receipt}
}
