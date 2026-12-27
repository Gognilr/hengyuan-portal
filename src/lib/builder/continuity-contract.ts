export const continuityActions = {
  request: '申请本站隔离提取',
  approve: '批准隔离提取',
  window: '安排停写核对',
  cancel: '取消本次安排',
} as const
export type ContinuityAction = keyof typeof continuityActions

export type RecoveryPoint = {
  digest:string; capturedAt:string; files:number; bytes:number; privateFiles:number
  owner:string; retentionDays:number; offsite:'unknown'|'recorded'
  lossTargetMs:number|null; durationTargetMs:number|null
}
export type RecoveryReadback = {
  status:'extracted'|'failed'; finishedAt:string; elapsedMs:number
  lossMs:number|null; objects:number|null; files:number|null; othersUnchanged:boolean
  stage:string; copyId:string
}
export type ContinuityView = {
  siteId:string; version:string; recovery:boolean; environment:boolean
  profile:string; release:string|null; config:string|null; migration:string|null
  isolated:boolean; compatible:boolean; issue:string|null
  point:RecoveryPoint|null; result:RecoveryReadback|null
  phase:'idle'|'requested'|'approved'|'scheduled'|'cancelled'|'expired'
  expiresAt:string|null; eventId:string|null; next:string; actions:ContinuityAction[]
}
export type ContinuityReceipt = {siteId:string; eventId:string; version:string; action:ContinuityAction}
