import { hasAsciiControl } from '../../../lib/ascii-controls'
import type { ProjectChange, ProjectItem, ProjectLink, ProjectPending, ProjectPerson, ProjectView } from '../../../lib/builder/project-contract'
import { proofId } from '../../../lib/builder/proof-contract'
import type { BuilderReply, BuilderRequest } from './contracts'
import { api, isObject, isRevision, numericId } from './transport'

export const projectLinks:Record<ProjectLink,string> = {
  proof:'反馈与协作', redesign:'改版与发布计划', release:'发布中心', settings:'站点设置', pages:'页面编辑',
}
export type ProjectDestinations = Partial<Record<ProjectLink,() => void>>
export type ProjectAttempt = ProjectChange & { requestId:string }
export type ProjectTarget = {kind:'proof'|'redesign';initialId:string} | {kind:'releases';changeId?:string;scheduleId?:string}

export function pendingTarget({key,link}:ProjectPending):ProjectTarget|undefined {
  const [prefix,id,extra] = key.split('/')
  if (extra !== undefined) return
  if ((link === 'proof' || link === 'redesign') && prefix === link && proofId(id)) return {kind:link,initialId:id}
  if (link !== 'release' || !numericId(id)) return
  if (prefix === 'change') return {kind:'releases',changeId:id}
  if (prefix === 'schedule') return {kind:'releases',scheduleId:id}
}

const line = (value:unknown):value is string => typeof value === 'string' && !hasAsciiControl(value)
const text = (value:unknown):value is string => line(value) && !!value.trim()
const person = (value:unknown) => value === '' || numericId(value)
const link = (value:unknown) => text(value) && Object.hasOwn(projectLinks,value)
const timestamp = (value:unknown) => text(value) && Number.isFinite(Date.parse(value))
const date = (value:unknown) => value === '' || text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value

export function projectRead(siteId:string):BuilderRequest {
  return { method:'POST',path:api + '/sites/' + siteId + '/project/read',body:{} }
}

export function validProject(value:unknown,siteId:string):value is ProjectView {
  if (!isObject(value) || value.siteId !== siteId || !(value.version === 0 || isRevision(value.version)) ||
      !text(value.basis) || !text(value.environment) || !person(value.ownerId) || !person(value.successorId) ||
      ![value.canEdit,value.canClaim,value.canOffer,value.canAccept,value.canCancel].every(flag => typeof flag === 'boolean') ||
      !(value.state === 'preparing' || value.state === 'offered' || value.state === 'operating') ||
      !isObject(value.profile) || ![value.profile.goal,value.profile.audience,value.profile.scope].every(line) ||
      !Array.isArray(value.blockers) || !value.blockers.every(text) ||
      !Array.isArray(value.people) || !value.people.every(row => isObject(row) && numericId(row.id) && text(row.name)) ||
      new Set(value.people.map(row => row.id)).size !== value.people.length ||
      !Array.isArray(value.tasks) || !value.tasks.length || !value.tasks.every(row =>
        isObject(row) && text(row.key) && text(row.stage) && text(row.title) && person(row.ownerId) &&
        date(row.due) && line(row.evidence) && typeof row.done === 'boolean' && typeof row.required === 'boolean' &&
        (row.problem === undefined || line(row.problem)) && (row.link === undefined || link(row.link))) ||
      !Array.isArray(value.pending) || !value.pending.every(row =>
        isObject(row) && text(row.key) && text(row.label) && person(row.ownerId) && link(row.link))) return false
  const keys = [...value.tasks,...value.pending].map(row => row.key)
  const transfer = value.handover
  return new Set(keys).size === keys.length && (transfer === undefined ||
    isObject(transfer) && numericId(transfer.fromId) && numericId(transfer.toId) && timestamp(transfer.offeredAt) &&
    (transfer.acceptedAt === undefined || timestamp(transfer.acceptedAt)))
}

export function projectReceipt({status,body}:BuilderReply, siteId:string, change:ProjectChange) {
  if (status !== 200 || !isObject(body) || body.siteId !== siteId || body.recordId !== 'delivery' ||
      !isRevision(body.version) || body.version !== change.version + 1 || !numericId(body.eventId) || !text(body.message)) return
  return {version:body.version, eventId:body.eventId, message:body.message}
}

export function projectItems(view:ProjectView):ProjectItem[] {
  return view.tasks.map(({key,ownerId,due,evidence,done}) => ({key,ownerId,due,evidence,done}))
}

export function taskDate({due,done}:ProjectItem) {
  if (!due) return ''
  const overdue = !done && Date.parse(due + 'T23:59:59.999+08:00') < Date.now()
  return due + (overdue ? ' · 已逾期' : '')
}

export function itemProblem(item:ProjectItem,view:ProjectView) {
  const evidence = item.evidence.trim()
  if (item.key === 'opening' && item.done && view.environment !== '已开通') return '请先核对本站开通情况，再确认完成。'
  if (item.ownerId && !view.people.some(row => row.id === item.ownerId)) return '原责任人已不在可选范围，请重新指定。'
  if (!date(item.due)) return '请选择有效的日期。'
  if (evidence && (!/^[\p{Script=Han}a-zA-Z0-9._/-]{1,64}$/u.test(evidence) ||
      !/[\p{Script=Han}a-zA-Z0-9]/u.test(evidence) || evidence.includes('//') || evidence.includes('..'))) {
    return '只填成果编号，可用中英文、数字及点、斜线、下划线和短横线，请勿填写链接。'
  }
  if (item.done && (!item.ownerId || !evidence)) return '确认完成前，请指定责任人并填写成果编号。'
}

export const validProfileLine = (value:string) => line(value) && value.length <= 120 &&
  !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>]/u.test(value) && !/:\/\/|@/u.test(value)

export function personOption({id,name}:ProjectPerson) {
  return name === '账号 #' + id ? name : name + ' · #' + id
}

export function projectPerson(view:ProjectView,id:string) {
  return id ? view.people.find(row => row.id === id)?.name ?? '账号 #' + id : '未指定'
}
