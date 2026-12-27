import type { ReleaseField } from './publication-contract'

export type RedesignChoice = {value:string;label:string}
export type RedesignField = {
  key:string;label:string;value:string;choices?:RedesignChoice[];limit?:number
  current?:string;daily?:string;proposed?:string;conflict?:boolean;resolution?:'current'|'proposed'
}
export type RedesignTarget = {
  key:string;label:string;revision:number;publicAt:string;fields:RedesignField[]
  dependencies:string[];pending:boolean;editable:boolean
}
export type RedesignSummary = {
  recordId:string;version:number;state:'open'|'cancelled'|'published';name:string;changedAt:string
}
export type RedesignReview = {
  key:string;proof:string;label:string;canSubmit:boolean;canReview:boolean;canConfirm:boolean
  fields:ReleaseField[];expiresAt:string;message?:string;returnedPath?:string;warnings:string[];visitorPath:string
}
export type RedesignRecord = RedesignSummary & {
  targets:RedesignTarget[];blockers:string[];snapshot:string;checks?:RedesignReview[];renewAuthor?:boolean
  receipts?:{label:string;eventId:string;revision:number;visitorPath:string}[]
}
export type RedesignList = {
  records:RedesignSummary[];choices:{key:string;label:string}[]
  schedule:{label:string;time:string}[]
}
