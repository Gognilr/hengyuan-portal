import type { PayloadRequest } from 'payload'
import { can, scopes, siteIds } from '../../access/policy'
import { spaceAsciiControls } from '../ascii-controls'
import { monitorPermissions } from '../site/context'
import { assignedDesignPack } from './brand-identity'
import { documentById, fail, id, record, scoped, signature, type Reply } from './command-utils'
import { monitorActions, monitorQueues, monitorSources, monitorTasks, type AuditEntry, type MonitorPath, type MonitorReceipt, type MonitorSample,
  type MonitorView } from './monitor-contract'
import { groupId, monitorEvents, parseMonitorCommand } from './monitor-events'
import { monitorEvidence } from './monitor-evidence'
import { incidentRight, monitorTickets, pathSignals, type Ticket } from './monitor-incidents'
import { monitorMetrics } from './monitor-metrics'
import { projectTransfer } from './project-store'
import { grantStamp } from './publication-access'
import { appendEvent, beginRequest, completeRequest, getRevision, isBuilderTransaction } from './store'

function stale():never {
  fail('STALE','/version','站点、任务结果、负责人或操作权限已变化，请重新读取后核对。')
}
function permissions(req:PayloadRequest,siteId:string) {
  if (!req.user || !siteIds(req.user).includes(+siteId)) fail('NOT_FOUND')
  const access = monitorPermissions(req.user,siteId)
  if (!Object.values(access).some(Boolean)) fail('DENIED')
  const sources:MonitorSample['source'][] = []
  if (can(req.user,'synthetic',siteId,'sites')) sources.push('synthetic')
  if (can(req.user,'manualCheck',siteId,'sites')) sources.push('manual')
  return {access,sources,actorId:String(req.user.id),authority:grantStamp(req.user,siteId)}
}
const siteName = (name:unknown,siteId:string) =>
  (typeof name === 'string' && spaceAsciiControls(name).trim()) || '站点 '+siteId

// Only local, explicitly shared exercises can be joined. Read the other
// authorized sites independently. Neither a claim nor a closure is shared.
async function relatedSites(req:PayloadRequest,siteId:string,tickets:Ticket[],now:number) {
  const groups = tickets.filter(ticket => ticket.cause !== 'single' && !ticket.closed)
  if (!groups.length) return
  const allowed = new Set(scopes(req.user,'incident','sites').map(grant => grant.site))
  allowed.delete(+siteId)
  if (!allowed.size) return
  const sites = await req.payload.find({...scoped(req),collection:'sites',draft:true,limit:0,pagination:false,
    where:{and:[{id:{in:[...allowed]}},{designVersion:{equals:'v1'}}]},select:{name:true}})
  for (const site of sites.docs) {
    const peer = String(site.id)
    if (!allowed.has(site.id) || !incidentRight(req.user,peer,null)) continue
    const transfer = await projectTransfer(req,peer)
    const revision = await getRevision(req,'site',peer)
    const name = siteName(site.name,peer)
    const history = await monitorEvents(req,peer,transfer)
    const signals = pathSignals({siteId:peer,name,revision,transfer,now,...history})
    for (const group of groups) {
      const match = signals.find(row => row.cause === group.cause && row.since)
      if (match) group.view.affected.push({siteId:peer,name,impact:match.impact+' · '+match.condition})
    }
  }
}

async function context(req:PayloadRequest,siteId:string,detail=false) {
  if (!await isBuilderTransaction(req)) fail('DENIED')
  const {access,sources,actorId,authority} = permissions(req,siteId)
  const site = await documentById(req,'site',siteId)
  const name = siteName(site.name,siteId)
  const transfer = await projectTransfer(req,siteId)
  const revision = await getRevision(req,'site',siteId)
  const pack = await assignedDesignPack(req,site)
  const bilingual = record(site.enabledModules ?? {}).bilingual === true
  const paths:MonitorPath[] = []
  if (access.quality) {
    paths.push('home')
    if (pack === 'group') paths.push('industry','journal')
    if (pack === 'carbon') paths.push('technical')
    if (pack === 'ruilai') paths.push('delivery')
    paths.push('intake','notice','withdrawal','identity','keyboard','reader','translation','fallback')
  }
  const history = await monitorEvents(req,siteId,transfer)
  const {audit,truncated,notifications:summary,internal} = await monitorEvidence(req,siteId,transfer,detail && access.runAudit)
  const notifications = summary.filter(row => access.quality || incidentRight(req.user,siteId,row.channel))
  const notices = notifications.map(row => {
    const proof = internal[row.channel]
    if (!proof) fail('RETRY_LATER')
    return {summary:row,...proof}
  })
  const now = Date.now()
  const samples = history.observations.map(row => row.sample).filter(sample =>
    sources.includes(sample.source) && paths.includes(sample.path))
  const metrics = monitorMetrics(samples,paths,revision,now,sources[0],sources,history.release)
  const tickets = access.incident ? await monitorTickets(req,{siteId,name,revision,transfer,now,...history},notices) : []
  const incidents = tickets.map(ticket => ticket.view)
  // Read-only audit rows and peer sites never become targets of a decision.
  const version = signature('monitor-view',{siteId,revision,transfer,pack:pack ?? null,bilingual,actorId,authority,
    release:history.release,access,sources,last:samples.at(-1)?.id ?? null,
    states:metrics.map(row => row.state),notifications:notifications.map(row => row.version),
    tickets:tickets.map(({view,evidence}) => [view.id,view.timeline.at(-1)?.id ?? null,view.owner,view.state,view.actions,evidence])})
  if (detail) await relatedSites(req,siteId,tickets,now)
  if (detail && access.runAudit) {
    // Correlate the latest release, routing and template changes without
    // assigning blame. No change metadata reaches an incident-only account.
    const changes = new Map<string,AuditEntry>()
    for (const row of audit) {
      if (!row.at || row.gap) continue
      const kind = row.action.includes('发布') ? '发布' : row.category === '域名模拟' ? '域名' :
        row.action.includes('配置') || row.category === '批量作业' ? '配置' : null
      if (kind && !changes.has(kind)) changes.set(kind,row)
    }
    for (const item of incidents) {
      for (const row of changes.values()) {
        item.timeline.push({id:'change-'+row.id,at:row.at,actor:row.actor,
          message:'相关变更，原因待核 · '+row.action+' · '+row.target+' · '+row.outcome})
      }
      item.timeline.sort((a,b) => a.at.localeCompare(b.at))
    }
    for (const event of history.events) {
      const decision = event.decision
      if (decision.action === 'observe' ? !sources.includes(decision.observation.source) :
        !incidentRight(req.user,siteId,event.channel)) continue
      const target = decision.action === 'observe' ? monitorTasks[decision.observation.path] :
        event.channel ? monitorQueues[event.channel]+'站内通知' : '本站路径告警'
      audit.push({id:event.id,at:event.at,actor:'账号 '+event.actorId,target,revision:'v'+event.revision,gap:false,
        action:monitorActions[decision.action],category:decision.action === 'observe' ?
          monitorSources[decision.observation.source] : '故障处置',outcome:'已登记'})
    }
    audit.sort((a,b) => b.at.localeCompare(a.at))
  }
  const entries = audit.slice(0,100)
  const view:MonitorView = {siteId,revision,version,asOf:new Date(now).toISOString(),access,sources,paths,
    metrics,incidents,notifications,audit:entries,gaps:entries.filter(item => item.gap).length,
    truncated:truncated || audit.length > entries.length}
  return {view,tickets,actorId,authority,transfer,history,bilingual}
}

// W05 gets one actionable line, never the audit log or the underlying cases.
export async function monitorReminder(req:PayloadRequest,siteId:string) {
  const access = permissions(req,siteId).access
  if (!access.incident && !access.quality) fail('DENIED')
  const {view,tickets} = await context(req,siteId)
  const ticket = tickets.find(item => !item.closed)
  const base = {siteId,revision:view.revision}
  if (ticket) {
    const item = ticket.view
    return {...base,section:'incident',cause:ticket.cause,since:item.since,
      message:[item.source,item.level,item.title,item.owner ?? '待认领',item.next].join(' · ')}
  }
  const notice = view.notifications.find(row => row.failed)
  if (access.quality && notice) return {...base,section:'quality',cause:'single',since:notice.lastAt,
    message:monitorQueues[notice.channel]+'已受理，站内通知失败。请经办人核对收件箱。'}
  const metric = view.metrics.find(row => row.state === 'abnormal') ??
    view.metrics.find(row => row.state === 'unknown' && row.lastAt) ??
    view.metrics.find(row => row.state === 'affected')
  return {...base,section:access.quality ? 'quality':'incident',cause:metric?.cause ?? 'single',
    since:metric?.lastAt ?? null,message:metric ? [monitorSources[metric.source],monitorTasks[metric.path],metric.reason].join(' · ') :
      view.metrics.some(row => row.state === 'unknown') ? '部分任务尚未观测，体验未知。请核对关键路径。' : null}
}

export async function replayMonitor(req:PayloadRequest,operation:string,site:unknown,requestId:string,
  result:unknown):Promise<MonitorReceipt> {
  const siteId = id(site)
  const stored = record(result)
  if (operation !== 'sites/'+siteId+'/monitor' || stored.kind !== 'monitor' || stored.siteId !== siteId) fail('NOT_FOUND')
  const {view,history,actorId,authority} = await context(req,siteId)
  const event = history.events.find(item => item.id === stored.eventId)
  if (!event || event.actorId !== actorId || event.requestId !== requestId || event.authority !== authority ||
      event.decision.action !== stored.action || stored.version !== view.version) stale()
  const decision = event.decision
  if (decision.action === 'observe' ? !view.sources.includes(decision.observation.source) :
    !incidentRight(req.user,siteId,event.channel)) fail('DENIED')
  return {siteId,eventId:event.id,action:decision.action,version:view.version}
}

export async function monitorCommand(req:PayloadRequest,siteId:string,method:string,input:unknown):Promise<Reply> {
  if (method === 'GET') return {status:200,body:(await context(req,siteId,true)).view}
  if (method !== 'POST') fail('NOT_FOUND')
  const {actorId,access,sources} = permissions(req,siteId)
  const {requestId,version,command,incidentId} = parseMonitorCommand(input)
  if (command.action === 'observe' ? !sources.includes(command.observation.source) : !access.incident) fail('DENIED')
  const operation = 'sites/'+siteId+'/monitor'
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,record(input))})
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'ready') return {status:200,body:await replayMonitor(req,operation,siteId,requestId,claim.result)}
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  const {view,tickets,bilingual,transfer,authority} = await context(req,siteId)
  if (view.version !== version) stale()
  let ticket:Ticket|undefined
  let objectId:string
  if (command.action === 'observe') {
    const item = command.observation
    if (!view.sources.includes(item.source) || !view.paths.includes(item.path) ||
        (item.locale === 'en' && !bilingual)) fail('DENIED')
    objectId = groupId(siteId,transfer,item)
  } else {
    ticket = tickets.find(item => item.view.id === incidentId)
    if (!ticket) fail('NOT_FOUND')
    if (!ticket.view.actions.includes(command.action) || !incidentRight(req.user,siteId,ticket.channel) ||
        (command.action === 'mitigate' && !ticket.view.measures.includes(command.measure))) fail('DENIED')
    objectId = ticket.view.id
  }
  const details = {siteId,transfer,authority,decision:command,channel:ticket?.channel ?? null,deliveredAt:ticket?.deliveredAt ?? null,
    failed:ticket?.failed ?? [],points:ticket?.points ?? [],since:ticket?.view.since ?? null,evidence:ticket?.evidence ?? null}
  const eventId = await appendEvent(req,{siteId,actorId,requestId,action:'monitor-'+command.action,
    objectKind:'monitor',objectId,outcome:'success',fromRev:view.revision,toRev:view.revision,details:JSON.stringify(details)})
  const current = await context(req,siteId)
  if (current.authority !== authority || current.transfer !== transfer || current.view.revision !== view.revision ||
      current.history.events.at(-1)?.id !== eventId) stale()
  if (ticket) {
    const updated = current.tickets.find(item => item.view.id === objectId)
    if (!updated || (command.action === 'verify' && command.passed && !updated.view.actions.includes('resolve')) ||
        (command.action === 'resolve' && !updated.closed) ||
        (command.action === 'claim' && !updated.view.actions.includes('mitigate'))) stale()
  }
  const receipt:MonitorReceipt = {siteId,eventId,version:current.view.version,action:command.action}
  await completeRequest(req,{actorId,siteId,requestId,result:{kind:'monitor',...receipt}})
  return {status:200,body:receipt}
}
