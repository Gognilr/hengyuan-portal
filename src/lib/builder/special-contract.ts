import { validFormKey } from '../trust/document-policy'

export type SpecialKind = 'journal' | 'tour' | 'application'
export type SpecialLanguage = 'zh' | 'en'
export type SpecialImage = { id:number; revision:number }
export type SpecialStop = {
  key:string | null
  title:string
  body:string
  image:SpecialImage | null
  readingPageId:number | null
}
type Text = { title:string; summary:string }
export type IssueDraft = Text & {
  type:'issue'
  slug:string
  journalKey:string
  journalName:string
  issueTotal:number | null
  issueYear:number | null
  issueNumber:number | null
  issueDate:string
  issueContents:string
  documents:number[]
  reports:number[]
  cover:SpecialImage | null
}
export type ApplicationForm = { productId:number; formKey:string }
export type ApplicationDraft = Text & {
  type:'application'; slug:string; body:string; source:string
  products:number[]; forms:ApplicationForm[]
}
export type SpecialDraft = IssueDraft | ApplicationDraft | Text & { type:'archive' } | Text & { type:'tour'; stops:SpecialStop[] }
export type SpecialOption = { id:number; label:string }
export type ApplicationProduct = SpecialOption & {
  locale:SpecialLanguage; forms:{ key:string; name:string }[]
}
export type SpecialEntry = {
  id:string; revision:number; slug:string; locale:SpecialLanguage; draft:SpecialDraft
  published:boolean; pending:boolean; edit:boolean; withdraw:boolean; publish:boolean
  linksRestricted?:boolean
  versions:{ id:string; label:string }[]
}
export type SpecialLibrary = {
  siteId:string; siteRevision:number; kind:SpecialKind; locales:SpecialLanguage[]
  entries:SpecialEntry[]; documents:SpecialOption[]; reports:SpecialOption[]; pages:SpecialOption[]
  products?:ApplicationProduct[]; canCreate:boolean
}
export const specialNames = {journal:'期刊',tour:'基地与导览',application:'应用与选型指南'} as const
export const specialLabels = {archive:'期刊目录',issue:'期刊单期',tour:'文字路线',application:'应用专题'} as const
export const specialLimits = { reports:20,documents:12,stops:32 }

// A form can narrow one explicit product reference, never create another one.
export function validApplicationForms(input:unknown,products:number[]):input is ApplicationForm[] {
  if (!Array.isArray(input)) return false
  const allowed = new Set(products), seen = new Set<string>()
  for (const row of input) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).length !== 2 ||
        !Object.hasOwn(row,'productId') || !Object.hasOwn(row,'formKey') ||
        !allowed.has(row.productId) || !validFormKey(row.formKey)) return false
    const key = row.productId+'/'+row.formKey
    if (seen.has(key)) return false
    seen.add(key)
  }
  return true
}

export function newSpecial(type:SpecialDraft['type']):SpecialDraft {
  const base = { title:'',summary:'' }
  if (type === 'archive') return {...base,type}
  if (type === 'tour') return {...base,type,stops:[emptyStop()]}
  if (type === 'application') return {...base,type,slug:'',body:'',source:'',products:[],forms:[]}
  return {...base,type,slug:'',journalKey:'main',journalName:'',issueTotal:null,issueYear:null,issueNumber:null,
    issueDate:'',issueContents:'',documents:[],reports:[],cover:null}
}

export function emptyStop():SpecialStop {
  return {key:null,title:'',body:'',image:null,readingPageId:null}
}
