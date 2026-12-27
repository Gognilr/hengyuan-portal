import { fail } from './command-utils'
import { expiryState } from './domain-public'
import type { Binding } from './domain-store'
import { tlsActions, tlsLayouts, tlsPoints, type TlsAction, type TlsDesk, type TlsEvent, type TlsLayout } from './tls-contract'
import { invalidateLocal, localIssue, localObserve, localProblem, localSample, localSwitch,
  type LocalCertificate, type TlsTarget } from './tls-local'
import { entrances, hour, note, raise, recovery, shortId, stamp, tlsUsable, type TlsAuthority, type TlsState } from './tls-state'

const minute = 60_000
const monitor:TlsEvent[] = ['ok','offline','wrongSite']
const samples:TlsEvent[] = ['san','chain','wrongTarget','clock','expired','revoked','leaked','soon']

function prerequisite(row:Binding,now:number) {
  const registration = expiryState(row,now)
  if (registration === 'unknown' || registration === 'expired') return '请域名管理员核准登记到期日。'
  if (row.dns !== 'resolved') return '解析尚未收敛，请运维核对解析。'
  return null
}

function nextWake(state:TlsState) {
  if (state.suspended) return null
  // A failed update has its own retry deadline. An intervening monitor
  // must not keep pushing that deadline back when an endpoint is down.
  if (state.pending && state.retryAt !== null && state.target.mode === 'gateway') return state.retryAt
  const due = state.target.mode === 'gateway' ? state.retryAt ?? state.plannedAt : state.retryAt
  return Math.min(state.inspectAt,due ?? Infinity)
}

export function dueAction(state:TlsState,now:number):TlsAction|null {
  if (state.suspended || state.wakeAt === null || state.wakeAt > now) return null
  if (state.retryAt !== null && state.retryAt <= now) {
    return state.target.mode === 'gateway' && state.pending ? 'retry' : 'inspect'
  }
  if (state.target.mode === 'gateway' && state.retryAt === null &&
      state.plannedAt !== null && state.plannedAt <= now) return 'run'
  return state.inspectAt <= now ? 'inspect' : null
}

// Recomputed under the same lock on POST. The immutable mode comes from
// the approved binding. Only the manager of that mode can install a version.
export function tlsOptions(row:Binding,now:number):Pick<TlsDesk,'actions'|'events'> {
  const state = row.tls
  const actions:TlsAction[] = []
  const events:TlsDesk['events'] = {}
  if (!state) return {actions:['enroll'],events}
  if (state.alert && !state.alert.claimedBy) actions.push('claim')
  if (state.suspended) return {actions:[...actions,'authorize'],events}
  const add = (action:TlsAction,choices:TlsEvent[]) => {
    actions.push(action)
    events[action] = choices
  }
  const read:TlsEvent[] = state.active || state.candidate ? [...monitor,'expired','revoked','leaked'] : monitor
  const deploy:TlsEvent[] = state.layout === 'distributed' ? [...monitor,'edgeOld','edgeFailed'] : monitor
  const issue:TlsEvent[] = [...deploy,...samples,'challenge','limited']
  if (state.active || state.candidate || Object.keys(state.endpoints).length) add('inspect',read)
  if (row.mode === 'external') {
    add('sample',[...deploy,...samples])
    return {actions,events}
  }
  if (recovery(state,now)) add('restore',deploy)
  if (row.mode === 'manual' && !state.candidate) {
    add('manual',[...deploy,...samples])
    return {actions,events}
  }
  if (state.retryAt !== null && state.retryAt > now) return {actions,events}
  if (state.candidate) add('retry',deploy)
  else if (state.issueAfter <= now) {
    if (state.pending === 'prepare') add('retry',issue)
    else if (state.plannedAt !== null && now >= state.plannedAt) add('run',issue)
    else if (state.active) add('renew',issue)
  }
  return {actions,events}
}

export function enroll(target:TlsTarget,layout:TlsLayout,authority:TlsAuthority,now:number):TlsState {
  const managed = target.mode === 'gateway'
  const state:TlsState = {
    target,layout,authority,suspended:false,plannedAt:managed ? now : null,attemptedAt:null,
    wakeAt:managed ? now + minute : now + hour,inspectAt:now + hour,issueAfter:0,retryAt:null,failures:0,
    pending:null,active:null,candidate:null,previous:null,endpoints:{},observed:{},signal:null,alert:null,history:[],
  }
  note(state,now,tlsLayouts[layout]+' · '+(managed ? '已安排首次自动申请' :
    target.mode === 'manual' ? '等待人工更新，平台仅巡检' : '外部管理，等待首次取样'))
  return state
}

function failed(state:TlsState,now:number,message:string,urgent=false,group:string|null=null) {
  state.failures++
  state.inspectAt = now + hour
  const delay = Math.min(6 * hour,minute * 2 ** Math.min(state.failures - 1,9))
  // A probe, recovery or a new request ID cannot shorten an issuer cooldown.
  if (state.pending === 'prepare') state.issueAfter = Math.max(state.issueAfter,now + delay)
  state.retryAt = Math.max(now + delay,state.retryAt ?? 0,state.pending === 'prepare' ? state.issueAfter : 0)
  if (state.target.mode === 'manual' && state.candidate) {
    // Only the operator may retry an installation. A later automatic
    // observation cannot continually restart the operator's cooldown.
    state.retryAt = null
  }
  raise(state,now,message,urgent,group)
  return message
}

function invalidatePresented(state:TlsState,event:'expired'|'revoked'|'leaked',now:number) {
  const cert = state.endpoints.origin?.loaded
  if (!cert) return
  const invalid = invalidateLocal(cert,event,now)
  for (const name of ['active','previous','candidate'] as const) {
    if (state[name]?.id === cert.id) state[name] = invalid
  }
  for (const endpoint of Object.values(state.endpoints)) {
    if (endpoint.loaded?.id === cert.id) endpoint.loaded = invalid
  }
}

// A probe is a separate read of every serving point, including points omitted
// from a retry. No candidate is promoted by an issuer or installer response.
function observeAll(state:TlsState,event:TlsEvent,now:number) {
  const target = state.target
  const expected = state.candidate ?? state.active
  const points = entrances(state.layout)
  let fault:string|null = null
  let urgent = false
  let group:string|null = null
  for (const point of points) {
    const signal = point === points[points.length - 1] ? state.signal ?? event : 'ok'
    const {certificate:cert,problem,reachable} = localObserve(target,point,state.endpoints[point],now,signal)
    const error = problem ?? (!expected || !cert || cert.id !== expected.id ||
      cert.from !== expected.from || cert.until !== expected.until ? '入口版本与目标不一致。' : null)
    state.observed[point] = {at:now,reachable,id:cert?.id ?? null,until:cert?.until ?? null,problem:error}
    note(state,now,tlsPoints[point]+'回读 · '+(cert ? shortId(cert)+' · 有效至 '+stamp(cert.until) : '未取得证书')+
      ' · '+(error ?? '版本与本站相符'))
    if (!error) continue
    const critical = signal === 'wrongSite' || !!cert && !!localProblem(target,cert,now)
    if (!fault || critical) {
      fault = tlsPoints[point]+' · '+error
      const shared = !reachable ? 'offline' : state.endpoints[point]?.failure
      group = shared ? [target.mode,point,shared].join('/') : null
    }
    urgent ||= critical
  }
  state.inspectAt = now + hour
  if (fault || !expected) {
    if (target.mode !== 'external' && expected && localProblem(target,expected,now)) {
      state.candidate = null
      state.pending = 'prepare'
    }
    return failed(state,now,fault ?? '当前入口没有可核对的版本。',urgent,group)
  }
  if (state.pending === 'prepare') {
    // The old version still serves, but an unsuccessful order remains open.
    if (target.mode !== 'gateway') state.retryAt = null
    return '原版仍可用，新版尚未完成。'
  }
  const restoring = state.pending === 'restore'
  if (state.candidate) {
    if (restoring) state.previous = null
    else if (state.active && !localProblem(target,state.active,now)) state.previous = state.active
    state.active = state.candidate
    state.candidate = null
    state.pending = null
  }
  state.failures = 0
  state.retryAt = null
  const managed = target.mode === 'gateway'
  state.plannedAt = managed ? Math.max(expected.renewAt,state.issueAfter) : null
  const result = (restoring ? '已恢复有效旧版' : '全部入口复查相符')+' · '+shortId(expected)
  if (expected.renewAt <= now) {
    raise(state,now,managed ? '已进入自动续期窗口。' :
      target.mode === 'manual' ? '请安排人工更新。' : '请联系外部管理方续期。')
  } else if (state.alert) {
    note(state,now,'全部入口已复查，关闭运维待办。')
    state.alert = null
  }
  return result
}

function install(state:TlsState,cert:LocalCertificate,now:number,event:TlsEvent) {
  const problem = localProblem(state.target,cert,now)
  if (problem) {
    state.pending = 'prepare'
    state.candidate = null
    return failed(state,now,problem,cert.until <= now || cert.state !== 'valid')
  }
  for (const point of entrances(state.layout)) {
    const before = state.endpoints[point]
    if (before?.loaded?.id === cert.id && !before.failure && !localProblem(state.target,before.loaded,now)) continue
    state.endpoints[point] = localSwitch(state.target,point,before,cert,now,event)
    note(state,now,tlsPoints[point]+'请求加载 '+shortId(cert)+'，等待回读。')
  }
  return observeAll(state,event,now)
}

function update(row:Binding,state:TlsState,action:TlsAction,event:TlsEvent,now:number) {
  const blocked = prerequisite(row,now)
  if (blocked) {
    row.coverage = 'unknown'
    if (!state.candidate && action !== 'inspect' && action !== 'restore' && row.mode !== 'external') state.pending = 'prepare'
    return failed(state,now,blocked,expiryState(row,now) === 'expired')
  }
  if (action === 'inspect') {
    if (event === 'expired' || event === 'revoked' || event === 'leaked') invalidatePresented(state,event,now)
    return observeAll(state,event,now)
  }
  if (action === 'sample' && row.mode === 'external') {
    // A provider reports its own samples. There is no platform installation,
    // order or rollback path for these points, even after a failed check.
    const cert = localSample(state.target,now,event)
    state.candidate = cert
    state.pending = 'deploy'
    for (const point of entrances(state.layout)) {
      state.endpoints[point] = point === 'edge' && (event === 'edgeFailed' || event === 'edgeOld')
        ? {loaded:state.endpoints[point]?.loaded ?? null,failure:event} : {loaded:cert}
    }
    note(state,now,'外管取样 · '+shortId(cert))
    return observeAll(state,event,now)
  }
  if (row.mode === 'external') fail('DENIED')
  if (action === 'restore') {
    const previous = recovery(state,now)
    if (!previous) fail('STALE')
    state.candidate = previous
    state.pending = 'restore'
  }
  if (state.candidate && (action === 'retry' || action === 'restore')) {
    note(state,now,(action === 'restore' ? '恢复旧版 ' : '复用已校验版本 ')+shortId(state.candidate))
    return install(state,state.candidate,now,event)
  }
  if (state.candidate || (row.mode === 'manual' ? action !== 'manual' :
      !['run','retry','renew'].includes(action) || state.issueAfter > now)) fail('DENIED')
  state.pending = 'prepare'
  if (row.mode === 'gateway') {
    if (event === 'challenge') return failed(state,now,'域名验证失败，请接入运维核对验证入口。')
    note(state,now,'绑定归属与本机 HTTP 验证通过。')
    if (event === 'limited') {
      state.issueAfter = now + hour
      return failed(state,now,'签发端限流，等待允许重试的时间。')
    }
    state.issueAfter = now + minute
  }
  const cert = row.mode === 'manual' ? localSample(state.target,now,event) : localIssue(state.target,now,event)
  note(state,now,(row.mode === 'manual' ? '人工提供样本 ' : '本机签发 ')+shortId(cert)+'，待校验及入口复查。')
  state.candidate = cert
  state.pending = 'deploy'
  return install(state,cert,now,event)
}

export function advance(row:Binding,action:TlsAction,event:TlsEvent,authority:TlsAuthority,now:number,automatic:boolean) {
  const state = row.tls
  if (!state) fail('STALE')
  let result:string
  if (action === 'claim') {
    if (!state.alert || state.alert.claimedBy) fail('STALE')
    state.alert.claimedBy = authority.actorId
    result = '已认领本站待办，仍须复查入口。'
  } else if (action === 'authorize') {
    if (!state.suspended) fail('STALE')
    state.suspended = false
    state.authority = authority
    state.inspectAt = now
    result = '计划已重新授权，等待执行。'
  } else {
    if (state.suspended) fail('DENIED')
    // A timer wake is not a new signal from an unreachable or wrong site.
    // The simulator needs an explicit normal observation to clear that fault.
    if (!automatic && !prerequisite(row,now)) {
      if (event === 'offline' || event === 'wrongSite') state.signal = event
      else if (event === 'ok' && (action === 'inspect' || action === 'sample')) state.signal = null
    }
    state.attemptedAt = now
    result = update(row,state,action,event,now)
    if (prerequisite(row,now) || !Object.keys(state.observed).length ||
        Object.values(state.observed).some(o => !o.reachable)) row.coverage = 'unknown'
    else row.coverage = tlsUsable(row,now) ? 'covered' : 'uncovered'
  }
  state.wakeAt = nextWake(state)
  note(state,now,tlsActions[action]+' · '+result)
  return result
}
