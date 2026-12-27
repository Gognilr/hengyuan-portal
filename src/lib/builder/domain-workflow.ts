import type { Obj } from './command-utils'
import { domainEvents, type DomainAction, type DomainEvent, type DomainRow, type DomainView } from './domain-contract'
import { entranceReady, expiryState, usableRoute } from './domain-public'
import { simulatedHost, type Binding, type Ledger } from './domain-store'
import { matchesDomainFiling } from './filing'
import { tlsUsable } from './tls-state'

export type DomainContext = Ledger & {
  revision:number; live:Obj; now:number; simulation:boolean; operate:boolean; publish:boolean; liveReviewed:boolean
}

export function primaryOf(ctx:DomainContext) {
  return ctx.book.entries.find(item => item.route === 'primary')
}

export function cooled(row:Binding,now:number) {
  return row.route === 'cooling' && row.dns === 'cleared' && !!row.coolingUntil && Date.parse(row.coolingUntil) <= now
}

function records(row:Binding):DomainRow['records'] {
  if (row.route === 'pending' || row.route === 'cooling') return []
  const control = {unknown:'尚未核对',verified:'已验证',lost:'验证失效'}
  const dns = {unknown:'尚未核对',partial:'入口结果不一致',resolved:'全部入口已收敛',cleared:'已清理'}
  const apex = row.host.split('.').length === 2
  return [
    {type:'TXT',name:'_qianyu.'+row.host,value:'local-'+row.bindingId,result:control[row.control]},
    {type:apex ? 'A' : 'CNAME',name:row.host,value:apex ? '192.0.2.47' : 'entry.qianyu.invalid',result:dns[row.dns]},
  ]
}

export function trialPassed(row:Binding,ctx:DomainContext) {
  return row.trial?.passed === true && row.trial.revision === ctx.revision && Date.parse(row.trial.until) > ctx.now
}

function canServe(ctx:DomainContext) {
  return ctx.simulation && ctx.live._status === 'published' && ctx.live.siteStatus === 'active' &&
    (!ctx.live.domain || typeof ctx.live.domain === 'string' && simulatedHost(ctx.live.domain))
}

export function onlinePrimary(ctx:DomainContext) {
  const primary = primaryOf(ctx)
  return !!primary && canServe(ctx) && ctx.liveReviewed && primary.host === ctx.live.domain &&
    usableRoute(primary,ctx.live.filing,ctx.now)
}

// Only expose executable actions. The server recomputes this list in the
// transaction, including on rows from an old tab with no intervening write.
export function domainRow(ctx:DomainContext,row:Binding):DomainRow {
  const {now,publish,operate,simulation} = ctx
  const actions:DomainAction['action'][] = []
  const events:DomainEvent[] = []
  const operator = operate && simulation && simulatedHost(row.host)
  const serving = canServe(ctx)
  const active = onlinePrimary(ctx) && (row.route === 'primary' || row.route === 'alias') &&
    usableRoute(row,ctx.live.filing,now)
  const expiry = expiryState(row,now)
  const reviewed = row.route === 'primary' ? ctx.liveReviewed :
    !!row.filing && matchesDomainFiling(row.filing,ctx.live.filing)
  const passed = trialPassed(row,ctx)
  const ready = entranceReady(row,now)
  const trial = row.trial && !row.trial.passed ? 'failed' : active || passed ? 'passed' : 'unknown'
  const awaiting = row.request !== null
  if (awaiting) {
    actions.push('cancel')
    if (operate) actions.push('reject')
  }
  if (row.route === 'pending') {
    if (operator) actions.push('approve')
  } else if (row.route === 'cooling') {
    if (operator && row.dns !== 'cleared') events.push('cleared')
  } else {
    if (!awaiting) {
      actions.push('requestDetach')
      if (row.route !== 'primary' && row.role !== 'primary') actions.push('requestPrimary')
    }
    if (operator) {
      actions.push('expiry')
      if (row.request === 'detach' && (row.route !== 'primary' || (publish && serving))) actions.push('detach')
      events.push('verified','lost')
      if (row.control === 'verified') {
        events.push('partial','resolved')
        if (publish && serving && row.request !== 'detach') {
          if (row.route !== 'primary') actions.push('filing')
          if (ready && reviewed) {
            events.push('trial','mismatch')
            if (passed && row.route !== 'primary') {
              if (row.role === 'primary' || row.request === 'primary') actions.push('switch')
              if (row.role === 'alias' && row.route !== 'alias' && onlinePrimary(ctx)) actions.push('activateAlias')
            }
            if (row.host === ctx.book.previous && row.route !== 'primary' && passed) {
              actions.push('rollback')
            }
          }
        }
      }
    }
  }
  if (events.length) actions.push('observe')
  let next:string
  if (row.route === 'cooling') next = row.dns !== 'cleared' ? '已解绑，请运维登记遗留解析清理结果。' : '已清理，冷却结束后方可重新申请。'
  else if (row.request === 'detach') next = '待运维核对外链与旧流量，再解除绑定。'
  else if (!simulation || !simulatedHost(row.host)) next = row.route === 'pending' ?
    '仅记录申请。真实接入尚未启用。' : '本机模拟已关闭，接入记录保留，未开放访问。'
  else if (row.route === 'pending') next = '请运维核对授权，确认占用后再验证控制权。'
  else if (row.control !== 'verified') next = '请核对专用 TXT 记录，重新验证控制权。'
  else if (expiry === 'expired') next = '登记期限已到，入口已隔离。请域名管理员确认续费结果。'
  else if (expiry === 'unknown') next = '请核对注册到期日并记录来源。'
  else if (row.dns !== 'resolved') next = '请按解析指引核对所有入口，未收敛前不能切换。'
  else if (!tlsUsable(row,now) || row.coverage !== 'covered') next = '请运维在“证书托管与巡检”核对所有入口。'
  else if (!serving) next = ctx.live.siteStatus === 'paused' ? '本站已暂停，保留托管意向。' :
    ctx.live.domain && !simulatedHost(String(ctx.live.domain)) ? '既有正式域名不参与本机切换。' : '请先发布本站。'
  else if (!reviewed) next = row.route === 'primary' ? '请在备案与版权复核当前主域。' : '请按拟接入的域名重新核对备案。'
  else if (row.host === ctx.book.previous && !passed) next = active ?
    '本机旧址跳转已启用。如需回退，请先重新试切。' : '原主域已隔离。如需回退，请先重新试切。'
  else if (active && row.request !== 'primary') next = expiry === 'soon' ? '注册即将到期，请联系域名管理员。' : '本机映射已启用。'
  else if (row.role === 'alias' && row.request !== 'primary' && !onlinePrimary(ctx)) next = '请先启用可用的主域。'
  else if (!passed) next = trial === 'failed' ? '试切到站不符，请检查入口后重试。' : '请运维确认入口与本站一致并试切。'
  else next = row.route === 'inactive' ? '当前未接入，可按批准方案恢复或申请解绑。' : '请运维确认切换方案。'
  const {host,role,mode,contact,route,request,control,dns,expiresOn,source,checkedAt,observedAt,coolingUntil} = row
  const coverage = row.coverage === 'covered' && !tlsUsable(row,now) ? 'unknown' : row.coverage
  return {host,role,mode,contact,route,request,control,dns,coverage,expiresOn,source,checkedAt,observedAt,coolingUntil,
    records:records(row),reviewed,trial,active,next,expiry,actions,events}
}

export function domainView(ctx:DomainContext):DomainView {
  const {siteId,revision,version,operate,publish,simulation,book,now} = ctx
  const rows = book.entries.filter(item => !cooled(item,now)).map(item => domainRow(ctx,item))
  const primary = rows.find(row => row.route === 'primary')
  const status = ctx.live.siteStatus === 'paused' ? '本站已暂停' : primary ?
    !primary.active ? '主域已隔离' : primary.expiry === 'soon' ? '主域注册即将到期' : '主域已映射' :
    rows.some(row => row.request) ? '域名申请待处理' : '主域尚未接入'
  return {siteId,revision,version,operate,publish,simulation,primary:primary?.host ?? null,previous:book.previous,
    summary:(simulation ? '本机模拟 · ' : '')+status,rows,history:book.history}
}

// All observations are named local fixtures. Never accept record answers,
// URLs, network addresses or certificate data from the client.
export function observe(row:Binding,ctx:DomainContext,event:DomainEvent) {
  const at = new Date(ctx.now).toISOString()
  row.observedAt = at
  switch (event) {
    case 'verified': row.control = 'verified'; break
    case 'lost':
      delete row.tls
      row.control = 'lost'
      row.dns = 'unknown'
      row.coverage = 'unknown'
      row.filing = null
      row.trial = null
      break
    case 'partial': row.dns = 'partial'; row.trial = null; row.coverage = 'unknown'; break
    case 'resolved': row.dns = 'resolved'; break
    case 'trial': case 'mismatch':
      row.trial = {revision:ctx.revision,until:new Date(ctx.now + 15 * 60 * 1000).toISOString(),passed:event === 'trial'}
      break
    case 'cleared': row.dns = 'cleared'; break
  }
  return '本机模拟 · '+domainEvents[event]
}
