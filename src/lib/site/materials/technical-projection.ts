import type { PublicTechnicalSheet, TechnicalMethod, TechnicalSheet, TechnicalText } from './technical-contract'
import { technicalDraft, technicalIssue } from './technical-validation'
import { r14ColumnUse } from '../carbon-content'

type Labels = { applications:{id:string;label:TechnicalText}[]; grades:{gradeCode:string;gradeTag:TechnicalText}[] }
type Locale = 'zh'|'en'
export function projectSheet(sheet:TechnicalSheet,methods:TechnicalMethod[],options:Labels,locale:Locale):PublicTechnicalSheet {
  const lookup = new Map(methods.map(m=>[m.id,m]))
  const columns = sheet.columns.flatMap(column => {
    const {target,kind} = column
    const grade = kind === 'grade' && options.grades.find(g=>g.gradeCode===target)
    const label = grade ? [target,grade.gradeTag[locale]].filter(Boolean).join(' · ') :
      kind === 'application' ? options.applications.find(a=>a.id===target)?.label[locale] : ''
    return label?.trim() ? [{...column,label}] : []
  })
  const visible = new Set(columns.map(c=>c.id))
  return {id:sheet.id,title:sheet.title[locale],version:sheet.version,columns,
    rows:sheet.rows.flatMap(row => !row.name[locale].trim() ? [] : [{
      id:row.id,name:row.name[locale],summary:row.summary,
      cells:row.cells.filter(c=>visible.has(c.columnId)).map(cell => {
        const method = lookup.get(cell.methodId)
        const {raw,operator,lower,upper,precision,columnId,unit,pending,methodId} = cell
        return {raw,operator,lower,upper,precision,columnId,unit,pending,methodId,
          method:method?.code ?? '',version:method?.version ?? '',scope:method?.scope[locale] ?? '',
          specimen:method?.specimen[locale] ?? '',condition:method?.condition[locale] ?? ''}
      }),
    }])}
}

// Require the authorized, localized product snapshot. Never fall back to a
// label from a different language or send sources, batch or review notes.
type Snapshot = {
  technicalData?:unknown
  applications?:{id?:string|null;label?:string|null}[]|null
  grades?:{gradeCode:string;gradeTag?:string|null}[]|null
}
export function technicalTables(product:Snapshot,locale:Locale) {
  const draft = product.technicalData
  if (!technicalDraft(draft)) return []
  const pair = (value?:string|null) => ({zh:locale==='zh' ? value ?? '' : '',en:locale==='en' ? value ?? '' : ''})
  const options:Labels = {
    applications:(product.applications ?? []).map(a=>({id:a.id ?? '',label:pair(a.label)})),
    grades:(product.grades ?? []).map(g=>({gradeCode:g.gradeCode,gradeTag:pair(g.gradeTag)})),
  }
  if (technicalIssue(draft,options,true)) return []
  // Never publish a limit detached from a recorded test condition. A
  // translation gap must not make a restricted method look unrestricted.
  const untranslated = new Set(draft.methods.filter(method=>
    (['scope','specimen','condition'] as const).some(field=>
      method[field][locale==='zh' ? 'en' : 'zh'].trim() && !method[field][locale].trim())).map(m=>m.id))
  return draft.sheets.filter(t=>t.active).map(sheet=>{
    const result = projectSheet(sheet,draft.methods,options,locale)
    for (const column of result.columns) {
      if (column.kind!=='application') continue
      const role = r14ColumnUse(sheet.id,column.id,draft.samples)
      if (role) column.r14Use = role
    }
    return {...result,rows:result.rows.filter(row=>!row.cells.some(c=>untranslated.has(c.methodId)))}
  })
    .filter(s=>s.columns.length && s.title.trim() && s.rows.length)
}
