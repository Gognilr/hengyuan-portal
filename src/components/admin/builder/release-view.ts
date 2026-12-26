import type { ReleaseChange, ReleaseCheck, ReleaseDesk, ReleaseField, ReleaseRule } from '../../../lib/builder/publication-contract'
import { language, type Locale, type PageTarget, type PublishScope, type SiteContext } from './contracts'
import { isObject, isRevision, numericId, targetKey } from './transport'

export const scopeLabels:Record<PublishScope,string> = {
  first:'首次发布',page:'页面',appearance:'外观',navigation:'导航',footer:'页脚版权',
}
export const changeStates = {
  submitted:'待核对',approved:'已通过，待发布',returned:'已退回',withdrawn:'已撤回',published:'已发布',
}
export const fieldName = (field:ReleaseField) =>
  (field.locale === 'shared' ? '共用' : language(field.locale)) + ' · ' + field.label.replace(/^(?:共用|中文|英文) · /,'')
const text = (value:unknown):value is string => typeof value === 'string'
const scope = (value:unknown):value is PublishScope => text(value) && Object.hasOwn(scopeLabels,value)
const timestamp = (value:unknown) => text(value) && Number.isFinite(Date.parse(value))
const revisionMap = (value:unknown) => isObject(value) && Object.values(value).every(v => v === 0 || isRevision(v))
const mode = (value:unknown) => value === 'direct' || value === 'review'
const object = (value:unknown,siteId:string):value is PageTarget => isObject(value) &&
  numericId(value.id) && (value.kind === 'page' || value.kind === 'site' && value.id === siteId)
export function validLocales(input:unknown):input is Locale[] {
  return Array.isArray(input) && input.length > 0 && input.every(v => v === 'zh' || v === 'en') &&
    input.length === new Set(input).size
}
function validFields(input:unknown,siteId:string,targets?:PageTarget[]):input is ReleaseField[] {
  return Array.isArray(input) && input.every(f => {
    if (!isObject(f)) return false
    const {path,locale} = f
    return text(path) && !!path && text(f.label) &&
      text(f.before) && text(f.after) && (locale === 'zh' || locale === 'en' || locale === 'shared') &&
      object(f,siteId) && path.startsWith('/' + targetKey(f) + '/' + locale + '/') &&
      (!targets || targets.some(t => targetKey(t) === targetKey(f)))
  })
}
function validChange(input:unknown,siteId:string):input is ReleaseChange {
  if (!isObject(input) || !numericId(input.changeId) || !isRevision(input.version) ||
      !scope(input.scope) || !validLocales(input.locales) || !text(input.state) || !Object.hasOwn(changeStates,input.state) ||
      !text(input.submittedBy) || input.reviewedBy !== undefined && !text(input.reviewedBy) ||
      input.reviewerId !== undefined && !numericId(input.reviewerId) ||
      !timestamp(input.updatedAt) || input.path !== undefined && !text(input.path) ||
      ![input.canWithdraw,input.canReview,input.canPublish].every(v => typeof v === 'boolean') ||
      input.stale !== undefined && typeof input.stale !== 'boolean' ||
      input.dependencies !== undefined && !revisionMap(input.dependencies) ||
      !numericId(input.eventId) || !revisionMap(input.revisions)) return false
  const {targets} = input
  if (!Array.isArray(targets) || !targets.every(t => object(t,siteId)) ||
      targets.length !== new Set(targets.map(targetKey)).size || !validFields(input.fields,siteId,targets)) return false
  return input.scope === 'first' ? targets.length >= 2 && targets.some(t => t.kind === 'site') :
    targets.length === 1 && targets[0].kind === (input.scope === 'page' ? 'page' : 'site')
}
export function validReleaseCheck(input:unknown,site:SiteContext,kind:PublishScope,targets:PageTarget[],
  changeId:string|undefined,path:string):input is ReleaseCheck {
  if (!isObject(input) || !mode(input.mode) || !timestamp(input.expiresAt) || input.visitorPath !== path ||
      ![input.canSubmit,input.canConfirm,input.canReview].every(v => typeof v === 'boolean') ||
      input.message !== undefined && !text(input.message) || input.reviewerId !== undefined && !numericId(input.reviewerId) ||
      !revisionMap(input.dependencies) || !validFields(input.fields,site.id,targets)) return false
  const change = input.change
  if (change === undefined) return !changeId && !input.canReview && (!input.canConfirm || input.mode === 'direct')
  if (!validChange(change,site.id) || change.scope !== kind || changeId && change.changeId !== changeId ||
      change.targets.length !== targets.length ||
      input.canConfirm && (!change.canPublish || change.state !== 'approved' || change.stale) ||
      input.canReview && (!change.canReview || change.state !== 'submitted' || change.stale)) return false
  return targets.every(target => change.targets.some(t => targetKey(t) === targetKey(target)))
}
function validRule(input:unknown):input is ReleaseRule {
  return isObject(input) && scope(input.scope) && mode(input.mode) && (input.version === 0 || isRevision(input.version)) &&
    validLocales(input.locales) && (input.reviewerId === undefined || numericId(input.reviewerId)) &&
    Array.isArray(input.publishers) && input.publishers.every(p => isObject(p) && numericId(p.id) && text(p.name))
}
export function validReleaseDesk(input:unknown,site:SiteContext):input is ReleaseDesk {
  if (!isObject(input) || input.siteId !== site.id || !Array.isArray(input.changes) ||
      !input.changes.every(c => validChange(c,site.id)) || input.nextBefore !== undefined && !numericId(input.nextBefore)) return false
  if (input.rules !== undefined && (!site.permissions.releaseRules || !Array.isArray(input.rules) ||
      !input.rules.every(validRule))) return false
  return input.events === undefined || !!site.permissions.releaseAudit && Array.isArray(input.events) &&
    input.events.every(event => isObject(event) && numericId(event.eventId) && text(event.requestId) &&
      text(event.action) && text(event.actorId) && text(event.time) &&
      [event.fromRev,event.toRev].every(rev => rev === null || rev === 0 || isRevision(rev)) &&
      (event.scope === undefined || scope(event.scope)) && (event.changeId === undefined || numericId(event.changeId)) &&
      (event.missing === undefined || typeof event.missing === 'boolean') &&
      Array.isArray(event.paths) && event.paths.every(text) &&
      (event.fields === undefined || validFields(event.fields,site.id)) && object(event,site.id))
}

export const reviewStates = {submit:'submitted',approve:'approved',return:'returned',withdraw:'withdrawn'} as const
export type ReviewAction = keyof typeof reviewStates
export function reviewReceipt(body:Record<string,unknown>,action:ReviewAction,change?:ReleaseChange) {
  const state = body.state === 'ready' ? body.releaseState : body.state
  if (state !== reviewStates[action] || !numericId(body.changeId) || !numericId(body.eventId) ||
      !isRevision(body.version) || action !== 'submit' && (!change || body.changeId !== change.changeId ||
        body.version !== change.version + 1)) return
  return {state:reviewStates[action],changeId:body.changeId,version:body.version,eventId:body.eventId}
}
