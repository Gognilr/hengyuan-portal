// No business records, account grants or preview tickets in the handover sheet.
export type ProjectPerson = { id:string; name:string }
export type ProjectProfile = { goal:string; audience:string; scope:string }
export type ProjectItem = {
  key:string; ownerId:string; due:string; evidence:string; done:boolean
}
export type ProjectLink = 'proof'|'redesign'|'release'|'settings'|'pages'
export type ProjectTask = ProjectItem & {
  title:string; stage:string; required:boolean; link?:ProjectLink; problem?:string
}
export type ProjectPending = {
  key:string; label:string; link:ProjectLink; ownerId:string
}
export type ProjectView = {
  siteId:string; version:number; basis:string; state:'preparing'|'offered'|'operating'
  profile:ProjectProfile; people:ProjectPerson[]; ownerId:string; successorId:string
  environment:string; tasks:ProjectTask[]; pending:ProjectPending[]; blockers:string[]
  canEdit:boolean; canClaim:boolean; canOffer:boolean; canAccept:boolean; canCancel:boolean
  handover?:{ fromId:string; toId:string; offeredAt:string; acceptedAt?:string }
}
export type ProjectChange = {version:number; basis:string} & (
  | {action:'save'; profile:ProjectProfile; tasks:ProjectItem[]}
  | {action:'offer'; successorId:string}
  | {action:'accept'; confirmed:string[]}
  | {action:'claim'|'cancel'}
)
