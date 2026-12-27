import type { PayloadRequest } from 'payload'
import { can, scopes, siteIds } from '../../access/policy'
import { canReadPage } from '../site/context'
import { specialPage } from '../site/routes'
import { documentById, fail, record, scoped, signature, type Obj } from './command-utils'
import type { ExchangeBatch, ExchangeConnection, ExchangeField, ExchangeRow, ExchangeView } from './exchange-contract'
import { exchangeHistory, type Adapter, type LocalBatch } from './exchange-events'
import { exchangeFence } from './exit-state'
import { projectTransfer } from './project-store'
import { grantStamp, responsible } from './publication-access'
import { getRevision, isBuilderTransaction } from './store'

export function exchangeActor(req:PayloadRequest,siteId:string) {
  if (!req.user || !siteIds(req.user).includes(+siteId)) fail('NOT_FOUND')
  if (!can(req.user,'exchange',siteId,'sites')) fail('DENIED')
  return {actorId:String(req.user.id),authority:grantStamp(req.user,siteId)}
}
function mayEdit(user:unknown,siteId:string,pageId:string) {
  // The normal draft guard compares both translations before committing.
  return canReadPage(user,siteId,pageId) && can(user,'edit',siteId,'pages',pageId,'zh')
}
export function pageValue(page:Obj,field:ExchangeField) {
  const value = field === 'title' ? page.title : field === 'summary' ?
    record(page.pageHero ?? {}).summary : record(page.seo ?? {})[field]
  if (value == null) return ''
  if (typeof value !== 'string') fail('RETRY_LATER')
  return value
}
export function timely(adapter:Adapter,updatedAt:string,now:number) {
  return Date.parse(updatedAt) <= now && Date.parse(updatedAt)+adapter.config.intervalHours*3600000 > now
}
export function batchView(adapter:Adapter,batch:LocalBatch,page:Obj,now:number,active:boolean,preview=false):ExchangeBatch {
  const rows = batch.rows.map((row):ExchangeRow => {
    const {column,field,value,baseline,attempts} = row
    const current = pageValue(page,field)
    const actions:ExchangeRow['actions'] = []
    let state:ExchangeRow['state']
    let reason:string
    if (row.closed) {
      state = row.closed
      reason = state === 'accepted' ? '已写入当时的中文草稿，发布仍走原流程。' :
        state === 'kept' ? '已保留当时的本站内容。' : '核对时内容相同，未重复写入。'
    } else if (!preview && adapter.latest.get(column) !== batch) {
      state = 'superseded'
      reason = '该列已有更新的来源值，请核对最新批次。'
    } else if (!batch.authorized) {
      state = 'denied'
      reason = '送入批次的账号权限已变化，请由有权人员重新提供新批次。'
    } else if (!timely(adapter,batch.updatedAt,now)) {
      state = 'stale'
      reason = '数据已超过更新间隔，请提供新批次。'
    } else {
      if (row.problem) {
        state = 'failed'
        reason = row.problem
      } else if (current === value) {
        state = 'unchanged'
        reason = '重放可确认本行一致，不会写入草稿。'
      } else if (current !== baseline) {
        state = 'conflict'
        reason = '本站值已偏离上次核对的内容，请逐项比较后决定。'
        actions.push('keep','resolve')
      } else {
        state = 'pending'
        reason = '确认来源和内容后可采纳到中文草稿。'
        actions.push('accept','keep')
      }
      actions.push('replay')
    }
    return {column,field,value,baseline,current,state,attempts,reason,actions:active && !preview ? actions : []}
  })
  return {batchId:batch.batchId,updatedAt:batch.updatedAt,rows,canReplay:rows.some(row => row.actions.includes('replay'))}
}
function connection(adapter:Adapter,page:Obj,now:number,blocked:boolean,authorized:boolean):ExchangeConnection {
  const {connectionId,ownerId,config} = adapter
  const state = blocked ? 'blocked' : adapter.revoked ? 'revoked' : !authorized ? 'denied' :
    Date.parse(config.validUntil) <= now ? 'expired' : adapter.paused ? 'paused' : adapter.offline ? 'offline' : 'active'
  const actions:ExchangeConnection['actions'] = []
  if (state === 'active') actions.push('preview','receive','offline','pause')
  if (state === 'offline') actions.push('online','pause')
  if (state === 'paused') actions.push('resume')
  if (!blocked && !adapter.revoked) actions.push('revoke')
  const batches = Array.from(adapter.batches.values(),batch => batchView(adapter,batch,page,now,state === 'active')).reverse()
  const lastUpdatedAt = batches.reduce<string|null>((last,batch) =>
    !last || last < batch.updatedAt ? batch.updatedAt : last,null)
  const fresh = state === 'active' && config.mappings.every(({column}) => {
    const latest = adapter.latest.get(column)
    return !!latest?.authorized && timely(adapter,latest.updatedAt,now) &&
      !latest.rows.find(row => row.column === column)?.problem
  })
  const next = {
    blocked:'本站暂停交换。恢复后请重新核对授权。',
    revoked:'授权已撤销。如需恢复，请重新配置。',
    expired:'授权已到期，请撤销旧配置后重新授权。',
    denied:'原负责人权限已变，请撤销后由有权人员重新配置。',
    paused:'确认仍需使用此来源后再启用。',
    offline:'已停止接收和采纳。请核实来源恢复后再继续。',
    active:!lastUpdatedAt ? '先试映射，再送入待核。' : !fresh ? '请补充缺失、失败或过期的来源列。' :
      batches.some(batch => batch.canReplay) ? '请核对批次差异，采纳后仅更新草稿。' : '本次核对已完成，请按更新间隔提供新数据。',
  }[state]
  return {...config,connectionId,ownerId,state,actions,batches,lastUpdatedAt,fresh,next}
}

export async function exchangeContext(req:PayloadRequest,siteId:string) {
  if (!await isBuilderTransaction(req)) fail('DENIED')
  const {actorId,authority} = exchangeActor(req,siteId)
  const site = await documentById(req,'site',siteId)
  const transfer = await projectTransfer(req,siteId)
  const fence = await exchangeFence(req,siteId,transfer)
  const boundary = {siteId,transfer,epoch:fence.epoch}
  const blocked = fence.blocked || (site.siteStatus !== 'active' && site.siteStatus !== 'staging')
  const revision = await getRevision(req,'site',siteId)
  const history = await exchangeHistory(req,boundary)
  const mayList = scopes(req.user,'edit','pages').some(scope => scope.site === +siteId &&
    (!scope.locale || scope.locale === 'zh')) &&
    scopes(req.user,'read','pages').some(scope => scope.site === +siteId && !scope.locale)
  const found = mayList ? await req.payload.find({...scoped(req),collection:'pages',draft:true,
    where:{site:{equals:+siteId}},sort:'id',limit:0,pagination:false,
    select:{site:true,title:true,pageRole:true,slug:true,featureKind:true,pageHero:{summary:true},
      seo:{metaTitle:true,metaDescription:true}}}) : {docs:[]}
  const pages:ExchangeView['pages'] = []
  const targets = new Map<string,Obj>()
  for (const doc of found.docs) {
    const pageId = String(doc.id)
    if (String(doc.site) !== siteId || specialPage(doc) === 'application' || !mayEdit(req.user,siteId,pageId)) continue
    targets.set(pageId,record(doc))
    pages.push({pageId,title:doc.title || '页面 '+pageId,revision:await getRevision(req,'page',pageId)})
  }
  const people = new Map<string,unknown>([[actorId,req.user]])
  for (const item of history.adapters.values()) {
    if (item.revoked || !targets.has(item.config.pageId)) continue
    for (const person of [item.ownerId,...Array.from(item.latest.values(),batch => batch.sender.actorId)]) {
      if (!people.has(person)) people.set(person,await responsible(req,person))
    }
  }
  const valid = (account:string,stamp:string,pageId:string) => {
    const person = people.get(account)
    return can(person,'exchange',siteId,'sites') && mayEdit(person,siteId,pageId) && grantStamp(person,siteId) === stamp
  }
  const now = Date.now()
  const connections:ExchangeConnection[] = []
  for (const adapter of history.adapters.values()) {
    const target = targets.get(adapter.config.pageId)
    if (!target) continue
    const authorized = valid(adapter.ownerId,adapter.authority,adapter.config.pageId)
    // Another reviewer cannot replay a submission under a replacement grant.
    for (const batch of new Set(adapter.latest.values())) {
      batch.authorized = valid(batch.sender.actorId,batch.sender.authority,adapter.config.pageId)
    }
    connections.push(connection(adapter,target,now,blocked,authorized))
  }
  const version = signature('exchange',{...boundary,revision,blocked,actorId,authority,pages,last:history.last,
    states:connections.map(item => [item.connectionId,item.state,item.fresh,
      item.batches.map(batch => batch.rows.map(row => [row.state,row.current]))])})
  const view:ExchangeView = {siteId,revision,version,asOf:new Date(now).toISOString(),blocked,pages,connections}
  return {site,actorId,authority,boundary,view,history,now}
}
