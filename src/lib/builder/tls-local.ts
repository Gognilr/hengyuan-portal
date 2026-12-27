import { randomUUID } from 'node:crypto'
import { localDomainMode } from '../site/domain-mode'
import { fail } from './command-utils'
import { domainModes, type DomainMode } from './domain-contract'
import { simulatedHost } from './domain-store'
import type { TlsEvent, TlsPoint } from './tls-contract'

export type TlsTarget = {siteId:string; transfer:number; bindingId:string; host:string; mode:DomainMode}
export type LocalCertificate = {
  id:string; from:number; until:number; renewAt:number
  target:TlsTarget; san:string|null; trusted:boolean
  state:'valid'|'revoked'|'leaked'
}
export type LocalEndpoint = {
  loaded:LocalCertificate|null
  failure?:'edgeOld'|'edgeFailed'
}
type Observation = {certificate:LocalCertificate|null; problem:string|null; reachable:boolean}

const day = 86_400_000
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const time = (value:number) => Number.isSafeInteger(value) && Math.abs(value) <= 8_640_000_000_000_000

function permitted(target:TlsTarget,now:number) {
  return localDomainMode() && time(now) && !!target && typeof target.host === 'string' && simulatedHost(target.host) &&
    typeof target.siteId === 'string' && /^[1-9]\d{0,15}$/.test(target.siteId) && Number.isSafeInteger(+target.siteId) &&
    Number.isSafeInteger(target.transfer) && target.transfer >= 0 &&
    typeof target.bindingId === 'string' && uuid.test(target.bindingId) &&
    typeof target.mode === 'string' && Object.hasOwn(domainModes,target.mode)
}

function fixture(target:TlsTarget,now:number,event:TlsEvent):LocalCertificate {
  if (!permitted(target,now) || event === 'challenge' || event === 'limited') fail('DENIED')
  const {siteId,transfer,bindingId,host,mode} = target
  const until = now + (event === 'expired' ? 0 : event === 'soon' ? 7 * day : 90 * day) +
    (event === 'clock' ? 3_600_000 : 0)
  return {
    id:randomUUID(),from:until - 90 * day,until,renewAt:until - 30 * day,
    target:{siteId,transfer,bindingId:event === 'wrongTarget' ? randomUUID() : bindingId,host,mode},
    san:event === 'san' ? null : host,trusted:event !== 'chain',
    state:event === 'revoked' || event === 'leaked' ? event : 'valid',
  }
}

export function localIssue(target:TlsTarget,now:number,event:TlsEvent) {
  if (target.mode !== 'gateway') fail('DENIED')
  return fixture(target,now,event)
}

// A manual or external sample is supplied by the simulated owner. There is
// no order, credentials interface or installer involved in reading it.
export function localSample(target:TlsTarget,now:number,event:TlsEvent) {
  if (target.mode !== 'manual' && target.mode !== 'external') fail('DENIED')
  return fixture(target,now,event)
}

// The same check applies to new candidates, live reads and recovery.
// A changed proof or enterprise epoch invalidates the previous sample.
export function localProblem(target:TlsTarget,cert:LocalCertificate,now:number):string|null {
  if (!permitted(target,now)) return '本机模拟未启用或目标无效。'
  if (!cert || typeof cert.id !== 'string' || !uuid.test(cert.id) ||
      !time(cert.from) || !time(cert.until) || !time(cert.renewAt)) return '证书样本无效。'
  const scope = cert.target
  if (!scope || scope.siteId !== target.siteId || scope.transfer !== target.transfer ||
      scope.bindingId !== target.bindingId || scope.host !== target.host || scope.mode !== target.mode) {
    return '证书与当前部署目标不匹配。'
  }
  if (cert.state === 'revoked') return '证书已撤销。'
  if (cert.state === 'leaked') return '证书已标记泄露。'
  if (cert.state !== 'valid' || cert.trusted !== true) return '证书链不可信。'
  if (cert.san !== target.host) return '证书未覆盖此主机名。'
  if (cert.until <= now) return '证书已过期。'
  if (cert.from > now) return '证书尚未生效，请核对时钟。'
  if (cert.from >= cert.renewAt || cert.renewAt >= cert.until) return '证书有效期与续期窗口不符。'
  return null
}

export function invalidateLocal(cert:LocalCertificate,event:'expired'|'revoked'|'leaked',now:number):LocalCertificate {
  if (!permitted(cert.target,now)) fail('DENIED')
  if (event === 'expired') return {...cert,until:Math.min(cert.until,now)}
  return {...cert,state:event}
}

export function localSwitch(target:TlsTarget,point:TlsPoint,before:LocalEndpoint|undefined,
  cert:LocalCertificate,now:number,event:TlsEvent):LocalEndpoint {
  if (localProblem(target,cert,now) || target.mode === 'external' ||
      (point !== 'origin' && point !== 'edge')) fail('DENIED')
  if (point === 'edge' && (event === 'edgeOld' || event === 'edgeFailed')) {
    return {loaded:before?.loaded ?? null,failure:event}
  }
  return {loaded:cert}
}

// Read the point's own state, never the requested candidate. An old
// version can still be observable even when loading its replacement failed.
export function localObserve(target:TlsTarget,point:TlsPoint,endpoint:LocalEndpoint|undefined,
  now:number,event:TlsEvent):Observation {
  if (!permitted(target,now) || (point !== 'origin' && point !== 'edge')) {
    return {reachable:false,certificate:null,problem:'本机模拟未启用或目标无效。'}
  }
  if (event === 'offline') return {reachable:false,certificate:null,problem:'入口失联，当前证书未知。'}
  const certificate = endpoint?.loaded ?? null
  if (event === 'wrongSite') return {reachable:true,certificate,problem:'入口到站身份不符。'}
  const failure = point === 'edge' ? endpoint?.failure : undefined
  const problem = certificate && localProblem(target,certificate,now) ||
    (failure === 'edgeFailed' ? '边缘入口加载失败。' :
      failure === 'edgeOld' ? '边缘入口尚未切换。' :
      !certificate ? '入口未提供证书。' : null)
  return {reachable:true,certificate,problem}
}
