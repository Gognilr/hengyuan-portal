import type { Binding } from './domain-store'
import { tlsLayouts, type TlsLayout, type TlsPoint } from './tls-contract'
import { localProblem, type LocalCertificate, type LocalEndpoint, type TlsTarget } from './tls-local'

type Observation = {
  at:number; id:string|null; until:number|null; problem:string|null; reachable:boolean
}
export type TlsAuthority = {actorId:string; grant:string}
export type TlsAlert = {
  since:number; level:'待处理'|'升级备援'|'故障'; message:string; claimedBy:string|null
  group:string|null
}
export type TlsState = {
  target:TlsTarget; layout:TlsLayout; authority:TlsAuthority; suspended:boolean
  wakeAt:number|null; plannedAt:number|null; inspectAt:number; attemptedAt:number|null
  retryAt:number|null; failures:number; issueAfter:number
  pending:'prepare'|'deploy'|'restore'|null
  active:LocalCertificate|null; candidate:LocalCertificate|null; previous:LocalCertificate|null
  endpoints:Partial<Record<TlsPoint,LocalEndpoint>>
  observed:Partial<Record<TlsPoint,Observation>>
  signal:'offline'|'wrongSite'|null
  alert:TlsAlert|null
  history:{at:string;message:string}[]
}

export const hour = 3_600_000
export const stamp = (ms:number|null|undefined) => ms == null ? null : new Date(ms).toISOString()
export const shortId = (cert:LocalCertificate) => cert.id.slice(0,8)
export const entrances = (layout:TlsLayout):TlsPoint[] => layout === 'distributed' ? ['origin','edge'] : ['origin']
export const matchesBinding = (state:TlsState,row:Binding,siteId:string,transfer:number) =>
  !!state.target && state.target.siteId === siteId && state.target.transfer === transfer &&
  state.target.host === row.host && state.target.mode === row.mode && state.target.bindingId === row.bindingId &&
  Object.hasOwn(tlsLayouts,state.layout)

export function note(state:TlsState,now:number,message:string) {
  state.history.unshift({at:new Date(now).toISOString(),message})
  state.history.length = Math.min(60,state.history.length)
}

export function raise(state:TlsState,now:number,message:string,urgent=false,group:string|null=null) {
  const old = state.alert
  const short = state.active && state.active.until - now <= 7 * 24 * hour
  const level = urgent || old?.level === '故障' ? '故障' :
    state.failures >= 2 || short || old?.level === '升级备援' ? '升级备援' : '待处理'
  const same = old && old.level === level && old.message === message
  state.alert = {since:old?.since ?? now,message,group,level,claimedBy:same ? old.claimedBy : null}
  if (!same) note(state,now,'运维待办 · '+level+' · '+message)
}

export function recovery(state:TlsState,now:number) {
  if (state.target.mode === 'external' || state.pending === 'restore') return null
  // A partially deployed replacement never becomes the rollback baseline.
  const mixed = entrances(state.layout).some(point => state.endpoints[point]?.loaded?.id !== state.active?.id)
  const cert = (state.pending === 'deploy' || mixed) && state.active && !localProblem(state.target,state.active,now)
    ? state.active : state.previous
  return cert && !localProblem(state.target,cert,now) ? cert : null
}

export function fresh(at:number,now:number) {
  return Number.isSafeInteger(at) && at <= now && now - at < 6 * hour
}

// No cached "covered" flag, issuer acknowledgement or successful origin
// alone authorizes a visitor. Expiry and signal age apply if the timer stops.
export function tlsUsable(row:Binding,now:number) {
  const state = row.tls
  if (!state?.target || !matchesBinding(state,row,state.target.siteId,state.target.transfer) ||
      !state.active || localProblem(state.target,state.active,now)) return false
  const active = state.active
  return entrances(state.layout).every(point => {
    const sample = state.observed?.[point]
    const endpoint = state.endpoints?.[point]
    return sample?.reachable === true && sample.problem === null && fresh(sample.at,now) &&
      sample.id === active.id && sample.until === active.until && !endpoint?.failure &&
      endpoint?.loaded?.id === active.id && endpoint.loaded.until === active.until &&
      !localProblem(state.target,endpoint.loaded,now)
  })
}
