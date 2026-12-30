import {
  allowedOptionalFields, type ContactEntry, type IntakeKind, type IntakePosition, type IntakeRoute, type IntakeSettings,
} from '../../../lib/intake/contract'
import type { Locale } from './contracts'
import { isObject, isRevision } from './transport'

export const modeLabels = { info: '仅说明', open: '开放受理', paused: '暂停受理' }
const optionalLabels: Record<string, string> = {
  companyName: '单位名称', companyAddress: '公司地址', email: '电子邮箱', quantityOrBudget: '数量或预算', productInterest: '意向产品',
  attachmentNote: '简历名称或作品集链接（仅文字）',
}
export function optionalLabel(kind: IntakeKind, key: string) {
  if (key === 'attachment') return kind === 'supplier' ? '资质附件' : '简历附件'
  return optionalLabels[key]
}
const text = (v: unknown): v is string => typeof v === 'string'
const language = (v: unknown) => v === 'zh' || v === 'en'
const unique = (items: string[]) => new Set(items).size === items.length

function isPosition(row: unknown): row is IntakePosition {
  return isObject(row) && language(row.locale) && text(row.placement) && !!row.placement && text(row.label) &&
    (row.placement === 'career' || row.placement === 'supplier' ? row.kind === row.placement :
      row.kind === 'form' || row.kind === 'inquiry') && (row.stale === undefined || typeof row.stale === 'boolean') &&
    Array.isArray(row.fields) && row.fields.every(text) && Array.isArray(row.recipients) &&
    row.recipients.every(person => isObject(person) && isRevision(person.id) && text(person.name)) &&
    new Set(row.recipients.map(person => person.id)).size === row.recipients.length
}
function isContact(row: unknown): row is ContactEntry {
  return isObject(row) && language(row.locale) && text(row.key) && !!row.key && typeof row.verified === 'boolean' &&
    (row.fax===undefined || text(row.fax)) && [row.department, row.purpose, row.phone, row.email, row.address, row.hours, row.external].every(text)
}
function isRoute(row: unknown): row is IntakeRoute {
  if (!isObject(row) || !text(row.placement) || !row.placement) return false
  const allowed = allowedOptionalFields(row.placement === 'career' || row.placement === 'supplier' ? row.placement : 'inquiry')
  return language(row.locale) &&
    text(row.mode) && Object.hasOwn(modeLabels, row.mode) && (row.recipientId === null || isRevision(row.recipientId)) &&
    typeof row.approved === 'boolean' && typeof row.query === 'boolean' &&
    [row.purpose, row.notice, row.noticeVersion, row.reason, row.paused, row.alternative].every(text) &&
    (row.retentionDays === 0 || isRevision(row.retentionDays)) && Array.isArray(row.optional) &&
    row.optional.every(item => allowed.includes(item)) && unique(row.optional)
}
export function intakeSettings(value: unknown, siteId: string, configure: boolean): value is IntakeSettings {
  return isObject(value) && value.siteId === siteId && value.configure === configure && isRevision(value.revision) &&
    text(value.basis) && !!value.basis && typeof value.bilingual === 'boolean' && typeof value.selfService === 'boolean' &&
    (value.expired === 0 || isRevision(value.expired)) &&
    Array.isArray(value.positions) && value.positions.every(isPosition) && unique(value.positions.map(p => p.locale + '/' + p.placement)) &&
    Array.isArray(value.contacts) && value.contacts.every(isContact) && unique(value.contacts.map(c => c.locale + '/' + c.key)) &&
    Array.isArray(value.routes) && value.routes.every(isRoute) && unique(value.routes.map(r => r.locale + '/' + r.placement))
}

export function newContact(key: string, locale: Locale): ContactEntry {
  return { key, locale, department: '', purpose: '', phone: '', address: '', hours: '', email: '', external: '', verified: false }
}
export function newRoute(placement: string, locale: Locale): IntakeRoute {
  return { placement, locale, mode: 'info', purpose: '', reason: '', notice: '', noticeVersion: '', paused: '',
    alternative: '', recipientId: null, retentionDays: 0, query: false, approved: false, optional: [] }
}
export function initialDraft(settings: IntakeSettings) {
  // 整表保存前，改版表单需要逐位置、逐语言重新核准。
  const changed = new Set(settings.positions.filter(p => p.stale).map(p => p.locale + '/' + p.placement))
  return { ...settings, routes: settings.routes.map(row =>
    changed.has(row.locale + '/' + row.placement) && row.mode === 'open' ? { ...row, approved: false } : row) }
}
export function intakeItems(settings: IntakeSettings, view: 'contacts' | 'routes') {
  return settings[view].map(row => Object.fromEntries(Object.entries(row).map(([key, value]) =>
    [key, typeof value === 'string' ? value.trim() : value])))
}

export function routeIssue(row: IntakeRoute, settings: IntakeSettings) {
  if (row.mode === 'paused' && !row.paused.trim()) return '请填写停收原因。'
  if (row.mode !== 'open') return
  const position = settings.positions.find(p => p.placement === row.placement && p.locale === row.locale)
  if (!position || row.locale === 'en' && !settings.bilingual) return '位置或语言已停用，请暂停受理或改为仅说明。'
  const allowed = allowedOptionalFields(position.kind)
  if (row.optional.some(key => !allowed.includes(key))) return '选填项与受理位置不符，请重新核对。'
  if (!position.recipients.some(person => person.id === row.recipientId)) return '请选择本站仍有权处理这类来件的收件人。'
  if (![row.purpose, row.reason, row.notice, row.noticeVersion].every(value => value.trim())) {
    return '请补齐用途、必填理由、隐私告知和版本。'
  }
  if (!Number.isInteger(row.retentionDays) || row.retentionDays < 1 || row.retentionDays > 3650) {
    return '请明确保留期限，限 1 至 3650 整天。'
  }
  if (row.query && !settings.selfService) return '自助服务已关闭，请取消回执查询。'
  if (!row.approved) return '请核准当前字段、告知和去向后再开放受理。'
}
export function contactIssue(row: ContactEntry) {
  if (!row.department.trim()) return '请填写部门名称。'
  if (row.fax?.trim() && (!/^\+?[0-9 ()-]+$/.test(row.fax.trim()) || row.fax.replace(/\D/g,'').length<3))
    return '请核对传真号码。'
  if (row.verified && (!row.purpose.trim() || ![row.phone, row.email, row.address, row.external].some(value => value.trim()))) {
    return '核准公开前，请填写分工说明和至少一种联系方式。'
  }
}
