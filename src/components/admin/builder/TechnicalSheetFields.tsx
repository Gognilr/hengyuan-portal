import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import type { TechnicalProduct } from '../../../lib/builder/technical-contract'
import type { TechnicalCell, TechnicalColumn, TechnicalDraft, TechnicalReference, TechnicalSheet } from '../../../lib/site/materials/technical-contract'
import { blankText, columnLabel, LocalText, moved, type TechnicalFields } from './TechnicalFields'
import { requestKey } from './transport'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import e from './enterprise.module.css'

export const emptyCell = (column:TechnicalColumn):TechnicalCell => ({
  columnId:column.id,raw:'',operator:'missing',lower:'',upper:'',precision:'',unit:'',methodId:'',pending:false,missingReason:'',
})
export type SheetFields = TechnicalFields & {sheet:TechnicalSheet;update:(patch:Partial<TechnicalSheet>)=>void}

export function SheetSelection({draft,change,disabled,current,select}:Pick<TechnicalFields,'draft'|'change'|'disabled'> &
  {current?:TechnicalSheet;select:(id:string)=>void}) {
  function create() {
    const next:TechnicalSheet = {id:requestKey(),title:blankText(),version:'',source:'',active:false,columns:[],rows:[]}
    change({...draft,sheets:[...draft.sheets,next]})
    select(next.id)
  }
  return <div className={s.row}>
    {current ? <select aria-label="技术表与版本" value={current.id} onChange={event => select(event.target.value)}>
      {draft.sheets.map((row,i) => <option key={row.id} value={row.id}>
        {i+1}　{row.title.zh || '新表'} · {row.version || '待填版本'} · {row.active ? '启用' : '停用'}
      </option>)}
    </select> : <small>尚未登记技术表。</small>}
    {!disabled && <button type="button" disabled={draft.sheets.length >= 16} onClick={create}><SymbolIcon name="add"/>新建技术表</button>}
  </div>
}

export function SheetScope({sheet,update,english,draft,change,disabled,product}:SheetFields) {
  const [remove,setRemove] = useState<TechnicalColumn|'sheet'>()
  const {columns,rows} = sheet
  const samples = draft.samples.filter(item => item.sheetId === sheet.id)
  const used = samples.length || draft.references.some(item => item.sheetId === sheet.id)
  const choices = [
    ...product.applications.map(item => ({kind:'application' as const,target:item.id})),
    ...product.grades.map(item => ({kind:'grade' as const,target:item.gradeCode})),
  ].filter(item => !columns.some(column => column.kind === item.kind && column.target === item.target))
  function add(index:number) {
    const choice = choices[index]
    if (!choice) return
    const column = {...choice,id:requestKey()}
    update({columns:[...columns,column],rows:rows.map(row => ({...row,cells:[...row.cells,emptyCell(column)]}))})
  }
  function confirm() {
    if (!remove || disabled) return
    setRemove(undefined)
    if (remove === 'sheet') {
      if (!used) change({...draft,sheets:draft.sheets.filter(row => row.id !== sheet.id)})
    } else if (!samples.some(item => item.columnId === remove.id)) {
      update({columns:columns.filter(col => col.id !== remove.id),
        rows:rows.map(row => ({...row,cells:row.cells.filter(cell => cell.columnId !== remove.id)}))})
    }
  }
  return <>
    <fieldset className={s.stack} disabled={disabled}>
      <LocalText value={sheet.title} label="表名" english={english} change={title => update({title})}/>
      <div className={e.fields}>
        <label>表版本<input value={sheet.version} maxLength={128} onChange={event => update({version:event.target.value})}/></label>
        <label>出处与版次依据<input value={sheet.source} maxLength={500} onChange={event => update({source:event.target.value})}/></label>
      </div>
      <div className={s.split}>
        <label className={a.switch}><input type="checkbox" checked={sheet.active}
          onChange={event => update({active:event.target.checked})}/>发布后启用此表</label>
        <button type="button" className={s.danger} disabled={!!used} onClick={() => setRemove('sheet')}>移除技术表</button>
      </div>
      <small>表标识　{sheet.id}。{used ? '移除前请先处理样品和资料引用。' : ''}</small>
      <label>添加适用列<select value="" disabled={!choices.length || columns.length >= 24} onChange={event => add(Number(event.target.value))}>
        <option disabled value="">{choices.length ? '按产品档案选择用途或牌号' : '暂无其他可选用途或牌号'}</option>
        {choices.map((item,i) => <option key={i} value={i}>{columnLabel(product,{...item,id:''})}</option>)}
      </select></label>
      {columns.map((column,i) => {
        const linked = samples.some(item => item.columnId === column.id)
        return <div key={column.id} className={s.split}>
          <div><strong>{columnLabel(product,column)}</strong><small>列标识　{column.id}{linked ? ' · 已关联样品' : ''}</small></div>
          <div className={s.row}>
            <button type="button" disabled={!i} onClick={() => update({columns:moved(columns,i,-1)})}>前移</button>
            <button type="button" disabled={i === columns.length-1} onClick={() => update({columns:moved(columns,i,1)})}>后移</button>
            <button type="button" disabled={linked} onClick={() => setRemove(column)}>移除列</button>
          </div>
        </div>
      })}
    </fieldset>
    {!columns.length && <Notice>请按用途或牌号添加列，再到“技术指标矩阵”登记指标。若缺少对应选项，请先核对产品档案。</Notice>}
    {remove && <Dialog title={remove === 'sheet' ? '移除技术表' : '移除适用列'} close={() => setRemove(undefined)}>
      <p>将从本次编辑移除 {remove === 'sheet' ? sheet.title.zh || '新表' : columnLabel(product,remove)} 和其中 {rows.length} 行数据。公开版暂时不变。</p>
      <div className={s.row}>
        <button type="button" onClick={() => setRemove(undefined)}>保留</button>
        <button type="button" className={s.danger} onClick={confirm}>确认移除</button>
      </div>
    </Dialog>}
  </>
}

export function referenceLabel(ref:TechnicalReference,draft:TechnicalDraft,product:TechnicalProduct) {
  const table = draft.sheets.find(sheet => sheet.id === ref.sheetId)
  const file = ref.kind === 'document'
  const target = (file ? product.documents : product.recommendations).find(row => row.id === ref.targetId)
  const state = !target?.available ? '失效' : ref.fixed ? '固定版本' :
    table?.version !== ref.version ? '需换版' : '当前版本'
  return [file ? '资料' : '推荐页',target?.name || '原对象不可用','#'+ref.targetId,'版本 '+ref.version,state].join(' · ')
}

export function SheetReferences({product,draft,sheet,change,disabled}:SheetFields) {
  const {references} = draft
  const list = references.filter(ref => ref.sheetId === sheet.id)
  const choices = [
    ...product.documents.map(target => ({kind:'document' as const,target})),
    ...product.recommendations.map(target => ({kind:'recommendation' as const,target})),
  ].filter(item => item.target.available && !list.some(r => r.kind === item.kind && r.targetId === item.target.id))
  function add(index:number) {
    const item = choices[index]
    if (!item || !sheet.version.trim()) return
    change({...draft,references:[...references,{sheetId:sheet.id,version:sheet.version,
      targetId:item.target.id,kind:item.kind,fixed:false}]})
  }
  const update = (ref:TechnicalReference,patch:Partial<TechnicalReference>) =>
    change({...draft,references:references.map(item => item === ref ? {...item,...patch} : item)})
  return <fieldset className={s.stack} disabled={disabled}>
    <h3>推荐与资料引用 · {list.length} 处</h3>
    <label>登记当前表版本<select value="" disabled={!choices.length || !sheet.version.trim() || references.length >= 500}
      onChange={event => add(Number(event.target.value))}>
      <option value="" disabled>{!sheet.version.trim() ? '请先填写表版本' : choices.length ? '选择本站引用位置' : '暂无其他可用位置'}</option>
      {choices.map(({kind,target},i) => <option key={i} value={i}>
        {kind === 'document' ? '资料' : '推荐页'} · {target.name} · #{target.id}
      </option>)}
    </select></label>
    {list.map(ref => <div className={s.split} key={ref.kind+ref.targetId}>
      <span>{referenceLabel(ref,draft,product)}</span>
      <div className={s.row}>
        <label className={a.switch}><input type="checkbox" checked={ref.fixed}
          onChange={event => update(ref,{fixed:event.target.checked})}/>固定此版</label>
        {!ref.fixed && ref.version !== sheet.version && <button type="button" disabled={!sheet.version.trim()}
          onClick={() => update(ref,{version:sheet.version})}>换成当前版</button>}
        <button type="button" onClick={() => change({...draft,references:references.filter(row => row !== ref)})}>解除引用</button>
      </div>
    </div>)}
  </fieldset>
}
