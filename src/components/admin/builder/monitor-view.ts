import { hasAsciiControl } from '../../../lib/ascii-controls'
import { monitorActions, monitorCauses, monitorDevices, monitorFreshMs, monitorMeasures, monitorPaths, monitorPoints, monitorQueues, monitorSections,
  monitorSources, monitorStates, type AuditEntry, type Incident, type MonitorAction, type MonitorMetric,
  type MonitorPath, type MonitorReceipt, type MonitorSample, type MonitorView, type NotificationSummary,
} from '../../../lib/builder/monitor-contract'
import { api, isObject, isRevision, numericId } from './transport'

export const monitorPath = (siteId: string) => api + '/sites/' + siteId + '/monitor'
export const metricKey = (row: Pick<MonitorMetric, 'path' | 'source' | 'device' | 'locale' | 'point' | 'cause'>) =>
  [row.path, row.source, row.device, row.locale, row.point, row.cause].join('/')

function text(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && !hasAsciiControl(value)
}
const digest = (value: unknown) => text(value) && /^[a-f0-9]{64}$/.test(value)
const time = (value: unknown): value is string => text(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString() === value
const optionalTime = (value: unknown) => value === null || time(value)
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const known = <T extends object>(labels: T, value: unknown): value is Extract<keyof T, string> =>
  text(value) && Object.hasOwn(labels, value)

function choices<T extends object>(labels: T, items: unknown): items is Extract<keyof T, string>[] {
  return Array.isArray(items) && items.every(item => known(labels, item)) && new Set(items).size === items.length
}

export function validPerformance(lcp: unknown, inp: unknown, cls: unknown) {
  return [lcp, inp].every(value => value === null || (count(value) && value <= 600000)) &&
    (cls === null || (typeof cls === 'number' && Number.isFinite(cls) && cls >= 0 && cls <= 100))
}

function validMetric(row: unknown, paths: MonitorPath[], sources: MonitorSample['source'][], now: number): row is MonitorMetric {
  return isObject(row) && known(monitorPaths, row.path) && paths.includes(row.path) &&
    known(monitorSources, row.source) && sources.includes(row.source) &&
    known(monitorDevices, row.device) && known(monitorPoints, row.point) &&
    known(monitorCauses, row.cause) && (row.cause === 'single' || (row.source === 'synthetic' &&
      (row.cause === 'sharedEdge' ? row.point === 'edge' : row.point === 'alternate'))) &&
    (row.locale === 'zh' || row.locale === 'en') && isRevision(row.revision) &&
    known(monitorStates, row.state) && text(row.reason) && optionalTime(row.lastAt) && optionalTime(row.lastSuccess) &&
    count(row.total) && count(row.passed) && row.passed <= row.total &&
    (row.state === 'unknown' || (text(row.lastAt) && Date.parse(row.lastAt) <= now && now - Date.parse(row.lastAt) <= monitorFreshMs)) &&
    ((row.state !== 'normal' && row.state !== 'affected') || (row.passed > 0 && row.lastSuccess === row.lastAt)) &&
    (row.source === 'synthetic' || (row.lcp === null && row.inp === null && row.cls === null)) &&
    validPerformance(row.lcp, row.inp, row.cls) && (row.previous === null || text(row.previous))
}

function validNotification(row: unknown): row is NotificationSummary {
  return isObject(row) && known(monitorQueues, row.channel) && count(row.total) &&
    count(row.delivered) && count(row.failed) && count(row.pending) &&
    row.delivered + row.failed + row.pending === row.total &&
    optionalTime(row.lastAt) && optionalTime(row.lastSuccess) && digest(row.version)
}

function validAudit(entry: unknown): entry is AuditEntry {
  return isObject(entry) && text(entry.id) && numericId(entry.id.replace(/^(?:schedule|release)-/, '')) &&
    typeof entry.gap === 'boolean' && (time(entry.at) || (entry.gap && entry.at === '')) &&
    [entry.category, entry.action, entry.actor, entry.target, entry.outcome, entry.revision].every(text)
}

function validIncident(row: unknown, siteId: string): row is Incident {
  if (!isObject(row) || !digest(row.id) ||
      !choices(monitorActions, row.actions) || row.actions.includes('observe') ||
      !choices(monitorMeasures, row.measures) || !row.measures.length) return false
  const { affected, timeline } = row
  return [row.title, row.condition, row.source, row.level, row.state, row.next, row.criterion].every(text) &&
    typeof row.simulated === 'boolean' && (row.owner === null || text(row.owner)) && time(row.since) &&
    Array.isArray(affected) && affected.every(site => isObject(site) && numericId(site.siteId) &&
      text(site.name) && text(site.impact)) && affected.some(site => site.siteId === siteId) &&
    new Set(affected.map(site => site.siteId)).size === affected.length &&
    Array.isArray(timeline) && timeline.every(event => isObject(event) && text(event.id) &&
      time(event.at) && text(event.actor) && text(event.message))
}

export function validMonitor(view: unknown, siteId: string): view is MonitorView {
  if (!isObject(view) || !numericId(siteId) || view.siteId !== siteId || !digest(view.version) ||
      !isRevision(view.revision) || !time(view.asOf)) return false
  const now = Date.parse(view.asOf)
  const { access, paths, sources, metrics, notifications, incidents, audit, gaps, truncated } = view
  if (!isObject(access) || !monitorSections.every(key => typeof access[key] === 'boolean') ||
      !monitorSections.some(key => access[key]) || !choices(monitorPaths, paths) || !choices(monitorSources, sources)) return false
  return Array.isArray(metrics) && metrics.every(row => validMetric(row, paths, sources, now) && row.revision === view.revision) &&
    new Set(metrics.map(metricKey)).size === metrics.length &&
    (access.quality === true || (!metrics.length && !paths.length && !sources.length)) &&
    Array.isArray(notifications) && notifications.every(validNotification) &&
    new Set(notifications.map(row => row.channel)).size === notifications.length &&
    (access.quality === true || access.incident === true || !notifications.length) &&
    Array.isArray(incidents) && incidents.every(row => validIncident(row, siteId)) &&
    new Set(incidents.map(row => row.id)).size === incidents.length && (access.incident === true || !incidents.length) &&
    Array.isArray(audit) && audit.every(validAudit) && count(gaps) && gaps === audit.filter(row => row.gap).length &&
    new Set(audit.map(row => row.id)).size === audit.length && typeof truncated === 'boolean' &&
    (access.runAudit === true || (!audit.length && !gaps && !truncated))
}

export function validMonitorReceipt(value: unknown, siteId: string, action: MonitorAction): value is MonitorReceipt {
  return isObject(value) && numericId(siteId) && value.siteId === siteId && value.action === action &&
    numericId(value.eventId) && digest(value.version)
}
