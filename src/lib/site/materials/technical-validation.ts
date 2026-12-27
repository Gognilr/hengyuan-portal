import { hasAsciiControl } from '../../ascii-controls'
import { validGradeCode } from './grade-matrix'
import { validTechnicalValue } from './technical-values'
import type { TechnicalDraft, TechnicalMethod, TechnicalText } from './technical-contract'

type Dict = Record<string,unknown>
function shape(v:unknown, fields:string):v is Dict {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const keys = fields.split(' ')
  return Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k))
}
const text = (v:unknown,max=256):v is string => typeof v === 'string' && v.length <= max && !hasAsciiControl(v)
const pair = (v:unknown):v is TechnicalText => shape(v,'zh en') && text(v.zh,500) && text(v.en,500)
const key = validGradeCode
const optional = (v:unknown) => v === '' || key(v)
const positive = (v:unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v>0
function list(v:unknown,limit:number,check:(v:unknown)=>boolean) {
  return Array.isArray(v) && v.length <= limit && Array.from(v).every(check)
}
function cell(v:unknown) {
  return shape(v,'columnId unit methodId missingReason pending raw operator lower upper precision') &&
    key(v.columnId) && text(v.unit,64) && optional(v.methodId) && text(v.missingReason) &&
    typeof v.pending === 'boolean' && text(v.raw) && text(v.operator,8) && text(v.lower) &&
    text(v.upper) && text(v.precision,16)
}
function sheet(s:unknown) {
  return shape(s,'id title version source active columns rows') && key(s.id) && pair(s.title) &&
    text(s.version,128) && text(s.source,500) && typeof s.active === 'boolean' &&
    list(s.columns,24,c => shape(c,'id kind target') && key(c.id) && key(c.target) &&
      (c.kind === 'application' || c.kind === 'grade')) &&
    list(s.rows,200,r => shape(r,'id name cells summary') && key(r.id) && pair(r.name) &&
      typeof r.summary === 'boolean' && list(r.cells,24,cell))
}
export function technicalDraft(v:unknown):v is TechnicalDraft {
  return shape(v,'methods sheets samples references') && list(v.sheets,16,sheet) &&
    list(v.methods,500,m => shape(m,'id code version scope specimen condition source conflict') &&
      key(m.id) && text(m.code,128) && text(m.version,128) && pair(m.scope) && pair(m.specimen) &&
      pair(m.condition) && text(m.source,500) && typeof m.conflict === 'boolean') &&
    list(v.samples,200,s => shape(s,'id name processing particleSize batch source sheetId columnId image imageRevision') &&
      key(s.id) && pair(s.name) && pair(s.processing) && text(s.particleSize) && text(s.batch) &&
      text(s.source,500) && optional(s.sheetId) && optional(s.columnId) &&
      (s.image === null && s.imageRevision === null || positive(s.image) && positive(s.imageRevision))) &&
    list(v.references,500,r => shape(r,'sheetId version kind targetId fixed') && key(r.sheetId) &&
      text(r.version,128) && (r.kind === 'document' || r.kind === 'recommendation') &&
      positive(r.targetId) && typeof r.fixed === 'boolean')
}

function distinct(keys:string[]) { return new Set(keys).size === keys.length }
function sameMethod(a:TechnicalMethod,b:TechnicalMethod) {
  return a.code === b.code && a.version === b.version && a.source === b.source &&
    (['scope','specimen','condition'] as const).every(k => a[k].zh === b[k].zh && a[k].en === b[k].en)
}
export type TechnicalKeys = {applications:{id:string}[];grades:{gradeCode:string}[];indicators?:{id:string;legacy:boolean}[]}
export function technicalIssue(draft:TechnicalDraft,options:TechnicalKeys,publish:boolean,
  previous?:TechnicalDraft):string|undefined {
  if (!technicalDraft(draft)) return '请核对技术表字段、标识、字数及表格大小。'
  if (!distinct(draft.sheets.map(s=>s.id)) || !distinct(draft.methods.map(m=>m.id)) ||
      !distinct(draft.samples.map(s=>s.id))) return '表、方法或样品标识重复。'
  const methods = new Map(draft.methods.map(m=>[m.id,m]))
  for (const method of draft.methods) {
    if (!method.code.trim() || !method.source.trim()) return '请登记方法号与出处，未列版次时留空。'
    const prior = previous?.methods.find(m=>m.id===method.id)
    if (prior && !sameMethod(prior,method)) return '已发布的方法请另建版本后更换引用。'
  }
  const columnSets = new Set<string>()
  const activeCells = new Set<string>()
  const unproven = new Set(options.indicators?.filter(i=>i.legacy).map(i=>i.id))
  for (const table of draft.sheets) {
    const name = table.title.zh.trim()
    if (!name || !table.version.trim() || !table.source.trim()) return '请填写表名、版本与出处。'
    if (!table.columns.length || !table.rows.length || !distinct(table.columns.map(c=>c.id)) ||
        !distinct(table.rows.map(r=>r.id))) return name+' 的行列不能为空，标识不能重复。'
    const targets = table.columns.map(c=>JSON.stringify([c.kind,c.target]))
    if (!distinct(targets)) return name+' 重复选择了同一用途或牌号。'
    const scope = JSON.stringify([name,targets.sort()])
    if (table.active && columnSets.has(scope)) return name+' 已有相同适用列的有效表。'
    if (table.active) columnSets.add(scope)
    const prior = previous?.sheets.find(t=>t.id===table.id)
    for (const column of table.columns) {
      const matches = column.kind==='grade' ? options.grades.filter(g=>g.gradeCode===column.target)
        : options.applications.filter(a=>a.id===column.target)
      if (matches.length !== 1) return name+' 的用途或牌号不存在或重复，请重新选择。'
      const old = prior?.columns.find(c=>c.id===column.id)
      if (old && (old.kind!==column.kind || old.target!==column.target)) return name+' 已发布列不能改换归属，请新增列。'
    }
    const ids = new Set(table.columns.map(c=>c.id))
    for (const row of table.rows) {
      const path = name+' · '+row.name.zh
      if (unproven.has(row.id)) return path+' 的原列序尚未核实，不能借用这一行的标识。'
      if (!row.name.zh.trim() || row.cells.length!==ids.size || !distinct(row.cells.map(c=>c.columnId))) {
        return path+' 需要指标名和每一列的原值或空缺原因。'
      }
      const before = prior?.rows.find(r=>r.id===row.id)
      for (const cell of row.cells) {
        if (!ids.has(cell.columnId) || !validTechnicalValue(cell,cell.unit)) return path+' 原文与符号、数值、区间、精度或单位不一致。'
        if (table.active) {
          const column = table.columns.find(c=>c.id===cell.columnId)!
          const key = JSON.stringify([row.id,column.kind,column.target,cell.methodId])
          if (activeCells.has(key)) return path+' 已在相同用途或牌号下登记，请复用原表。'
          activeCells.add(key)
        }
        if ((cell.operator==='missing') !== !!cell.missingReason.trim()) return path+' 请只在缺值时填写空缺原因。'
        const method = methods.get(cell.methodId)
        if (cell.methodId && !method) return path+' 引用的方法不存在。'
        if (publish && table.active && method?.conflict) return path+' 方法依据有冲突，暂缓发布，原公开版保留。'
        const old = before?.cells.find(c=>c.columnId===cell.columnId)
        if (old && old.unit!==cell.unit && prior?.version===table.version) return path+' 单位有变化，请先核对出处并更换表版本。'
      }
    }
  }
  for (const s of draft.samples) {
    if (!s.name.zh.trim() || !s.source.trim()) return '样品需要名称和出处。'
    const table = draft.sheets.find(t=>t.id===s.sheetId)
    if ((s.sheetId && !table) || (s.columnId && !table?.columns.some(c=>c.id===s.columnId))) return '样品所选技术表或适用列已变更。'
  }
  if (!distinct(draft.references.map(r=>JSON.stringify([r.sheetId,r.kind,r.targetId]))) ||
      draft.references.some(r=>!r.version.trim() || !draft.sheets.some(t=>t.id===r.sheetId))) return '请核对引用对象及所用表版本，避免重复登记。'
}
