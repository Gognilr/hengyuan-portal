import { domainEvents, domainModes, domainRoles, type DomainAction, type DomainRow,
  type DomainView } from '../../../lib/builder/domain-contract'
import { api, isObject, isRevision } from './transport'

export type Action = DomainAction['action']
export type DomainReceipt = { eventId: string; revision: number; version: number; host: string; action: Action }
export const domainPath = (siteId: string) => api + '/sites/' + siteId + '/domains'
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

const text = (value: unknown) => typeof value === 'string'
const nullable = (value: unknown) => value === null || text(value)
const known = (labels: object, key: unknown) => typeof key === 'string' && Object.hasOwn(labels, key)
function validRow(row: unknown): row is DomainRow {
  return isObject(row) && typeof row.host === 'string' && !!row.host &&
    known(domainRoles, row.role) && known(domainModes, row.mode) && known(routeLabels, row.route) &&
    (row.request === null || row.request === 'bind' || row.request === 'primary' || row.request === 'detach') &&
    known(controlLabels, row.control) && known(dnsLabels, row.dns) && known(coverageLabels, row.coverage) &&
    known(trialLabels, row.trial) && known(expiryLabels, row.expiry) && text(row.next) && text(row.contact) &&
    typeof row.active === 'boolean' && typeof row.reviewed === 'boolean' &&
    [row.expiresOn, row.source, row.checkedAt, row.observedAt, row.coolingUntil].every(nullable) &&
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
    new Set(value.rows.map(row => row.host)).size === value.rows.length &&
    Array.isArray(value.history) && value.history.every(entry => isObject(entry) &&
      [entry.at, entry.host, entry.message].every(text))
}
