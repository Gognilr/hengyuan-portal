import type { ReleaseLocale, ReleaseScope, ReleaseTarget } from './publication-contract'

export const scheduleZone = 'Asia/Shanghai' as const
export type ScheduleScope = ReleaseScope | 'news' | 'newsDisplay'
export type ScheduleState = 'queued' | 'cancelled' | 'paused' | 'published' | 'expired' | 'superseded'
export type ScheduleTarget = {
  scope:ReleaseScope; targets:ReleaseTarget[]; locales:ReleaseLocale[]; revisionSet:Record<string,number>
} | {
  action:'publish'|'publishRules'; siteRevision:number; postId:string|null; baseRevision:number
  locales:ReleaseLocale[]; revisionSet:Record<string,number>
}
export type ScheduleCommand = {requestId:string} & (
  | {action:'schedule'; target:ScheduleTarget; timeZone:typeof scheduleZone; localTime:string; expiresLocal?:string}
  | {action:'cancel'; scheduleId:string; version:number}
)
export type ScheduleReceipt = {
  siteId:string; scheduleId:string; version:number; eventId:string; state:ScheduleState
}
export type ScheduleItem = ScheduleReceipt & {
  scope:ScheduleScope; objectId:string; baseRevision:number; locales:ReleaseLocale[]; timeZone:typeof scheduleZone
  runAt:string; expiresAt?:string; updatedAt:string; message?:string; publicationEventId?:string
}
export type ScheduleList = {siteId:string; items:ScheduleItem[]}
