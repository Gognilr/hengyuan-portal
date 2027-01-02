// A column points to a product application row OR to a commercial grade.
// Neither the label in the current locale nor the visible order is an identity.
export type TechnicalText = { zh:string; en:string }
export type TechnicalColumn = { id:string; kind:'application'|'grade'; target:string }
export type TechnicalMethod = {
  id:string; code:string; version:string; scope:TechnicalText; specimen:TechnicalText
  condition:TechnicalText; source:string; conflict:boolean
}
export type TechnicalValue = {
  raw:string; operator:''|'='|'≤'|'≥'|'<'|'>'|'range'|'missing'|'text'
  lower:string; upper:string; precision:string
}
export type TechnicalCell = TechnicalValue & {
  columnId:string; unit:string; methodId:string; missingReason:string; pending:boolean
}
export type TechnicalRow = {id:string; name:TechnicalText; cells:TechnicalCell[]; summary:boolean}
export type TechnicalSheet = {
  id:string; title:TechnicalText; version:string; source:string; active:boolean
  columns:TechnicalColumn[]; rows:TechnicalRow[]
}
export type TechnicalSample = {
  id:string; name:TechnicalText; processing:TechnicalText; particleSize:string; batch:string
  source:string; sheetId:string; columnId:string; image:number|null; imageRevision:number|null
}
export type TechnicalReference = {
  sheetId:string; version:string; kind:'document'|'recommendation'; targetId:number; fixed:boolean
}
export type TechnicalDraft = {
  methods:TechnicalMethod[]; sheets:TechnicalSheet[]; samples:TechnicalSample[]
  references:TechnicalReference[]
}
export const emptyTechnical = ():TechnicalDraft => ({methods:[],sheets:[],samples:[],references:[]})
export type PublicCell = TechnicalValue & {
  columnId:string; unit:string; methodId:string; method:string; version:string
  scope:string; specimen:string; condition:string; pending:boolean
}
export type PublicTechnicalSheet = {
  id:string; title:string; version:string
  columns:(TechnicalColumn & {label:string;r14Use?:'electrode'|'nipple'})[]
  rows:{id:string;name:string;cells:PublicCell[];summary:boolean}[]
}
export type PublicTechnical = {
  sheets:PublicTechnicalSheet[]
  samples:{id:string;name:string;processing:string;particleSize:string;sheetId:string;columnId:string
    image?:{src:string;alt:string;width:number;height:number}}[]
}
