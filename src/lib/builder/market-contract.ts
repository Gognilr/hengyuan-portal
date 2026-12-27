export type MarketView = 'prices'|'procurement'|'disclosures'
export type BulletinPolicy = {
  revision:number; until:string; archive:'hide'|'title'; attachmentsUntil:string
  correctionOf:number|null; correction:string; originId:number|null; originCode:string; withdrawn:boolean
}
export type MarketFile = {mediaId:number; mediaRevision:number; title:string; revision:string; issuedAt:string}
export type QuoteDraft = {
  kind:'quote'; product:number; productRevision:string; formKey:string; gradeCode:string; gradeName:string
  unitCode:string; unit:string; currency:'CNY'|'USD'; quoteKind:string; taxBasis:string; deliveryPlace:string
  deliveryTerm:string; price:number; quotedAt:string; validUntil:string; historyPublic:boolean; sourceRef:string; note:string
}
export type BulletinDraft = {
  noticeStage?:'bidding'|'closed'
  kind:'notice'|'result'|'disclosure'|'report'; title:string; code:string; slug:string; summary:string; content:string
  publishedAt:string; deadline:string; until:string; archive:'hide'|'title'; attachmentsUntil:string
  originId:number|null; originCode:string; correctionOf:number|null; correction:string
  reportCategory:'periodic'|'governance'|'hrc_filing'|'esg'; attachments:MarketFile[]
}
export type MarketDraft = QuoteDraft|BulletinDraft
export type MarketKind = MarketDraft['kind']
export type MarketEntry = {
  id:string; revision:number; nativeId:number|null; draft:MarketDraft; live:MarketDraft|null
  status:'draft'|'submitted'|'scheduled'|'published'|'expired'|'withdrawn'|'paused'
  canEdit:boolean; canPublish:boolean; canWithdraw:boolean; canCancel:boolean; needsSave?:boolean
  visitorPath?:string; message?:string; comparable:string[]; history:{action:string; time:string; revision:number}[]
}
export type MarketLibrary = {
  ruilaiDesign?:true
  kind:'market';siteId:string;siteRevision:number; create:MarketKind[]; entries:MarketEntry[]
  products:{id:number;name:string;revision:string;forms:{key:string;name:string}[];grades:{code:string;name:string}[]}[]
  files:{id:number;revision:number;name:string}[]
}
export type MarketOperation = 'submit'|'publish'|'withdraw'
export type MarketCheck = {
  fields:{path:string;label:string;before:string;after:string}[]; visitorPath:string; impacts:string[]
  revisionSet:Record<string,number>; expiresAt:string; runAt?:string
}
export type MarketCommand = {siteRevision:number; id:string|null; baseRevision:number} & (
  | {action:'save';requestId:string;draft:MarketDraft}
  | {action:'check';operation:MarketOperation}
  | {action:MarketOperation;requestId:string;revisionSet:Record<string,number>}
  | {action:'cancel';requestId:string}
)
export type MarketReceipt = {id:string;revision:number;eventId:string;scheduled?:boolean;visitorPath?:string}
