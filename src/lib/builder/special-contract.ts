export type SpecialKind = 'journal' | 'tour'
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
export type SpecialDraft = IssueDraft | Text & { type:'archive' } | Text & { type:'tour'; stops:SpecialStop[] }
export type SpecialOption = { id:number; label:string }
export type SpecialEntry = {
  id:string; revision:number; slug:string; locale:SpecialLanguage; draft:SpecialDraft
  published:boolean; pending:boolean; edit:boolean; withdraw:boolean; publish:boolean
  versions:{ id:string; label:string }[]
}
export type SpecialLibrary = {
  siteId:string; siteRevision:number; kind:SpecialKind; locales:SpecialLanguage[]
  entries:SpecialEntry[]; documents:SpecialOption[]; reports:SpecialOption[]; pages:SpecialOption[]
  canCreate:boolean
}
export const specialNames = {journal:'期刊',tour:'基地与导览'} as const
export const specialLabels = {archive:'期刊目录',issue:'期刊单期',tour:'文字路线'} as const
export const specialLimits = { reports:20,documents:12,stops:32 }

export function newSpecial(type:SpecialDraft['type']):SpecialDraft {
  const base = { title:'',summary:'' }
  if (type === 'archive') return {...base,type}
  if (type === 'tour') return {...base,type,stops:[emptyStop()]}
  return {...base,type,slug:'',journalKey:'main',journalName:'',issueTotal:null,issueYear:null,issueNumber:null,
    issueDate:'',issueContents:'',documents:[],reports:[],cover:null}
}

export function emptyStop():SpecialStop {
  return {key:null,title:'',body:'',image:null,readingPageId:null}
}
