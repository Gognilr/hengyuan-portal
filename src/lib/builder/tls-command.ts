import type { PayloadRequest } from 'payload'
import { hasPlatform } from '../../access/policy'
import { scheduledExecution } from '../../access/scheduled'
import { localDomainMode } from '../site/domain-mode'
import { fail, fields, id, key, positive, record, requireGrant, signature, type Reply } from './command-utils'
import { domainCertificateBindings } from './domain-command'
import { domainLedger, ownsDomain, simulatedHost, writeLedger, type Binding, type Ledger } from './domain-store'
import { projectTransfer } from './project-store'
import { grantStamp } from './publication-access'
import { appendEvent, beginRequest, completeRequest, database, getRevision, isBuilderTransaction } from './store'
import { tlsLayouts, type TlsAction, type TlsEvent, type TlsLayout, type TlsReceipt } from './tls-contract'
import { matchesBinding, note, raise, tlsUsable, type TlsAuthority } from './tls-state'
import { advance, dueAction, enroll, tlsOptions } from './tls-workflow'

function stale():never {
  fail('STALE','/tls','站点、入口版本或作业状态已变化，请重新读取后核对。')
}

function operator(req:PayloadRequest,siteId:string):TlsAuthority {
  requireGrant(req,siteId,'site')
  if (!req.user || !localDomainMode() || !hasPlatform(req.user,'site.lifecycle')) fail('DENIED')
  return {actorId:String(req.user.id),grant:grantStamp(req.user,siteId)}
}

async function binding(req:PayloadRequest,siteId:string,host:unknown,bindingId:unknown) {
  const scope = await domainCertificateBindings(req,siteId)
  const target = scope.targets.find(item => item.host === host && item.bindingId === bindingId)
  if (!target) stale()
  return {scope,target,revision:await getRevision(req,'site',siteId)}
}

export async function replayTls(req:PayloadRequest,operation:string,site:unknown,result:unknown):Promise<TlsReceipt> {
  const siteId = id(site)
  const stored = record(result)
  const who = operator(req,siteId)
  if (operation !== 'sites/'+siteId+'/tls' || stored.kind !== 'tls' || stored.siteId !== siteId ||
      stored.grant !== who.grant || stored.actorId !== who.actorId || typeof stored.message !== 'string') fail('NOT_FOUND')
  const {scope,target,revision} = await binding(req,siteId,stored.host,stored.bindingId)
  if (scope.transfer !== stored.transfer || scope.version !== stored.version ||
      revision !== stored.revision || target.mode !== stored.mode) stale()
  if (stored.confirmed) {
    const ledger = await domainLedger(req,siteId,scope.transfer)
    const row = ledger.book.entries.find(item => item.bindingId === target.bindingId)
    if (!row || !tlsUsable(row,Date.now())) stale()
  }
  return {siteId,eventId:id(stored.eventId),version:scope.version,revision,message:stored.message}
}

async function currentBinding(req:PayloadRequest,ledger:Ledger,row:Binding) {
  const {siteId,transfer} = ledger
  if (!localDomainMode() || !await isBuilderTransaction(req) || !ledger.book.entries.includes(row) ||
      row.route === 'pending' || row.route === 'cooling' || row.coolingUntil !== null ||
      row.control !== 'verified' || !simulatedHost(row.host) || (row.tls && !matchesBinding(row.tls,row,siteId,transfer)) ||
      await projectTransfer(req,siteId) !== transfer || !await ownsDomain(await database(req),siteId,transfer,row)) stale()
}

type Work = {
  action:TlsAction; event:TlsEvent; layout?:TlsLayout; who:TlsAuthority
  revision:number; requestId:string; automatic:boolean
}

// One domain ledger CAS covers the approved binding, job, every endpoint,
// alarm and protected receipt. A failed local outcome still needs a receipt.
async function commit(req:PayloadRequest,ledger:Ledger,row:Binding,work:Work):Promise<TlsReceipt> {
  const {siteId,transfer} = ledger
  const {who,action,event,layout,requestId,revision,automatic} = work
  const {actorId,grant} = who
  const {host,bindingId,mode} = row
  await currentBinding(req,ledger,row)
  const now = Date.now()
  const prior = row.tls?.history[0]
  let result:string
  if (action === 'enroll') {
    if (row.tls || !layout) stale()
    row.tls = enroll({host,siteId,transfer,bindingId,mode},layout,who,now)
    row.coverage = 'unknown'
    row.trial = null
    result = row.tls.history[0].message
  } else {
    if (!row.tls) stale()
    result = advance(row,action,event,who,now,automatic)
  }
  const state = row.tls
  const message = '本机模拟 · '+result
  const confirmed = row.coverage === 'covered' && tlsUsable(row,now)
  const history = state.history.slice(0,prior ? state.history.indexOf(prior) : state.history.length)
  const version = await writeLedger(req,ledger)
  const details = JSON.stringify({environment:'local',host,mode,automatic,revision,layout:state.layout,
    event,history,alert:state.alert?.level ?? null,plannedAt:state.plannedAt,retryAt:state.retryAt})
  const outcome = action === 'claim' || action === 'authorize' || action === 'enroll' ? 'recorded' :
    confirmed && !state.pending ? 'success' : 'failure'
  const eventId = await appendEvent(req,{actorId,siteId,requestId,action:'tls-'+action,objectKind:'tls',
    objectId:bindingId,fromRev:ledger.version,toRev:version,outcome,details})
  const receipt = {siteId,version,revision,eventId,message}
  await completeRequest(req,{actorId,siteId,requestId,
    result:{...receipt,kind:'tls',actorId,grant,mode,host,bindingId,transfer,confirmed}})
  const live = operator(req,siteId)
  if (live.actorId !== actorId || live.grant !== grant || revision !== await getRevision(req,'site',siteId) ||
      confirmed && !tlsUsable(row,Date.now())) stale()
  return receipt
}

export async function tlsCommand(req:PayloadRequest,siteId:string,input:unknown):Promise<Reply> {
  const who = operator(req,siteId)
  const body = fields(input,['requestId','baseRevision','version','host','bindingId','action','layout','event'])
  const requestId = key(body.requestId)
  const operation = 'sites/'+siteId+'/tls'
  const claim = await beginRequest(req,{actorId:who.actorId,requestId,operation,inputHash:signature(operation,body)})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'ready') return {status:200,body:await replayTls(req,operation,siteId,claim.result)}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  const {scope,target,revision} = await binding(req,siteId,body.host,body.bindingId)
  if (positive(body.baseRevision) !== revision || positive(body.version) !== scope.version) stale()
  const ledger = await domainLedger(req,siteId,scope.transfer)
  const row = ledger.book.entries.find(entry => entry.host === target.host && entry.bindingId === target.bindingId)
  if (!row || ledger.version !== scope.version || row.mode !== target.mode) stale()
  const options = tlsOptions(row,Date.now())
  const action = options.actions.find(name => name === body.action)
  if (!action) fail('INVALID_PLAN','/action','此管理方式或当前作业状态不允许该操作，请重新读取。')
  const layout = (Object.keys(tlsLayouts) as TlsLayout[]).find(key => key === body.layout)
  if (action === 'enroll' ? !layout : 'layout' in body) fail('FORMAT')
  const choices = options.events[action]
  const event = choices?.find(name => name === body.event)
  if (choices ? !event : 'event' in body) fail('FORMAT')
  const receipt = await commit(req,ledger,row,{action,event:event ?? 'ok',layout,who,revision,requestId,automatic:false})
  return {status:200,body:receipt}
}

export async function executeDueTls(req:PayloadRequest,ledger:Ledger,row:Binding) {
  const {siteId,version} = ledger
  const job = scheduledExecution(req)
  const who = operator(req,siteId)
  if (!job || job.siteId !== siteId || !job.scheduleId.startsWith('tls/') || !row.tls ||
      row.tls.authority.actorId !== who.actorId || row.tls.authority.grant !== who.grant) fail('DENIED')
  const {scope,revision} = await binding(req,siteId,row.host,row.bindingId)
  if (scope.transfer !== ledger.transfer || scope.version !== version) stale()
  const action = dueAction(row.tls,Date.now())
  if (!action) return
  const operation = 'sites/'+siteId+'/tls'
  const inputHash = signature(operation,{automatic:true,action,siteId,version,revision,bindingId:row.bindingId,
    transfer:ledger.transfer,wakeAt:row.tls.wakeAt})
  const requestId = 'tls_'+inputHash.slice(0,48)
  const claim = await beginRequest(req,{actorId:who.actorId,requestId,operation,inputHash})
  if (claim.state !== 'claimed') stale()
  await commit(req,ledger,row,{action,event:'ok',who,revision,requestId,automatic:true})
}

// A revoked operator cannot be the actor of a new command. This system-only
// transition can only stop the existing plan. It never touches the endpoints.
export async function suspendTls(req:PayloadRequest,ledger:Ledger,row:Binding) {
  if (req.user || req.payloadAPI !== 'local' || !row.tls || !dueAction(row.tls,Date.now())) fail('DENIED')
  await currentBinding(req,ledger,row)
  const now = Date.now()
  row.tls.suspended = true
  row.tls.wakeAt = null
  note(row.tls,now,'原授权已失效，停止自动作业。')
  raise(row.tls,now,'请当前证书运维重新授权本站计划。')
  await writeLedger(req,ledger)
}
