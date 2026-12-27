import { domainEvents, domainModes, domainRoles, type DomainAction, type DomainRow,
  type DomainView } from '../../../lib/builder/domain-contract'
import { tlsActions, tlsEvents, tlsLayouts, tlsPoints, type TlsAction, type TlsDesk,
  type TlsReceipt, type TlsSummary } from '../../../lib/builder/tls-contract'
import { api, isObject, isRevision, numericId } from './transport'

export type Action = DomainAction['action']
export type DomainReceipt =
  | { eventId: string; revision: number; version: number; host: string; action: Action; tls?: false }
  | (TlsReceipt & { host: string; action: TlsAction; tls: true })
export const domainPath = (siteId: string) => api + '/sites/' + siteId + '/domains'
export const stamp = (time: string | null) => time && Number.isFinite(Date.parse(time))
  ? new Date(time).toLocaleString('zh-CN', { hour12:false }) : '未知'
export const domainLabels: Record<Action, string> = {
  apply: '申请绑定', cancel: '撤回申请', requestDetach: '申请解绑', requestPrimary: '申请设为主域名',
  approve: '核准占用', reject: '驳回申请', observe: '记录模拟结果', expiry: '登记注册到期日',
  filing: '复核备案', activateAlias: '启用别名', switch: '切换主域名', rollback: '回退主域名', detach: '解除绑定',
}
export const routeLabels = {
  pending: '申请中', reserved: '已占用', primary: '主域名', alias: '已绑定别名', inactive: '未启用', cooling: '解绑冷却',
}
export const expiryLabels = { unknown: '未知', current: '未到期', soon: '即将到期', expired: '已过期' }
export const controlLabels = { unknown: '待验证', verified: '已验证', lost: '已失效' }
export const dnsLabels = { unknown: '未知', partial: '尚未收敛', resolved: '已收敛', cleared: '已清理' }
export const coverageLabels = { unknown: '未知', covered: '已覆盖', uncovered: '不匹配' }
export const trialLabels = { unknown: '待试切', passed: '到站相符', failed: '到站不符' }
const siteActions: Action[] = ['cancel', 'requestDetach', 'requestPrimary']

export function allowed(row: DomainRow, view: DomainView, platform: boolean) {
  return row.actions.filter(action => {
    if (!platform) return siteActions.includes(action)
    if (!view.operate || action === 'apply' || siteActions.includes(action)) return false
    if (action === 'switch' || action === 'rollback' || action === 'activateAlias' || action === 'filing' ||
        (action === 'detach' && row.route === 'primary')) return view.publish
    if (action === 'observe') return view.simulation && row.events.length > 0
    return true
  })
}

const text = (value: unknown): value is string => typeof value === 'string'
const nullable = (value: unknown) => value === null || text(value)
const known = (labels: object, key: unknown) => typeof key === 'string' && Object.hasOwn(labels, key)
const dateOrNull = (value: unknown) => value === null || (text(value) && Number.isFinite(Date.parse(value)))

function validSummary(value: unknown): value is TlsSummary {
  return isObject(value) && text(value.status) && text(value.next) &&
    dateOrNull(value.expiresAt) && dateOrNull(value.checkedAt)
}

function validDesk(value: unknown): value is TlsDesk {
  if (!isObject(value)) return false
  const { actions, events, points, alert, history } = value
  return text(value.bindingId) && !!value.bindingId && text(value.owner) &&
    (value.layout === null || known(tlsLayouts, value.layout)) && text(value.validation) && text(value.issuer) &&
    [value.plannedAt, value.attemptedAt, value.retryAt].every(dateOrNull) &&
    nullable(value.candidate) && nullable(value.previous) &&
    Array.isArray(actions) && actions.every(key => known(tlsActions, key)) && new Set(actions).size === actions.length &&
    isObject(events) && Object.entries(events).every(([action, options]) => known(tlsActions, action) &&
      Array.isArray(options) && options.every(key => known(tlsEvents, key))) &&
    Array.isArray(points) && points.every(entry => isObject(entry) && known(tlsPoints, entry.point) &&
      nullable(entry.id) && text(entry.status) && dateOrNull(entry.expiresAt) && dateOrNull(entry.checkedAt)) &&
    new Set(points.map(entry => entry.point)).size === points.length &&
    (alert === null || (isObject(alert) && text(alert.level) && text(alert.message) &&
      typeof alert.claimed === 'boolean' && text(alert.since) && isRevision(alert.related) &&
      Array.isArray(alert.sites) && alert.sites.every(site => isObject(site) && numericId(site.siteId) &&
        text(site.name) && text(site.host) && !!site.host))) &&
    Array.isArray(history) && history.every(entry => isObject(entry) && text(entry.at) && text(entry.message))
}

function validRow(row: unknown): row is DomainRow {
  return isObject(row) && typeof row.host === 'string' && !!row.host &&
    known(domainRoles, row.role) && known(domainModes, row.mode) && known(routeLabels, row.route) &&
    (row.request === null || row.request === 'bind' || row.request === 'primary' || row.request === 'detach') &&
    known(controlLabels, row.control) && known(dnsLabels, row.dns) && known(coverageLabels, row.coverage) &&
    known(trialLabels, row.trial) && known(expiryLabels, row.expiry) && text(row.next) && text(row.contact) &&
    typeof row.active === 'boolean' && typeof row.reviewed === 'boolean' &&
    [row.expiresOn, row.source, row.checkedAt, row.observedAt, row.coolingUntil].every(nullable) &&
    (row.tls === undefined || validSummary(row.tls)) && (row.desk === undefined || validDesk(row.desk)) &&
    Array.isArray(row.records) && row.records.every(record => isObject(record) &&
      (record.type === 'TXT' || record.type === 'A' || record.type === 'CNAME') &&
      [record.name, record.value, record.result].every(text)) &&
    Array.isArray(row.actions) && row.actions.every(key => known(domainLabels, key)) &&
    Array.isArray(row.events) && row.events.every(key => known(domainEvents, key))
}

export function validDomainView(value: unknown, siteId: string): value is DomainView {
  return isObject(value) && value.siteId === siteId && isRevision(value.revision) && isRevision(value.version) &&
    [value.operate, value.publish, value.simulation].every(flag => typeof flag === 'boolean') &&
    nullable(value.primary) && nullable(value.previous) && text(value.summary) &&
    Array.isArray(value.rows) && value.rows.every(validRow) &&
    value.rows.every(row => !row.desk || (value.operate && value.simulation)) &&
    new Set(value.rows.map(row => row.host)).size === value.rows.length &&
    Array.isArray(value.history) && value.history.every(entry => isObject(entry) &&
      [entry.at, entry.host, entry.message].every(text))
}
