import React from 'react'
import type { TechnicalProduct } from '../../../lib/builder/technical-contract'
import type { TechnicalCell, TechnicalDraft, TechnicalMethod, TechnicalSheet } from '../../../lib/site/materials/technical-contract'
import { columnLabel, methodLabel } from './TechnicalFields'
import { referenceLabel } from './TechnicalSheetFields'
import { same } from './merge'
import s from './studio.module.css'

function describe(cell:TechnicalCell|undefined,methods:TechnicalMethod[]) {
  if (!cell) return '未登记'
  const method = methods.find(row => row.id === cell.methodId)
  return [cell.raw.trim() ? cell.raw : '未提供（'+cell.missingReason+'）',cell.unit || '未标单位',
    method ? methodLabel(method) : '未列方法',cell.pending ? '待核' : ''].filter(Boolean).join(' · ')
}

function changes(product:TechnicalProduct,base:TechnicalDraft,next:TechnicalDraft) {
  const items:string[] = []
  function compareTable(sheet:TechnicalSheet,before:TechnicalSheet) {
    const title = sheet.title.zh
    if (sheet.active !== before.active) items.push(title+(sheet.active ? ' · 启用' : ' · 停用'))
    if (!same(sheet.title,before.title) || sheet.source !== before.source || sheet.version !== before.version)
      items.push(title+' · 表名、出处或版本变更，原版本 '+before.version+'，当前版本 '+sheet.version)
    if (!same(sheet.columns,before.columns)) items.push(title+' · 适用列或列顺序变更')
    if (!same(sheet.rows.map(r => r.id),before.rows.map(r => r.id))) items.push(title+' · 指标或行序变更')
    const oldRows = new Map(before.rows.map(row => [row.id,row]))
    const oldColumns = new Map(before.columns.map(col => [col.id,col]))
    const columns = new Map(sheet.columns.map(col => [col.id,col]))
    for (const row of sheet.rows) {
      const label = title+' / '+row.name.zh
      const original = oldRows.get(row.id)
      if (!original) {items.push(label+' · 新增 '+row.cells.length+' 格');continue}
      oldRows.delete(row.id)
      if (!same(row.name,original.name) || row.summary !== original.summary) items.push(label+' · 名称或摘要引用变更')
      const previous = new Map(original.cells.map(cell => [cell.columnId,cell]))
      for (const cell of row.cells) {
        const old = previous.get(cell.columnId)
        previous.delete(cell.columnId)
        if (same(cell,old)) continue
        const column = columns.get(cell.columnId)
        items.push(label+' / '+(column ? columnLabel(product,column) : cell.columnId)+'　原值 '+describe(old,base.methods)+
          '，改为 '+describe(cell,next.methods))
      }
      for (const id of previous.keys()) {
        const column = oldColumns.get(id)
        items.push(label+' · 移除 '+(column ? columnLabel(product,column) : id))
      }
    }
    for (const row of oldRows.values()) items.push(title+' · 移除指标 '+row.name.zh)
  }
  for (const table of next.sheets) {
    const before = base.sheets.find(row => row.id === table.id)
    if (!before) items.push('新增 '+table.title.zh+' · '+table.rows.length+' 行，'+table.columns.length+' 列 · '+(table.active ? '启用' : '停用'))
    else if (!same(table,before)) compareTable(table,before)
  }
  for (const table of base.sheets) if (!next.sheets.some(row => row.id === table.id)) items.push('移除技术表 '+table.title.zh)
  if (!same(base.samples,next.samples)) items.push('样品与批次变更，当前共 '+next.samples.length+' 份')
  if (!same(base.methods,next.methods)) items.push('检测方法或条件变更，当前共 '+next.methods.length+' 个版本')
  if (!same(base.references,next.references)) items.push('推荐与资料引用变更，当前共 '+next.references.length+' 处')
  return items
}

export function TechnicalReview({product,draft,base}:{
  product:TechnicalProduct;draft:TechnicalDraft;base?:TechnicalDraft|null
}) {
  const edits = base ? changes(product,base,draft) : []
  return <div className={s.stack}>
    {base && <div>
      <h3>变更明细</h3>
      {edits.length ? <ul>{edits.map((item,i) => <li key={i}>{item}</li>)}</ul> : <small>技术资料没有变化。</small>}
    </div>}
    <div>
      <h3>已保存版本的影响位置</h3>
      {product.impacts.length ? <ul>{product.impacts.map((item,i) => <li key={i}>{item}</li>)}</ul> :
        <small>暂无可查看的展示引用。</small>}
      {draft !== product.draft && <small>尚未保存的改动未计入以上位置。保存后再核对最新影响。</small>}
    </div>
    <div>
      <h3>当前引用预查 · {draft.references.length} 处</h3>
      {!!draft.references.length && <ul>{draft.references.map((ref,i) =>
        <li key={i}>{draft.sheets.find(row => row.id === ref.sheetId)?.title.zh}　{referenceLabel(ref,draft,product)}</li>)}</ul>}
      <small>引用位置供逐处核对。未展示本次变更指标的位置可能保持原样。</small>
    </div>
  </div>
}
