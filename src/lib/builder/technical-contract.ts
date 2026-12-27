import type { TechnicalDraft, TechnicalText } from '../site/materials/technical-contract'

export type TechnicalTarget = {id:number; name:string; available:boolean}
export type SampleImageUse = {productId:number;productName:string;sampleId:string;name:string
  revision:number;stage:'draft'|'published'}
export type TechnicalProduct = {
  id:number; name:string; slug:string; revision:string; version:number
  canEdit:boolean; canPublish:boolean; pending:boolean; published:boolean; fullReview:boolean
  applications:{id:string; label:TechnicalText}[]
  grades:{gradeCode:string; gradeTag:TechnicalText}[]
  indicators:{id:string; name:TechnicalText; legacy:boolean; unit:string; method:string
    originals:{gradeCode?:string;value:string|number|null}[]}[]
  draft:TechnicalDraft; live:TechnicalDraft|null; versions:{id:number;label:string}[]
  referenceDraft?:TechnicalDraft
  documents:TechnicalTarget[]; recommendations:TechnicalTarget[]
  impacts:string[]
}
export type TechnicalLibrary = {siteId:string;siteRevision:number;kind:'technical';products:TechnicalProduct[]}
export type TechnicalCommand = {requestId:string;siteRevision:number;id:number;revision:string} & (
  {action:'save';draft:TechnicalDraft} | {action:'publish';confirmed:true} | {action:'restore';versionId:number}
)
