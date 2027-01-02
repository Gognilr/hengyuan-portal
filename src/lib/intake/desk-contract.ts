import type { IntakeKind } from './contract'

export type DeskQueue = IntakeKind
export function inquirySource(queue:DeskQueue):queue is 'inquiry'|'career' {
  return queue === 'inquiry' || queue === 'career'
}
export const stateLabels = {
  new:'待领取', claimed:'已领取', working:'办理中', awaiting:'待补充', transfer:'待转办',
  resolved:'已办结', archived:'已归档',
}
export const noticeLabels = {
  pending:'等待通知', failed:'已收未通知', sent:'已通知', legacy:'历史来件',
}
export const deskFilters = {
  all:'全部来件', open:'待领取', mine:'我在办理', reminders:'发给我的提醒', failed:'已收未通知', closed:'已办结',
}
export const actionLabels = {
  claim:'领取', assign:'转派', working:'跟进', awaiting:'待补充', transfer:'待转办', resolved:'办结', retry:'重试通知',
  approve:'准入', reject:'未通过',
}
export type DeskState = keyof typeof stateLabels
export type DeskAction = keyof typeof actionLabels
export type DeskEvent = {
  action: DeskAction | 'handover'
  at: string
  actor: number
  from?: number | null
  to?: number
  note?: string
}
export type DeskCommand = {
  requestId:string
  revision:string
  action:DeskAction
  to?:number
  note?:string
  reply?:string
}
export type DeskQuery = {filter:keyof typeof deskFilters; page:number; receipt:string}
export type DeskItem = {
  id:number
  receipt:string
  subject:string
  state:DeskState
  createdAt:string
  mine:boolean
  reminder:boolean
  notification:keyof typeof noticeLabels
  attempts:number
  notifiedAt:string|null
  expiresAt:string|null
}
export type DeskPage = {
  kind:'intake-list'
  queue:DeskQueue
  siteId:string
  more:boolean
  rows:(DeskItem & {actionable?:boolean})[]
}
export type DeskDetail = DeskItem & {
  kind:'intake-detail'
  queue:DeskQueue
  siteId:string
  revision:string
  first:number|null
  firstAt:string|null
  owner:number|null
  claim:boolean
  legacyProcessing:boolean
  process:boolean
  retry:boolean
  assign:boolean
  candidates:{id:number; name:string}[]
  fields:{label:string; value:string}[]
  internal:string|null
  query:boolean
  reply:string|null
  history:DeskEvent[]
  attemptsLog:{at:string;outcome:string;attempt:number}[]
  attachment?:{expires:number;token:string}
  replayed?:boolean
}
