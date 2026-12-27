import type { Filing } from './filing-contract'
import type { TlsDesk, TlsSummary } from './tls-contract'

export const domainModes = { gateway:'平台网关托管', external:'外部管理', manual:'人工更新' } as const
export const domainRoles = { primary:'主域名', alias:'别名' } as const
export const domainEvents = {
  verified:'控制权验证通过', lost:'控制权失效', partial:'部分入口尚未收敛',
  resolved:'解析全部收敛',
  trial:'试切到本站', mismatch:'试切到站不符', cleared:'遗留解析已清理',
} as const
export type DomainEvent = keyof typeof domainEvents
export type DomainRole = keyof typeof domainRoles
export type DomainMode = keyof typeof domainModes
export type DomainAction =
  | {action:'apply'; role:DomainRole; mode:DomainMode; contact:string}
  | {action:'cancel'|'approve'|'requestDetach'|'requestPrimary'|'reject'|'rollback'|'activateAlias'}
  | {action:'observe'; event:DomainEvent}
  | {action:'expiry'; expiresOn:string; source:string}
  | {action:'filing'; basis:string; data?:Omit<Filing,'state'|'reviewedAt'>}
  | {action:'switch'; redirectOld:boolean}
  | {action:'detach'; reason:string}
export type DomainCommand = DomainAction & {
  requestId:string; baseRevision:number; version:number; host:string
}
export type DomainRow = {
  tls?:TlsSummary; desk?:TlsDesk
  host:string; role:DomainRole; mode:DomainMode; contact:string
  route:'pending'|'reserved'|'primary'|'alias'|'inactive'|'cooling'
  request:'bind'|'primary'|'detach'|null
  control:'unknown'|'verified'|'lost'
  dns:'unknown'|'partial'|'resolved'|'cleared'
  coverage:'unknown'|'covered'|'uncovered'
  trial:'unknown'|'passed'|'failed'
  reviewed:boolean; active:boolean; next:string
  records:{type:'TXT'|'A'|'CNAME'; name:string; value:string; result:string}[]
  expiresOn:string|null; source:string|null; checkedAt:string|null; observedAt:string|null
  coolingUntil:string|null; expiry:'unknown'|'current'|'soon'|'expired'
  actions:DomainAction['action'][]; events:DomainEvent[]
}
export type DomainView = {
  siteId:string; revision:number; version:number; operate:boolean; publish:boolean; simulation:boolean
  primary:string|null; previous:string|null; summary:string; rows:DomainRow[]
  history:{at:string;host:string;message:string}[]
}
