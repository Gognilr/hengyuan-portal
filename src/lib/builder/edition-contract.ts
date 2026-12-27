// Edition numbers identify configuration releases. Renderer schema versions
// remain independent, including when an older edition is restored as a draft.
export type EditionKind = 'theme' | 'template' | 'component' | 'module'
export type EditionSpec = { kind:EditionKind; subject:string; from:string; to:string }
export type EditionTarget = { siteId:string; pageId?:string; blockKey?:string }
export type EditionOption = {
  kind:EditionKind; subject:string; label:string; compatibility:string
  values:{value:string;label:string}[]
}
export type Edition = {
  id:string; number:number; version:number; state:'registered'|'published'|'deprecated'
  spec:EditionSpec; note:string; label:string; compatibility:string; changedAt:string
  fromLabel:string; toLabel:string
}
export type EditionSite = {
  siteId:string; name:string; slug:string; version:number; locked:boolean; quota:number; used:number
  theme:string; catalogMode:string; state:string
  summary?:{changes:string[];conflicts:string[]}
}
export type EditionSearch = { sites:EditionSite[]; total:number; page:number }
export type EditionPage = {
  pageId:string; name:string; role:string; blocks:{blockKey:string;type:string}[]
  locked:boolean; version:number
}
export type EditionJob = {
  id:string; version:number; edition:Edition; owner:string; changedAt:string; paused:boolean
  phase:'pilot'|'batch'; pilotSiteId?:string; total:number; done:number; failed:number; pending:number
  canManage:boolean; canExpand:boolean; pilotProof?:string; pilotRevision?:number
}
export type EditionAction = 'check'|'pilot'|'apply'|'retry'|'skip'|'restore'
export type EditionRow = EditionTarget & {
  name:string; version:number; state:'pending'|'ready'|'conflict'|'failed'|'skipped'|'applied'|'restored'
  previewLocale?:'zh'|'en'
  attempts:number; value?:string; beforeRevision?:number; afterRevision?:number; restoredRevision?:number
  details:string[]; conflicts:string[]; message:string; actions:EditionAction[]; changedAt:string
}
export type EditionReceipt = {
  jobId?:string; editionId?:string; siteId?:string; version:number; message:string
}
