export type ProtectedQueue = 'complaint' | 'report'
export type ProtectedRoute = {
  locale:'zh'|'en'
  guidance:string
  approved:boolean
  open:boolean
  authority:string
  recipientId:number|null
  purpose:string
  reason:string
  notice:string
  noticeVersion:string
  retentionDays:number
  query:boolean
  attachment:boolean
  anonymous:boolean
}
export type PublicProtected = Omit<ProtectedRoute,'approved'|'authority'|'recipientId'> & {
  queue:ProtectedQueue
  version:string
}
type Scoped = {siteId:string;queue:ProtectedQueue}
type Person = {id:number;name:string}
export type ProtectedSettings = Scoped & {
  enabled:boolean
  revision:number
  basis:string
  bilingual:boolean
  selfService:boolean
  routes:ProtectedRoute[]
  recipients:Person[]
  expired:boolean
}
export type ProtectedItem = {
  id:number
  receipt:string
  state:'new'|'working'|'resolved'|'sealed'
  revision:number
  createdAt:string
  expiresAt:string|null
  mine:boolean
  reminder:boolean
}
export type ProtectedPage = Scoped & {
  rows:ProtectedItem[]
  more:boolean
  configure:boolean
  receive:boolean
  sealed:boolean
  exportable:boolean
  total?:number
}
export const protectedActions = {
  claim:'领取', note:'记录核实情况', assign:'转交', seal:'误投封存', propose:'提交答复复核',
  approve:'核准答复并办结', resolve:'办结',
}
export type ProtectedAction = keyof typeof protectedActions
export type ProtectedDetail = Scoped & ProtectedItem & {
  fields:{label:string;value:string}[]
  internal:string|null
  proposed:string|null
  reply:string|null
  first:number|null
  owner:number|null
  actions:ProtectedAction[]
  candidates:Person[]
  history:{actor:number|null;at:string;action:string;to:number|null}[]
  attachment?:{token:string;expires:number}
}
