import type { PayloadRequest } from 'payload'
import { CommandError, documentById, fail, id, record, requireGrant, save, signature, type Obj, type Reply } from './command-utils'
import { pageDraft } from './draft'
import { exchangeActions, type ExchangeCommand, type ExchangeField, type ExchangeReceipt } from './exchange-contract'
import { batchFingerprint, mappedBatch, type Adapter, type Check } from './exchange-events'
import { parseExchange } from './exchange-input'
import { batchView, exchangeActor, exchangeContext, pageValue, timely } from './exchange-view'
import { confirmPageWrite, planPageWrite } from './page-draft-effect'
import { appendEvent, beginRequest, completeRequest, getRevision } from './store'

type Context = Awaited<ReturnType<typeof exchangeContext>>
type Incoming = Extract<ExchangeCommand,{action:'preview'|'receive'}>

function stale():never {
  fail('STALE','/version','站点授权、来源时效或页面内容已变化，请重新读取差异后再决定。')
}
function connection(context:Context,connectionId:string) {
  const adapter = context.history.adapters.get(connectionId)
  const view = context.view.connections.find(item => item.connectionId === connectionId)
  if (!adapter || !view) fail('NOT_FOUND')
  return {adapter,view}
}
function patch(field:ExchangeField,value:string) {
  return field === 'title' ? {title:value} : field === 'summary' ? {pageHero:{summary:value}} : {seo:{[field]:value}}
}
async function inspectRows(req:PayloadRequest,site:Obj,page:Obj,adapter:Adapter,rows:Incoming['rows']) {
  const checks:Check[] = []
  for (const {column,value} of rows) {
    const mapping = adapter.config.mappings.find(item => item.column === column)
    if (!mapping) fail('INVALID_PLAN','/rows','批次包含未经配置的来源列，请核对映射。')
    const {field} = mapping
    const max = field === 'title' ? 120 : 600
    let problem = !value.trim() || Array.from(value).length > max ? '请用新批次提供 1 至 '+max+' 字的内容。' : ''
    if (!problem) {
      try {
        // Run the same draft planner as the editor. Only correctable content
        // errors are row failures. Permissions and storage errors abort the request.
        await pageDraft(req,site,page,patch(field,value),'zh')
      } catch (error) {
        if (!(error instanceof CommandError) || !['FORMAT','INVALID_PLAN','SCOPE_VIOLATION'].includes(error.code)) throw error
        problem = '页面内容或引用无法保存，请在原稿修复后重放本行。'
      }
    }
    checks.push({column,current:pageValue(page,field),problem})
  }
  return checks
}

async function adopt(req:PayloadRequest,context:Context,page:Obj,pageId:string,revision:number,
  field:ExchangeField,value:string,requestId:string) {
  const {site,actorId,view:{siteId}} = context
  requireGrant(req,siteId,'page','edit',pageId,'zh')
  const {changes,recovered} = await pageDraft(req,site,page,patch(field,value),'zh')
  const plan = await planPageWrite(req,pageId,'zh',changes,recovered)
  const saved = await save(req,'page',pageId,revision,changes,'zh')
  if (saved !== revision+1) fail('RETRY_LATER')
  await confirmPageWrite(req,pageId,plan,false)
  await appendEvent(req,{siteId,actorId,requestId,objectKind:'page',objectId:pageId,action:'save',
    outcome:'success',fromRev:revision,toRev:saved,...(field === 'title' && {details:JSON.stringify({titleChanged:true})})})
  return saved
}

function priorBatch(command:Incoming,adapter:Adapter,now:number) {
  const prior = adapter.batches.get(command.batchId)
  if (prior) {
    if (prior.fingerprint !== batchFingerprint(command)) {
      fail('KEY_REUSED','/batchId','该批次编号对应的来源时间或内容不同，请核对原批次。')
    }
    return prior
  }
  if (Date.parse(command.updatedAt) > now) fail('INVALID_PLAN','/updatedAt','来源更新时间不能晚于当前时间。')
  for (const {column} of command.rows) {
    const latest = adapter.latest.get(column)
    if (latest && latest.updatedAt >= command.updatedAt) {
      fail('INVALID_PLAN','/updatedAt','同一列已有相同时间或更新的批次，请核对来源版次。')
    }
  }
}
async function preview(req:PayloadRequest,context:Context,command:Incoming):Promise<ExchangeReceipt> {
  const {adapter,view} = connection(context,command.connectionId)
  if (!view.actions.includes('preview')) fail('DENIED')
  const {siteId,version} = context.view
  const prior = priorBatch(command,adapter,context.now)
  const page = await documentById(req,'page',adapter.config.pageId)
  if (String(page.site) !== siteId) fail('NOT_FOUND')
  const batch = prior ?? mappedBatch(adapter,command,await inspectRows(req,context.site,page,adapter,command.rows),'',context)
  if (Date.parse(view.validUntil) <= Date.now()) stale()
  return {siteId,version,action:'preview',connectionId:view.connectionId,duplicate:!!prior,
    preview:batchView(adapter,batch,page,Date.now(),false,!prior),
    message:prior ? '该批次已接收，请查看原批次。' : '仅试映射，未接收批次或修改草稿。'}
}

function attach(context:Context,command:Extract<ExchangeCommand,{action:'configure'}>,page:Obj) {
  if (Date.parse(command.validUntil) <= context.now) fail('INVALID_PLAN','/validUntil','请填写未来的授权截止时间。')
  for (const item of context.view.connections) {
    if (item.pageId !== command.pageId || item.state === 'revoked') continue
    if (item.mappings.some(({field}) => command.mappings.some(mapping => mapping.field === field))) {
      fail('INVALID_PLAN','/mappings','所选字段已有权威来源，请先撤销旧连接。')
    }
  }
  return command.mappings.map(({column,field}) => ({column,current:pageValue(page,field),problem:''}))
}

async function execute(req:PayloadRequest,context:Context,command:ExchangeCommand,requestId:string):Promise<ExchangeReceipt> {
  const {view,actorId,authority,boundary,site} = context
  const {siteId} = view
  const pageId = command.action === 'configure' ? command.pageId : connection(context,command.connectionId).view.pageId
  const target = view.pages.find(item => item.pageId === pageId)
  if (!target) fail('NOT_FOUND')
  requireGrant(req,siteId,'page','edit',pageId,'zh')
  const page = await documentById(req,'page',pageId)
  if (String(page.site) !== siteId) fail('NOT_FOUND')
  if (await getRevision(req,'page',pageId) !== target.revision) stale()
  let revision = target.revision
  let checks:Check[] = []
  let message:string = exchangeActions[command.action]+'已完成。'
  let timeLimit:string|undefined
  if (command.action === 'configure') {
    checks = attach(context,command,page)
    message = '已启用本地连接，请先试映射。'
  } else {
    const {adapter,view:current} = connection(context,command.connectionId)
    if (command.action === 'receive' || command.action === 'preview') {
      if (command.action !== 'receive' || !current.actions.includes('receive')) fail('DENIED')
      const prior = priorBatch(command,adapter,context.now)
      if (prior) return {siteId,version:view.version,action:command.action,connectionId:command.connectionId,
        duplicate:true,eventId:prior.eventId,message:'相同批次已接收，未重复写入。'}
      checks = await inspectRows(req,site,page,adapter,command.rows)
      message = !timely(adapter,command.updatedAt,context.now) ? '已记录过期批次，不可采纳。请提供新数据。' :
        checks.some(item => item.problem) ? '已记录批次，部分行映射失败，请查看各行原因。' : '已记录批次，请核对差异。未修改草稿。'
    } else if (command.action === 'replay' || command.action === 'accept' ||
        command.action === 'resolve' || command.action === 'keep') {
      if (current.state !== 'active') fail('DENIED')
      const {batchId,column} = command
      const batch = current.batches.find(item => item.batchId === batchId)
      if (!batch) fail('NOT_FOUND')
      timeLimit = batch.updatedAt
      const chosen = batch.rows.filter(row => column === undefined || row.column === column)
      if (command.action === 'replay') {
        const rows = chosen.filter(row => row.actions.includes('replay'))
        if (!rows.length) fail('INVALID_PLAN','/column','该范围没有可重放的行，请核对最新批次。')
        checks = await inspectRows(req,site,page,adapter,rows)
        message = checks.some(item => item.problem) ? '已重新映射，仍有失败行。未改写草稿。' :
          '已重新映射 '+rows.length+' 行，仍需人工核对。未改写草稿。'
      } else {
        const row = chosen[0]
        if (!row || !row.actions.includes(command.action) || row.current !== pageValue(page,row.field)) stale()
        checks = [{column:row.column,current:row.current,problem:''}]
        if (command.action !== 'keep') {
          revision = await adopt(req,context,page,pageId,revision,row.field,row.value,requestId)
          message = '已采纳到中文草稿，请按原发布流程核对。'
        } else message = '已保留本站值，未改写草稿。'
      }
    } else if (!current.actions.includes(command.action)) fail('DENIED')
  }
  const eventId = await appendEvent(req,{siteId,actorId,requestId,objectKind:'exchange',objectId:pageId,
    action:'exchange-'+command.action,fromRev:target.revision,toRev:revision,outcome:'success',
    details:JSON.stringify({...boundary,authority,command,checks})})
  const connectionId = command.action === 'configure' ? eventId : command.connectionId
  const after = await exchangeContext(req,siteId)
  const updated = connection(after,connectionId)
  if (after.view.blocked || after.actorId !== actorId || after.authority !== authority ||
      after.view.revision !== view.revision || after.history.last !== eventId ||
      after.view.pages.find(item => item.pageId === pageId)?.revision !== revision ||
      (command.action === 'revoke' ? updated.view.state !== 'revoked' :
        ['expired','denied','revoked'].includes(updated.view.state)) ||
      ('batchId' in command && !updated.adapter.batches.get(command.batchId)?.authorized) ||
      (timeLimit && !timely(updated.adapter,timeLimit,after.now))) stale()
  return {siteId,eventId,version:after.view.version,action:command.action,connectionId,message}
}

export async function replayExchange(req:PayloadRequest,operation:string,site:unknown,requestId:string,
  result:unknown):Promise<ExchangeReceipt> {
  const siteId = id(site)
  const stored = record(result)
  if (operation !== 'sites/'+siteId+'/exchange' || stored.kind !== 'exchange' || stored.siteId !== siteId) fail('NOT_FOUND')
  const context = await exchangeContext(req,siteId)
  const event = context.history.events.get(id(stored.eventId))
  const duplicate = stored.duplicate === true
  if (!event || stored.actorId !== context.actorId || stored.authority !== context.authority ||
      stored.requestId !== requestId || stored.version !== context.view.version || context.view.blocked ||
      stored.connectionId !== event.connectionId || stored.action !== event.action || typeof stored.message !== 'string' ||
      (duplicate ? event.action !== 'receive' : event.actorId !== context.actorId ||
        event.requestId !== requestId || event.authority !== context.authority)) stale()
  connection(context,event.connectionId)
  return {siteId,action:event.action,version:context.view.version,connectionId:event.connectionId,
    eventId:event.eventId,message:stored.message,duplicate}
}

export async function exchangeCommand(req:PayloadRequest,siteId:string,method:string,input:unknown):Promise<Reply> {
  if (method === 'GET') return {status:200,body:(await exchangeContext(req,siteId)).view}
  if (method !== 'POST') fail('NOT_FOUND')
  const {actorId,authority} = exchangeActor(req,siteId)
  const {version,requestId,command} = parseExchange(input)
  const operation = 'sites/'+siteId+'/exchange'
  if (command.action !== 'preview') {
    const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,record(input))})
    if (claim.state === 'conflict') fail('KEY_REUSED')
    if (claim.state === 'ready') return {status:200,body:await replayExchange(req,operation,siteId,requestId,claim.result)}
    if (claim.state !== 'claimed') fail('RETRY_LATER')
  }
  const context = await exchangeContext(req,siteId)
  if (context.view.blocked) fail('DENIED')
  if (context.authority !== authority || context.view.version !== version) stale()
  if (command.action === 'preview') return {status:200,body:await preview(req,context,command)}
  const receipt = await execute(req,context,command,requestId)
  await completeRequest(req,{siteId,actorId,requestId,result:{kind:'exchange',actorId,authority,requestId,...receipt}})
  return {status:200,body:receipt}
}
