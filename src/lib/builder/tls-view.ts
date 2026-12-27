import type { PayloadRequest } from 'payload'
import { can, hasPlatform, siteIds } from '../../access/policy'
import type { DomainRow, DomainView } from './domain-contract'
import { domainLedger, ownsDomain, simulatedHost, type Binding } from './domain-store'
import type { DomainContext } from './domain-workflow'
import { projectTransfer } from './project-store'
import { database, versionOfSite } from './store'
import type { TlsDesk, TlsSummary } from './tls-contract'
import { localProblem } from './tls-local'
import { entrances, fresh, matchesBinding, recovery, shortId, stamp, tlsUsable } from './tls-state'
import { tlsOptions } from './tls-workflow'

const owners = {gateway:'平台网关',manual:'人工更新负责人',external:'外部管理方'}
const modes = {gateway:'网关自动续期',manual:'人工更新',external:'外部管理，平台仅监测'}
type Related = NonNullable<TlsDesk['alert']>['sites']

function statusOf(row:Binding,now:number):TlsSummary {
  const state = row.tls
  if (!state) return {status:'尚未接入',expiresAt:null,checkedAt:null,next:'请证书运维确认管理方和入口范围。'}
  const observations = entrances(state.layout).map(point => state.observed[point])
  const first = observations[0]
  const checkedAt = stamp(first?.at)
  const missing = observations.some(item => !item?.reachable || !fresh(item.at,now))
  const expiry = !missing && observations.every(item => item?.until != null)
    ? Math.min(...observations.map(item => item!.until!)) : null
  const expiresAt = stamp(expiry)
  const attention = row.mode === 'external' ? '请联系外部管理方核对证书并重新取样。' :
    row.mode === 'manual' ? '请人工更新负责人核对入口和证书。' : '请证书运维查看作业并复查全部入口。'
  let next = attention
  let status:string
  if (state.suspended) {
    status = '授权失效，计划已暂停'
    next = '请当前证书运维重新授权。'
  } else if (!first) {
    status = state.alert ? '作业未完成，入口状态未知' : '尚未取得入口结果'
    if (!state.alert && row.mode === 'gateway') next = '已安排自动申请，等待入口核验。'
  } else if (missing) status = observations.some(item => !item?.reachable) ? '检查失联，状态未知' : '检查已过期，状态未知'
  else if (expiry !== null && expiry <= now) status = '入口证书已过期'
  else if (state.candidate && observations.some(item => !item?.problem && item?.id === state.candidate?.id)) {
    status = '部分入口待更新'
  } else if (!tlsUsable(row,now) || row.coverage !== 'covered') status = '入口核验未通过'
  else if (state.pending) status = '原版可用，更新未完成'
  else if (state.active && state.active.renewAt <= now) status = '已进入续期窗口'
  else {
    status = '全部入口有效'
    next = row.mode === 'gateway' ? '已安排自动续期。域名注册续费由企业办理。' :
      row.mode === 'manual' ? '请在到期前安排人工更新。' : '平台仅监测，请由外部管理方续期。'
  }
  if (!state.suspended && state.signal) next = '请运维确认访问已恢复，再复查全部入口。'
  return {status,expiresAt,checkedAt,next}
}

function deskOf(row:Binding,now:number):TlsDesk {
  const state = row.tls
  const previous = state && recovery(state,now)
  const alert = state?.alert
  return {
    ...tlsOptions(row,now),bindingId:row.bindingId,owner:owners[row.mode],layout:state?.layout ?? null,
    validation:row.mode === 'gateway' ? '控制权与 HTTP 入口验证（本机模拟）' : '已核准域名与入口样本比对',
    issuer:row.mode === 'gateway' ? '本机模拟签发端' : row.mode === 'manual' ? '人工提供的模拟样本' : '外部管理方模拟样本',
    plannedAt:stamp(state?.plannedAt),attemptedAt:stamp(state?.attemptedAt),retryAt:stamp(state?.retryAt),
    candidate:state?.candidate ? shortId(state.candidate) : null,previous:previous ? shortId(previous) : null,
    alert:alert ? {level:alert.level,message:alert.message,claimed:!!alert.claimedBy,
      since:new Date(alert.since).toISOString(),related:1,sites:[]} : null,
    points:state ? entrances(state.layout).map(point => {
      const observation = state.observed[point]
      const loaded = state.endpoints[point]?.loaded
      const status = !observation ? '等待核验' : !fresh(observation.at,now) ? '检查已过期，状态未知' :
        observation.problem ?? (loaded && localProblem(state.target,loaded,now)) ?? '核验相符'
      return {point,id:observation?.id?.slice(0,8) ?? null,expiresAt:stamp(observation?.until),
        checkedAt:stamp(observation?.at),status}
    }) : [],
    history:state?.history.map(({at,message}) => ({at,message})) ?? [],
  }
}

// Group only the same simulated termination point and failure. Resolve names
// and host links inside the operator's current site grants, never a fleet total.
async function relatedSites(req:PayloadRequest,ctx:DomainContext,groups:Set<string>) {
  const related = new Map<string,Related>()
  if (!groups.size || !ctx.operate || !hasPlatform(req.user,'site.lifecycle')) return related
  const db = await database(req)
  for (const site of siteIds(req.user)) {
    const siteId = String(site)
    if (!can(req.user,'configure',siteId,'sites',siteId)) continue
    const ledger = siteId === ctx.siteId ? ctx : await domainLedger(req,siteId,await projectTransfer(req,siteId))
    for (const row of ledger.book.entries) {
      const group = row.tls?.alert?.group
      if (!group || !groups.has(group) || !row.tls || !matchesBinding(row.tls,row,siteId,ledger.transfer) ||
          !simulatedHost(row.host) || row.control !== 'verified' || row.route === 'pending' || row.route === 'cooling' ||
          !await ownsDomain(db,siteId,ledger.transfer,row)) continue
      const sites = related.get(group) ?? []
      if (sites.some(item => item.siteId === siteId) || await versionOfSite(req,siteId) !== 'v1') continue
      const doc = await req.payload.findByID({req,user:req.user,collection:'sites',id:site,locale:'zh',draft:false,
        overrideAccess:false,depth:0,disableErrors:true,select:{name:true}})
      if (!doc || String(doc.id) !== siteId || !can(req.user,'configure',siteId,'sites',siteId)) continue
      sites.push({siteId,name:doc.name || '站点 '+siteId,host:row.host})
      related.set(group,sites)
    }
  }
  return related
}

function overview(view:DomainView,now:number) {
  if (!view.simulation) return '本机模拟未开启 · 访问和 SSL 证书状态未知'
  const primary = view.rows.find(row => row.route === 'primary')
  const focus = primary ?? view.rows.find(row => row.tls)
  const tls = focus?.tls
  let summary = view.summary
  if (primary) summary += primary.active ? ' · 主域可访问' : ' · 主域不可用'
  if (!focus || !tls) summary += ' · SSL 证书监测未接入'
  else {
    summary += ' · '+(primary ? '' : '待接入域名 · ')+'SSL 证书 · '+tls.status
    if (tls.status !== '尚未接入' && !tls.status.includes('授权失效')) summary += ' · '+modes[focus.mode]
    if (tls.expiresAt && Date.parse(tls.expiresAt) > now) {
      summary += ' · 剩余 '+Math.ceil((Date.parse(tls.expiresAt)-now)/86400000)+' 天'
    }
    if (tls.checkedAt) summary += ' · 上次检查 '+new Date(tls.checkedAt).toLocaleString('zh-CN',
      {timeZone:'Asia/Shanghai',hour12:false,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
  }
  const aliases = view.rows.filter(row => row.route === 'alias' &&
    (!row.active || row.expiry === 'soon' || row.tls?.status !== '全部入口有效'))
  if (aliases.length) summary += ' · '+aliases.length+' 个别名待核对'
  return summary
}

export async function withTlsView(req:PayloadRequest,ctx:DomainContext,view:DomainView,brief=false) {
  const groups = new Map<DomainRow,string>()
  if (ctx.simulation) {
    const db = await database(req)
    for (const row of ctx.book.entries) {
      if (!simulatedHost(row.host) || row.control !== 'verified' || row.route === 'pending' || row.route === 'cooling') continue
      const item = view.rows.find(item => item.host === row.host)
      if (!item) continue
      if (!await ownsDomain(db,ctx.siteId,ctx.transfer,row)) {
        item.active = false
        item.next = '请运维重新核对域名归属。'
        continue
      }
      item.tls = statusOf(row,ctx.now)
      if (brief || !ctx.operate) continue
      item.desk = deskOf(row,ctx.now)
      if (row.tls?.alert?.group) groups.set(item,row.tls.alert.group)
    }
    const related = await relatedSites(req,ctx,new Set(groups.values()))
    for (const [item,group] of groups) {
      const matches = related.get(group)
      if (item.desk?.alert && matches?.some(entry => entry.siteId === ctx.siteId)) {
        item.desk.alert.sites = matches
        item.desk.alert.related = matches.length
      }
    }
  }
  view.summary = overview(view,ctx.now)
  return view
}
