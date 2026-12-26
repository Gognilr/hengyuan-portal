// Browser-safe projection. Object values and grants are always read by the server.
export type ReleaseScope = 'page' | 'first' | 'appearance' | 'navigation' | 'footer'
export type ReleaseLocale = 'zh' | 'en'
export type ReleaseTarget = { kind:'page'|'site'; id:string }
export type ReleaseField = ReleaseTarget & {
  path:string; label:string; before:string; after:string; locale:ReleaseLocale|'shared'
}
export type ReleaseState = 'submitted'|'approved'|'returned'|'withdrawn'|'published'
export type ReleaseChange = {
  changeId:string; version:number; scope:ReleaseScope; targets:ReleaseTarget[]; locales:ReleaseLocale[]
  state:ReleaseState; submittedBy:string; reviewedBy?:string; reviewerId?:string
  updatedAt:string; path?:string; canWithdraw:boolean; canReview:boolean; canPublish:boolean
  eventId:string; fields:ReleaseField[]; revisions:Record<string,number>
  stale?:boolean; dependencies?:Record<string,number>
}
export type ReleaseCheck = {
  mode:'direct'|'review'; canSubmit:boolean; canConfirm:boolean; canReview:boolean
  fields:ReleaseField[]; change?:ReleaseChange; expiresAt:string; reviewerId?:string
  visitorPath:string; dependencies:Record<string,number>; message?:string
}
export type ReleaseRule = {
  scope:ReleaseScope; version:number; mode:'direct'|'review'; locales:ReleaseLocale[]
  reviewerId?:string; publishers:{id:string;name:string}[]
}
export type ReleaseEvent = {
  eventId:string; requestId:string; action:string; actorId:string; time:string
  kind:'page'|'site'; id:string; fromRev:number|null; toRev:number|null
  scope?:ReleaseScope; changeId?:string; paths:string[]; missing?:boolean; fields?:ReleaseField[]
}
export type ReleaseDesk = {
  siteId:string; changes:ReleaseChange[]; rules?:ReleaseRule[]; events?:ReleaseEvent[]
  nextBefore?:string
}
