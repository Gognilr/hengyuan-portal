import type { Applicability, DocumentProduct, fileCategories, fileLanguages, fileModes } from '../trust/document-policy'

export type DocumentDraft = {
  docCode:string; version:string; category:keyof typeof fileCategories; languageTag:keyof typeof fileLanguages
  title:string; titleEn:string; summary:string; summaryEn:string
  accessMode:keyof typeof fileModes; sourceRef:string; license:string
  issuedAt:string | null; expiresAt:string | null; fileId:number | null
  applicability:Applicability[]
}
export type DocumentItem = {
  id:number; revision:number; previousId:number | null; state:'legacy'|'pending'|'approved'|'withdrawn'
  draft:DocumentDraft; digest:string | null; publishedAt:string | null; withdrawnAt:string | null
  links:string[]; references:string[]; blockers:string[]
  canEdit:boolean; canPublish:boolean; canWithdraw:boolean; canRestore:boolean
}
export type DocumentLibrary = {
  siteId:string; canCreate:boolean; canUpload:boolean; downloads:boolean; bilingual:boolean
  products:DocumentProduct[]; files:{id:number;name:string;size:number}[]; entries:DocumentItem[]
}
// All commands are submitted to sites/{siteId}/documents. New editions create
// a new record. Only a pending edition may be edited in place.
export type DocumentCommand = { requestId:string; id:number | null; revision:number } & (
  | { action:'save'; draft:DocumentDraft; previousId:number | null }
  | { action:'approve'; digest:string | null; confirmed:true }
  | { action:'withdraw'; reason:string }
  | { action:'restore' }
)
export type DocumentReceipt = { siteId:string; id:number; revision:number }
