import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { signature } from './command-utils'
import { monitorCauses, monitorDevices, monitorFreshMs, monitorMeasures, monitorPaths, monitorPoints, monitorQueues,
  monitorResults, monitorReviews, monitorSources, monitorTasks, type Incident, type MonitorSample, type NotificationSummary } from './monitor-contract'
import { conditionKey, groupId, type Channel, type MonitorEvent, type Observed } from './monitor-events'
import { metricState } from './monitor-metrics'
import { grantStamp, responsible } from './publication-access'

type Source = {
  siteId:string; name:string; revision:number; release:number; transfer:number; now:number
  events:MonitorEvent[]; observations:Observed[]
}
type Notice = {summary:NotificationSummary;failed:string[];sent:Map<string,string>;firstFailure:string|null}
type Signal = {
  id:string; cause:MonitorSample['cause']; channel:Channel|null; title:string; source:string; simulated:boolean
  condition:string; criterion:string; level:string; since:string|null; ready:boolean; evidence:string
  failed:string[]; points:string[]; deliveredAt:string|null; retry:boolean; impact:string
  events:MonitorEvent[]; timeline:Incident['timeline']
}
export type Ticket = Pick<Signal,'cause'|'channel'|'failed'|'points'|'evidence'|'deliveredAt'> & {view:Incident;closed:boolean}
const who = (actor:string) => '账号 '+actor
const label = (sample:MonitorSample) => monitorPaths[sample.path]+' · '+monitorPoints[sample.point]+' · '+
  monitorDevices[sample.device]+' · '+(sample.locale === 'zh' ? '中文' : '英文')
const after = (event:MonitorEvent,prior?:MonitorEvent) => !prior || +event.id > +prior.id
function last(events:MonitorEvent[],action:MonitorEvent['decision']['action']) {
  return events.findLast(event => event.decision.action === action)
}
function message(event:MonitorEvent) {
  const change = event.decision
  switch (change.action) {
    case 'claim': return '认领本站告警'
    case 'mitigate': return '登记缓解 · '+monitorMeasures[change.measure]
    case 'verify': return change.passed ? '人工复验通过' : '人工复验未通过，重新处置'
    case 'resolve': return '解除本站告警'
    case 'review': return '复盘改进 · '+monitorReviews[change.improvement]
    case 'observe': return label({...change.observation,id:event.id,revision:event.revision,at:event.at})+
      ' · '+monitorResults[change.observation.result]
  }
}
function history(events:MonitorEvent[]) {
  return events.map(event => ({id:event.id,at:event.at,actor:who(event.actorId),
    message:'v'+event.revision+' · '+message(event)}))
}
function failedCheck(sample:MonitorSample) {
  return sample.result === 'fail' || sample.result === 'offline'
}
function fresh(site:Source,sample:MonitorSample) {
  return +sample.id > site.release && metricState(sample,site.revision,site.now) === 'normal'
}

// An explicit shared fixture has one incident per site, but each failing
// route/device/locale/entry must provide its own newer successful readback.
function pathSignal(site:Source,id:string,rows:Observed[],events:MonitorEvent[]):Signal|null {
  const closed = last(events,'resolve')
  const latest = new Map<string,Observed>()
  const required = new Set<string>()
  const current = events.filter(event => after(event,closed))
  const mitigation = last(current,'mitigate')
  const claim = last(current,'claim')
  const tracked = new Set(current.flatMap(event => event.decision.action === 'review' ? [] : event.points))
  let first:Observed|undefined
  let failure:Observed|undefined
  for (const row of rows) {
    const key = conditionKey(row.sample)
    latest.set(key,row)
    if (tracked.has(row.id)) {
      required.add(key)
      tracked.delete(row.id)
    }
    if (after(row,closed) && failedCheck(row.sample)) {
      required.add(key)
      first ??= row
      failure = row
    }
  }
  let unknown = false
  let staleSince:string|undefined
  for (const [key,row] of latest) {
    const state = metricState(row.sample,site.revision,site.now)
    if (state === 'unknown' || +row.id <= site.release) {
      unknown = true
      required.add(key)
      const expiry = Date.parse(row.at)+monitorFreshMs
      const at = row.sample.result !== 'offline' && expiry < site.now ? new Date(expiry).toISOString() : row.at
      if (!staleSince || at < staleSince) staleSince = at
    }
  }
  if (!required.size && !closed && !claim) return null
  // Remember the exact conditions captured at claim/mitigation even when a
  // stale entry is later sampled again. Missing evidence cannot prove recovery.
  const points = [...latest].filter(([key]) => !required.size || required.has(key)).map(([,row]) => row)
  const primary = first ?? points[0]
  const {cause,source,path} = primary.sample
  const descriptions = points.map(row => label(row.sample))
  const high = rows.some(row => after(row,closed) && row.sample.result === 'fail' &&
    (row.sample.path === 'withdrawal' || row.sample.path === 'identity'))
  const ready = !!mitigation && !tracked.size && points.every(row => after(row,mitigation) && fresh(site,row.sample))
  const evidence = signature('monitor-path-proof',{id,release:site.release,revision:site.revision,
    points:points.map(row => row.id)})
  const since = claim?.since ?? first?.at ?? staleSince ?? null
  const title = cause !== 'single' ? monitorCauses[cause] : path === 'withdrawal' && high ?
    '已撤文件仍可访问' : path === 'identity' && high ? '入口到达错误企业' : monitorTasks[path]
  const failed = points.some(row => row.sample.result === 'fail')
  const impact = unknown ? '观测未知' : failed ? '任务失败' : ready ? '已按原条件重测' : '待复验'
  const timeline = history(events)
  if (staleSince && !failed && !points.some(row => row.sample.result === 'offline')) {
    timeline.push({id:'freshness-'+id,at:staleSince,actor:'观测记录',message:'原结果已失效，当前状态未知，请按原条件重测。'})
    timeline.sort((a,b) => a.at.localeCompare(b.at))
  }
  const simulated = source === 'synthetic' || path === 'intake' || path === 'notice'
  return {id,cause,channel:null,title,source:monitorSources[source],simulated,points:points.map(row => row.id),deliveredAt:null,
    condition:descriptions.join('、'),level:high ? '立即止损' : unknown ? '恢复观测' : '恢复关键服务',
    criterion:'登记缓解后，按上述每一项的原来源、设备、语言与入口，在当前版本重新核对并通过人工复验。'+
      (points.some(row => row.sample.path === 'withdrawal') ? '旧址、缓存及派生件均须不可读取。' : '')+
      (simulated ? '仅解除本机演练告警。' : '仅记录人工核对结论。'),
    since,ready,evidence,failed:[],retry:!!failure && !!mitigation && after(failure,mitigation),
    impact,events,timeline}
}

function noticeSignal(id:string,notice:Notice,events:MonitorEvent[]):Signal|null {
  const {channel,version,failed,pending} = notice.summary
  const closed = last(events,'resolve')
  const current = events.filter(event => after(event,closed))
  const claim = last(current,'claim')
  if (!failed && !closed && !claim) return null
  const original = new Set([...current.flatMap(event => event.failed),...notice.failed])
  const sent = [...original].flatMap(item => notice.sent.get(item) ?? [])
  const allSent = original.size > 0 && sent.length === original.size
  const deliveredAt = allSent ? sent.sort().at(-1) ?? null : null
  const timeline = history(events)
  const start = claim?.since ?? notice.firstFailure ?? closed?.since
  if (start) timeline.push({id:'notification-'+channel,at:start,actor:'站内通知记录',
    message:'已受理，站内通知未送达。'})
  for (const event of events) {
    if (event.decision.action === 'resolve' && event.deliveredAt) timeline.push({
      id:'delivery-'+event.id,at:event.deliveredAt,actor:'站内通知记录',message:'原失败项已逐项核对送达。'})
  }
  if (deliveredAt) timeline.push({id:'delivery-'+channel,at:deliveredAt,actor:'站内通知记录',
    message:'原失败项已逐项核对送达。'})
  timeline.sort((a,b) => a.at.localeCompare(b.at))
  return {id,channel,cause:'single',points:[],deliveredAt,title:monitorQueues[channel]+' · 已受理，站内通知失败',
    source:'本站受理记录',simulated:false,condition:'通知失败 '+failed+' 项，待确认 '+pending+' 项。受理结果不受影响。',
    criterion:'原失败项须逐一取得站内通知送达回执，再人工复验。到期、删除或其他来件成功均不能代替。',
    level:'恢复关键服务',since:claim?.since ?? notice.firstFailure,ready:!failed && allSent,
    evidence:version,failed:[...original],retry:false,impact:failed ? '已收未通知' : allSent ? '原通知已送达' : '待核原件回执',
    events,timeline}
}
export function pathSignals(site:Source) {
  const groups = new Map<string,{rows:Observed[];events:MonitorEvent[]}>()
  for (const row of site.observations) {
    let group = groups.get(row.incidentId)
    if (!group) {
      group = {rows:[],events:[]}
      groups.set(row.incidentId,group)
    }
    group.rows.push(row)
  }
  for (const event of site.events) groups.get(event.incidentId)?.events.push(event)
  const signals:Signal[] = []
  for (const [id,group] of groups) {
    const value = pathSignal(site,id,group.rows,group.events)
    if (value) signals.push(value)
  }
  return signals
}
export function incidentRight(user:unknown,siteId:string,channel:Channel|null) {
  return channel ? can(user,'notificationIncident',siteId,'sites') && can(user,'statistics',siteId,channel) :
    can(user,'incident',siteId,'sites')
}

async function ticket(req:PayloadRequest,site:Source,signal:Signal,owners:Map<string,Awaited<ReturnType<typeof responsible>>>) {
  const {id,cause,channel,title,source,simulated,level,criterion,condition,timeline,evidence,failed} = signal
  const resolved = last(signal.events,'resolve')
  const closed = !!resolved && !signal.since
  const current = closed ? signal.events : signal.events.filter(event => after(event,resolved))
  const claim = last(current,'claim')
  const mitigation = last(current,'mitigate')
  const verified = last(current,'verify')
  const reviewed = last(current,'review')
  const since = signal.since ?? resolved?.since ?? resolved?.at
  if (!since) return
  let owner = claim ? who(claim.actorId) : null
  let mine = false
  if (claim) {
    if (!owners.has(claim.actorId)) owners.set(claim.actorId,await responsible(req,claim.actorId))
    const user = owners.get(claim.actorId)
    if (!user || !incidentRight(user,site.siteId,channel) || grantStamp(user,site.siteId) !== claim.authority) owner = null
    else mine = String(req.user?.id) === claim.actorId
  }
  let state:string
  let next:string
  const actions:Incident['actions'] = []
  if (closed && reviewed && after(reviewed,resolved)) {
    state = '已复盘'
    next = '保留本次记录，继续观察相同任务。'
  } else if (closed) {
    state = '已解除'
    next = '请登记复盘改进措施。'
    if (mine || !owner) actions.push('review')
  } else if (!owner) {
    state = resolved ? '已重开，待认领' : '待认领'
    next = level === '立即止损' ? '立即认领并限制受影响入口。' : '请值守负责人认领，核对影响范围。'
    actions.push('claim')
  } else if (!mitigation || !after(mitigation,claim) || signal.retry ||
      (verified && after(verified,mitigation) && verified.decision.action === 'verify' && !verified.decision.passed)) {
    state = mitigation ? '复验未通过，重新处置' : '已认领'
    next = '先处理受影响的入口，再登记已采取的措施。'
    if (mine) actions.push('mitigate')
  } else if (!signal.ready) {
    state = '待重测'
    next = channel ? '请经办人在对应收件箱核对未通知项，重试后重新读取。' :
      '请质量负责人在“体验与关键路径”按原条件重新登记结果。'
  } else if (!verified || !after(verified,mitigation) || verified.revision !== site.revision ||
      +verified.id <= site.release || verified.evidence !== evidence) {
    state = '待人工复验'
    next = '请按恢复判据核对最新结果，登记人工复验结论。'
    if (mine) actions.push('verify')
  } else {
    state = '复验通过'
    next = '请负责人核准后解除本站告警。其他站点仍需分别处置。'
    if (mine) actions.push('resolve')
  }
  const impact = closed ? state : signal.impact+' · '+state
  const measures:Incident['measures'] = channel ? ['retry','repair'] : level === '立即止损' ? ['isolate'] :
    ['isolate','rollback','repair','reconnect']
  const view:Incident = {id,title,condition,source,simulated,level,state,owner,since,next,criterion,actions,measures,
    affected:[{siteId:site.siteId,name:site.name,impact}],timeline}
  return {view,cause,channel,evidence,failed,points:signal.points,deliveredAt:signal.deliveredAt,closed}
}

export async function monitorTickets(req:PayloadRequest,site:Source,notices:Notice[]) {
  const signals = incidentRight(req.user,site.siteId,null) ? pathSignals(site) : []
  for (const notice of notices) {
    const channel = notice.summary.channel
    if (!incidentRight(req.user,site.siteId,channel)) continue
    const id = groupId(site.siteId,site.transfer,channel)
    const signal = noticeSignal(id,notice,site.events.filter(event => event.incidentId === id))
    if (signal) signals.push(signal)
  }
  const owners = new Map<string,Awaited<ReturnType<typeof responsible>>>()
  const tickets:Ticket[] = []
  for (const signal of signals) {
    const item = await ticket(req,site,signal,owners)
    if (item) tickets.push(item)
  }
  const priority = (item:Ticket) => item.closed ? 3 : item.view.level === '立即止损' ? 0 :
    item.view.level === '恢复关键服务' ? 1 : 2
  return tickets.sort((a,b) => priority(a)-priority(b) || b.view.since.localeCompare(a.view.since))
}
