import type { PayloadRequest } from 'payload'
import { can, siteIds } from '../../access/policy'
import { documentById, fail, id, record, signature, type Obj, type Reply } from './command-utils'
import type { ExitAction, ExitCommand, ExitReceipt, ExitView } from './exit-contract'
import { exitPackage } from './exit-package'
import { day, exitState, parseExit, type Participant, type Plan } from './exit-state'
import { projectTransfer } from './project-store'
import { grantStamp, responsible, sitePeople } from './publication-access'
import { appendEvent, beginRequest, completeRequest, getRevision, isBuilderTransaction } from './store'

type Snapshot = Awaited<ReturnType<typeof exitPackage>>
type Context = Awaited<ReturnType<typeof context>>
const allowed = (user:unknown,siteId:string) => can(user,'offboard',siteId,'sites')
function stale():never {
  fail('STALE','/version','站点、许可、移交清单或操作权限已变化，请重新打开核对。')
}
function operator(req:PayloadRequest,siteId:string):Participant {
  if (!req.user || !siteIds(req.user).includes(+siteId)) fail('NOT_FOUND')
  if (!allowed(req.user,siteId)) fail('DENIED')
  return {id:String(req.user.id),grant:grantStamp(req.user,siteId)}
}
async function parties(req:PayloadRequest,siteId:string,plan:Plan) {
  const sender = await responsible(req,plan.sender.id)
  const recipient = await responsible(req,plan.recipient.id)
  return () => !!sender && !!recipient && allowed(sender,siteId) && allowed(recipient,siteId) &&
    grantStamp(sender,siteId) === plan.sender.grant && grantStamp(recipient,siteId) === plan.recipient.grant
}

function options(phase:ExitView['phase'],sender:boolean,receiver:boolean,received:boolean,
  errors:string[],hasRecipient:boolean) {
  const actions:ExitAction[] = []
  let next:string
  if (phase === 'expired') {
    next = '本机恢复期已过。保留记录，请按企业留存安排另行核定，系统不会自动删除。'
  } else if (phase === 'closed') {
    actions.push('reopen')
    next = '本机连接已停用。可在恢复期内演练重开，旧授权不会恢复。公开站点、域名和外部账号未变更。'
  } else if (phase === 'changed') {
    actions.push('cancel')
    next = '内容、归属、许可或授权已变化。请撤销失效清单，再按最新版本发起移交。'
  } else if (phase === 'prepared' || phase === 'accepted') {
    if (sender || receiver) actions.push('download')
    if (phase === 'prepared') {
      if (receiver && received) actions.push('accept')
      next = receiver ? received ? '请在本机核对移交包可读性和摘要，再签收。' : '请下载移交包，在本机核对内容、许可与旧址。'
        : '等待指定接收人用本人账号下载、校验并签收。'
    } else {
      if (sender) actions.push('close')
      next = sender ? '已签收。仅需移交可到此结束，演练关站前请逐项核对接续安排。' : '已完成签收，关站演练由原发起人安排。'
    }
    if (sender || receiver) actions.push('cancel')
  } else if (errors.length) {
    next = errors[0]
  } else if (!hasRecipient) {
    next = '请由授权管理员为另一位接收人授予本站移交权。'
  } else {
    actions.push('prepare')
    next = (phase === 'reopened' ? '已模拟重开，本机连接需重新授权。' : '') +
      '请核对可移交范围、等价旧址和恢复期，指定接收人。'
  }
  return {actions,next}
}

async function context(req:PayloadRequest,siteId:string,reuse?:Snapshot) {
  if (!await isBuilderTransaction(req)) fail('DENIED')
  const who = operator(req,siteId)
  await documentById(req,'site',siteId)
  const transfer = await projectTransfer(req,siteId)
  const revision = await getRevision(req,'site',siteId)
  const state = await exitState(req,siteId,transfer)
  const {last,history,fence,recoverUntil,received} = state
  let phase:ExitView['phase'] = state.phase
  const plan = phase === 'cancelled' || phase === 'reopened' ? null : state.plan
  // A local reopen cannot depend on a still-published original, available
  // media, or the departed employee's old grants. It restores no credentials.
  const source = fence.blocked ? undefined : reuse ?? await exitPackage(req,siteId,transfer,revision,fence.epoch)
  const recipients = plan ? [] : (await sitePeople(req,siteId,user => allowed(user,siteId)))
    .filter(item => item.id !== who.id).sort((a,b) => Number(a.id)-Number(b.id))
  const valid = plan && !fence.blocked ? await parties(req,siteId,plan) : undefined
  if (fence.blocked) {
    if (!plan || !recoverUntil) fail('RETRY_LATER')
    if (Date.parse(recoverUntil) <= Date.now()) phase = 'expired'
  } else if (plan && (!valid?.() || !source || source.errors.length || plan.binding !== source.binding)) {
    phase = 'changed'
  }
  const inventory = source?.inventory ?? plan?.inventory
  const counts = source?.counts ?? plan?.counts
  if (!inventory || !counts) fail('RETRY_LATER')
  const errors = source?.errors ?? []
  const warnings = source?.warnings ?? ['显示关站演练前的清单数量，原件未再次导出。']
  const {actions,next} = options(phase,who.id === plan?.sender.id,who.id === plan?.recipient.id,
    received,errors,!!recipients.length)
  const version = signature('offboard-view',{siteId,transfer,revision,who,phase,actions,
    recipients:recipients.map(item => item.id),last:last?.eventId ?? null,binding:source?.binding ?? null,
    digest:plan?.digest ?? null,received,recoverUntil})
  const view:ExitView = {siteId,revision,version,phase,next,actions,recipients,inventory,counts,errors,warnings,
    digest:plan?.digest ?? null,days:plan?.days ?? null,targets:source?.targets ?? [],history,recoverUntil,
    mappings:phase === 'changed' ? [] : plan?.mappings ?? source?.mappings ?? [],
    senderId:plan?.sender.id ?? null,recipientId:plan?.recipient.id ?? null}
  return {view,source,plan,planId:state.planId,last,transfer,who,valid}
}

function rebuild(ctx:Context) {
  if (!ctx.source || !ctx.plan || !ctx.valid?.() || ctx.source.binding !== ctx.plan.binding) stale()
  const result = ctx.source.build(ctx.plan)
  if (result.digest !== ctx.plan.digest) stale()
  return result.file
}

// A lost download response may be retried with its original request. A
// receipt lookup never includes the package or reads a cached permission.
export async function replayExit(req:PayloadRequest,operation:string,site:unknown,requestId:string,
  result:unknown,includeFile=false):Promise<ExitReceipt> {
  const siteId = id(site)
  const stored = record(result)
  if (operation !== 'sites/'+siteId+'/offboard' || stored.kind !== 'offboard' || stored.siteId !== siteId) fail('NOT_FOUND')
  const ctx = await context(req,siteId)
  const {last,view,who} = ctx
  if (!last || last.eventId !== stored.eventId || last.action !== stored.action || last.requestId !== requestId ||
      last.accountId !== who.id || last.grant !== who.grant || stored.version !== view.version ||
      stored.digest !== last.digest) stale()
  const receipt:ExitReceipt = {siteId,eventId:last.eventId,action:last.action,version:view.version,digest:last.digest}
  if (last.action === 'download' && includeFile) {
    if (!view.actions.includes('download')) fail('DENIED')
    receipt.file = rebuild(ctx)
    if (!ctx.valid?.()) stale()
  }
  return receipt
}

async function transition(req:PayloadRequest,ctx:Context,command:ExitCommand,requestId:string):
  Promise<{details:Obj;digest:string;file?:string}> {
  const {who,view,plan,source,planId} = ctx
  if (!view.actions.includes(command.action)) fail('DENIED','/action','当前账号或移交状态不允许此操作。')
  if (command.action === 'prepare') {
    if (!source || !view.recipients.some(row => row.id === command.recipientId)) {
      fail('INVALID_PLAN','/recipientId','请选择另一位仍有本站移交权的接收人。')
    }
    const user = await responsible(req,command.recipientId)
    if (!user || !allowed(user,view.siteId)) stale()
    const recipient = {id:command.recipientId,grant:grantStamp(user,view.siteId)}
    const packageId = signature('offboard-package',{siteId:view.siteId,transfer:ctx.transfer,issuer:who.id,request:requestId})
    const {days,mappings,equivalent} = command
    const {digest} = source.build({packageId,mappings,days})
    const prepared:Plan = {sender:who,recipient,days,mappings,packageId,binding:source.binding,digest,
      inventory:source.inventory,counts:source.counts}
    return {digest,details:{...prepared,equivalent}}
  }
  if (!plan || !planId) stale()
  const digest = plan.digest
  if (command.action === 'cancel') return {digest,details:{planId}}
  if (command.action === 'reopen') {
    if (!view.recoverUntil || Date.parse(view.recoverUntil) <= Date.now()) stale()
    return {digest,details:{planId}}
  }
  const file = rebuild(ctx)
  if (command.action === 'download') return {digest,details:{planId},file}
  if (command.action === 'accept') {
    if (command.digest !== digest) fail('INVALID_PLAN','/digest','文件摘要不一致，请重新下载本次移交包。')
    return {digest,details:{planId,readable:command.readable}}
  }
  if (command.action !== 'close') fail('FORMAT')
  const recoverUntil = new Date(Date.now()+plan.days*day).toISOString()
  return {digest,details:{planId,checks:command.checks,recoverUntil}}
}

export async function exitCommand(req:PayloadRequest,siteId:string,method:string,input:unknown):Promise<Reply> {
  if (method === 'GET') return {status:200,body:(await context(req,siteId)).view}
  if (method !== 'POST') fail('NOT_FOUND')
  const {id:actorId} = operator(req,siteId)
  const {requestId,version,command} = parseExit(input)
  const operation = 'sites/'+siteId+'/offboard'
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,record(input))})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'ready') return {status:200,body:await replayExit(req,operation,siteId,requestId,claim.result,true)}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  const ctx = await context(req,siteId)
  if (version !== ctx.view.version) stale()
  const {details,digest,file} = await transition(req,ctx,command,requestId)
  const {revision} = ctx.view
  const action = command.action
  const eventId = await appendEvent(req,{siteId,actorId,requestId,action:'offboard-'+action,
    objectKind:'offboard',objectId:siteId,outcome:'success',fromRev:revision,toRev:revision,
    details:JSON.stringify({...details,siteId,transfer:ctx.transfer,revision,digest,grant:ctx.who.grant})})
  // The only write was the decision above. The transaction still owns the
  // same snapshot. Closing blocks exchanges and reopening starts a new epoch.
  const current = await context(req,siteId,ctx.source)
  if (current.last?.eventId !== eventId || current.transfer !== ctx.transfer || current.view.revision !== revision ||
      current.who.grant !== ctx.who.grant || current.view.phase === 'changed' ||
      (action === 'close' && !ctx.valid?.())) stale()
  const receipt:ExitReceipt = {siteId,eventId,action,version:current.view.version,digest}
  await completeRequest(req,{actorId,siteId,requestId,result:{kind:'offboard',...receipt}})
  if (action !== 'cancel' && action !== 'reopen') ctx.source?.assertFresh()
  if (current.valid && !current.valid() || action === 'close' && !ctx.valid?.()) stale()
  return {status:200,body:file === undefined ? receipt : {...receipt,file}}
}
