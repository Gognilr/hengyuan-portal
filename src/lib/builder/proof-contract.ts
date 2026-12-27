export const proofDevices = { phone:'手机', tablet:'平板', desk:'电脑' }
export const proofWidths = { phone:390, tablet:768, desk:1440 }
export const proofStates = { pending:'待决', handled:'已处理', retained:'保留意见' }
export const proofActions = {
  reply:'回复', assign:'分派', handled:'已处理', retained:'保留意见', recheck:'重新核对',
}
export type ProofState = keyof typeof proofStates
export type ProofLocale = 'zh'|'en'
export type ProofPerson = { id:string; name:string }
export type ProofPage = { pageId:string; locale:ProofLocale; title:string; revision:number }
export type ProofPoint = { anchor:string; device:keyof typeof proofDevices; x:number; y:number }
export type ProofAnchor = { path:string; label:string; before:string; current?:string }
export type ProofNote = {
  id:string; point:ProofPoint; author:string; time:string; text:string; state:ProofState
  handler?:string; canResolve:boolean; canRecheck:boolean
  responses:{ action:keyof typeof proofActions; author:string; text:string; time:string }[]
}
export type ProofRow = {
  recordId:string; version:number; pageId:string; locale:ProofLocale; revision:number
  status:'active'|'revoked'|'expired'; expiresAt:string; manager:boolean; canOpen:boolean
  pending:number; title?:string; blocked?:boolean
}
export type ProofList = { siteId:string; rows:ProofRow[]; pages:ProofPage[] }
export type ProofSetup = ProofPage & { siteId:string; candidateId:string; people:ProofPerson[] }
export type ProofDetail = ProofRow & {
  siteId:string; purpose:string; scene:string; slug:string; currentRevision:number; canComment:boolean
  anchors:ProofAnchor[]; threads:ProofNote[]; people:ProofPerson[]; candidateId:string
  previewPath:string; ticketUntil:string
}
export const proofId = (value:unknown):value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)
