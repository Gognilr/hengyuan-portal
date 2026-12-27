import { hasAsciiControl } from '../../../lib/ascii-controls'
import { continuityActions, type ContinuityAction, type ContinuityReceipt, type ContinuityView,
  type RecoveryPoint, type RecoveryReadback } from '../../../lib/builder/continuity-contract'
import { api, isObject, numericId } from './transport'

export const continuitySections = ['recovery', 'environment'] as const
export type ContinuitySection = typeof continuitySections[number]
export const continuityTitles = { recovery:'备份与恢复演练', environment:'环境与发布保护' }
export const continuityPhases = {
  idle:'暂无安排', requested:'已申请，待审批', approved:'已批准隔离提取',
  scheduled:'已安排停写核对', cancelled:'已取消', expired:'安排已失效',
} satisfies Record<ContinuityView['phase'], string>
export const continuityPath = (siteId: string) => api + '/sites/' + siteId + '/continuity'

function text(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && !hasAsciiControl(value)
}
const time = (value: unknown) => text(value) && Number.isFinite(Date.parse(value))
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const optionalCount = (value: unknown) => value === null || count(value)

function validPoint(point: unknown): point is RecoveryPoint {
  return isObject(point) && text(point.digest) && time(point.capturedAt) && text(point.owner) &&
    [point.files,point.bytes,point.privateFiles,point.retentionDays].every(count) &&
    (point.offsite === 'unknown' || point.offsite === 'recorded') &&
    optionalCount(point.lossTargetMs) && optionalCount(point.durationTargetMs)
}

function validReadback(result: unknown): result is RecoveryReadback {
  return isObject(result) && time(result.finishedAt) && count(result.elapsedMs) &&
    text(result.stage) && text(result.copyId) && (result.status === 'failed'
      ? result.lossMs === null && result.files === null && result.objects === null && result.othersUnchanged === false
      : result.status === 'extracted' && result.othersUnchanged === true && [result.lossMs,result.files,result.objects].every(count))
}

export function validContinuity(view: unknown, siteId: string): view is ContinuityView {
  return isObject(view) && view.siteId === siteId && numericId(siteId) && text(view.version) &&
    [view.recovery,view.environment,view.isolated,view.compatible].every(value => typeof value === 'boolean') &&
    text(view.profile) && [view.release,view.config,view.migration,view.issue].every(v => v === null || text(v)) &&
    (view.point === null || (view.recovery === true && validPoint(view.point))) &&
    (view.result === null || (view.point !== null && validReadback(view.result))) &&
    text(view.phase) && Object.hasOwn(continuityPhases, view.phase) && text(view.next) &&
    (view.expiresAt === null || time(view.expiresAt)) && (view.eventId === null || numericId(view.eventId)) &&
    Array.isArray(view.actions) && view.actions.every((action: unknown) => text(action) && Object.hasOwn(continuityActions,action)) &&
    new Set(view.actions).size === view.actions.length
}

export function validContinuityReceipt(value: unknown, siteId: string, action: ContinuityAction): value is ContinuityReceipt {
  return isObject(value) && value.siteId === siteId && value.action === action && numericId(value.eventId) && text(value.version)
}
