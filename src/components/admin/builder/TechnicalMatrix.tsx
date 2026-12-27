import React, { useId, useState } from 'react'
import { Plus } from 'lucide-react'
import type { PublicCell, TechnicalCell, TechnicalRow, TechnicalSheet } from '../../../lib/site/materials/technical-contract'
import { projectSheet } from '../../../lib/site/materials/technical-projection'
import { compareCells, parseTechnicalValue, validTechnicalValue } from '../../../lib/site/materials/technical-values'
import { blankText, columnLabel, LocalText, methodLabel, moved } from './TechnicalFields'
import { TechnicalImport } from './TechnicalImport'
import { emptyCell, type SheetFields } from './TechnicalSheetFields'
import { requestKey } from './transport'
import { Dialog, Notice } from './ui'
import a from './management.module.css'
import e from './enterprise.module.css'
import s from './studio.module.css'
import t from './technical.module.css'

const states = {different:'有差异',same:'一致',missing:'未提供',incomparable:'不可直接比较',unlabelled:'缺少名称'}
type Selection = {rowId:string;columnId:string}

function CellEditor({sheet,product,draft,english,disabled,update,row,columnId,close,choose}:SheetFields & {
  row:TechnicalRow;columnId:string;close:()=>void;choose:(next:Selection)=>void
}) {
  const unitsId = useId()
  const [removing,remove] = useState(false)
  const position = sheet.rows.indexOf(row)
  const cell = row.cells.find(item => item.columnId === columnId)
  if (!cell) return <Dialog title="单元格待核" close={close}><Notice tone="warning">表中缺少对应列的记录，请核对来源。</Notice></Dialog>
  const target = cell
  const method = draft.methods.find(item => item.id === target.methodId)
  const units = new Set(draft.sheets.flatMap(table => table.rows.flatMap(item => item.cells.map(c => c.unit))).filter(Boolean))
  const previous = product.live?.sheets.find(table => table.id === sheet.id)
  const original = previous?.rows.find(item => item.id === row.id)?.cells.find(c => c.columnId === columnId)
  const valid = validTechnicalValue(target,target.unit)
  const patch = (values:Partial<TechnicalRow>) => update({rows:sheet.rows.map(item => item === row ? {...row,...values} : item)})
  const edit = (changes:Partial<TechnicalCell>) =>
    patch({cells:row.cells.map(item => item === target ? {...target,...changes} : item)})
  function parse(raw:string,unit:string) {
    const parsed = parseTechnicalValue(raw,unit)
    edit({...parsed,raw,unit,missingReason:parsed && parsed.operator !== 'missing' ? '' : target.missingReason})
  }
  return <Dialog title={sheet.title.zh+' · '+(row.name.zh || '新指标')} close={close}>
    <label>核对列<select value={columnId} onChange={event => choose({rowId:row.id,columnId:event.target.value})}>
      {sheet.columns.map(col => <option key={col.id} value={col.id}>{columnLabel(product,col)}</option>)}
    </select></label>
    <small>行标识　{row.id}<br/>列标识　{columnId}<br/>表来源　{sheet.source || '未登记'}</small>
    <fieldset className={s.stack} disabled={disabled}>
      <LocalText label="指标" value={row.name} english={english} change={name => patch({name})}/>
      <label className={a.switch}><input type="checkbox" checked={row.summary}
        onChange={event => patch({summary:event.target.checked})}/>摘要引用这一行</label>
      <div className={e.fields}>
        <label>原文（含符号）<input value={cell.raw} maxLength={256} spellCheck={false}
          aria-invalid={!valid} onChange={event => parse(event.target.value,target.unit)}/></label>
        <label>原单位<input list={unitsId} maxLength={64} value={cell.unit} placeholder="未注明请留空"
          onChange={event => parse(target.raw,event.target.value)}/></label>
        <datalist id={unitsId}>{Array.from(units,unit => <option key={unit} value={unit}/>)}</datalist>
      </div>
      {!valid ? <Notice tone="warning">请核对原文、符号、区间两端及单位。当前内容不能保存。</Notice> :
        cell.operator === 'missing' ? <label>空缺原因<input maxLength={256} value={cell.missingReason}
          onChange={event => edit({missingReason:event.target.value})}/></label> :
        cell.operator === 'text' ? <small>保留文字原值，不作数值比较。</small> :
        <small>符号　{cell.operator === 'range' ? '区间' : cell.operator || '未标'}
         　{cell.upper ? '下限 '+cell.lower+'　上限 '+cell.upper : '数值 '+cell.lower}　小数位　{cell.precision}</small>}
      {original && <small>已发布原值　{original.raw || '未提供'}　{original.unit}</small>}
      {original && previous?.version === sheet.version && original.unit !== cell.unit &&
        <Notice tone="warning">单位已更改，请核对来源并在“用途、牌号与样品”更新表版本。</Notice>}
      <label>检测方法与条件<select value={cell.methodId} onChange={event => edit({methodId:event.target.value})}>
        <option value="">未注明，不能直接比较</option>
        {cell.methodId && !method && <option disabled value={cell.methodId}>原方法不可用</option>}
        {draft.methods.map(item => <option key={item.id} value={item.id}>{methodLabel(item)} · {item.id}</option>)}
      </select></label>
      {method && <small>适用范围　{method.scope.zh || '未列'}<br/>试样　{method.specimen.zh || '未列'}
        <br/>试验条件　{method.condition.zh || '未列'}<br/>方法依据　{method.source || '未登记'}</small>}
      <label className={a.switch}><input type="checkbox" checked={cell.pending}
        onChange={event => edit({pending:event.target.checked})}/>保留原值并标记待核</label>
      <div className={s.row}>
        <button type="button" disabled={!position} onClick={() => update({rows:moved(sheet.rows,position,-1)})}>上移指标</button>
        <button type="button" disabled={position+1 === sheet.rows.length} onClick={() => update({rows:moved(sheet.rows,position,1)})}>下移指标</button>
        <button type="button" className={s.danger} onClick={() => remove(true)}>移除整行</button>
      </div>
    </fieldset>
    <button type="button" className={s.primary} onClick={close}>返回技术表</button>
    {removing && <Dialog title="移除整行指标" close={() => remove(false)}>
      <p>将一并移除这一行的 {row.cells.length} 格数据。公开版暂时不变。</p>
      <div className={s.row}>
        <button type="button" onClick={() => remove(false)}>保留</button>
        <button type="button" className={s.danger} onClick={() => {
          update({rows:sheet.rows.filter(item => item !== row)});close()
        }}>确认移除</button>
      </div>
    </Dialog>}
  </Dialog>
}

function MatrixCell({cell,open}: {cell?:PublicCell;open:()=>void}) {
  return <button type="button" className={t.cell} onClick={open}>
    {cell ? <>
      <strong>{cell.raw.trim() ? cell.raw : '未提供'}{cell.pending && ' · 待核'}</strong>
      <small>单位　{cell.unit || '未注明'}</small>
      <small>{cell.method || '未列方法'}　{cell.version}</small>
      {cell.condition && <small>{cell.condition}</small>}
    </> : <span>待核对</span>}
  </button>
}

export function TechnicalMatrix(props:SheetFields) {
  const {product,sheet,update,draft,english,disabled} = props
  const [locale,setLocale] = useState<'zh'|'en'>('zh')
  const [first,chooseFirst] = useState(sheet.columns[0]?.id)
  const [second,chooseSecond] = useState(sheet.columns[1]?.id)
  const [different,filter] = useState(false)
  const [selected,choose] = useState<Selection>()
  const [importing,show] = useState(false)
  const [backup,setBackup] = useState<{before:TechnicalSheet;after:TechnicalSheet}>()
  const [indicator,select] = useState('')
  const view = projectSheet(sheet,draft.methods,product,locale)
  const projected = new Map(view.rows.map(row => [row.id,row]))
  const left = sheet.columns.find(c => c.id === first) ?? sheet.columns[0]
  const right = sheet.columns.find(c => c.id === second && c !== left) ?? sheet.columns.find(c => c !== left)
  const labels = new Map(view.columns.map(c => [c.id,c.label]))
  const rows = sheet.rows.map(row => {
    const display = projected.get(row.id)
    const one = display?.cells.find(c => c.columnId === left?.id)
    const two = display?.cells.find(c => c.columnId === right?.id)
    const named = display && left && labels.has(left.id) && (!right || labels.has(right.id))
    const state:keyof typeof states = named ? compareCells(one,two) : 'unlabelled'
    return {row,one,two,label:display?.name,state}
  })
  const diff = rows.filter(row => row.state === 'different')
  const visible = right && different ? diff : rows
  const chosen = sheet.rows.find(row => row.id === selected?.rowId)
  const available = product.indicators.filter(item => !item.legacy && !sheet.rows.some(row => row.id === item.id))
  function add() {
    const original = available.find(item => item.id === indicator)
    if (!left || disabled || sheet.rows.length >= 200) return
    const row = {id:original?.id ?? requestKey(),name:original?.name ?? blankText(),summary:false,cells:sheet.columns.map(emptyCell)}
    update({rows:[...sheet.rows,row]})
    select('');filter(false);choose({rowId:row.id,columnId:left.id})
  }
  const label = (id:string) => labels.get(id) || (locale === 'en' ? '缺英文列名' : '缺列名')
  if (!left) return <Notice>请先在“用途、牌号与样品”选择适用列。</Notice>
  return <section className={s.stack} aria-label="逐格核对">
    <div className={s.split}>
      <div><h3>{view.title || (locale === 'en' ? '缺英文表名' : '新表')} · {sheet.version || '未填版本'}</h3>
        <small>{sheet.active ? '启用' : '停用'}　{sheet.source || '未登记出处'}</small></div>
      {english && <div className={a.tabs} role="group" aria-label="核对语言">
        <button type="button" aria-pressed={locale === 'zh'} onClick={() => setLocale('zh')}>中文</button>
        <button type="button" aria-pressed={locale === 'en'} onClick={() => setLocale('en')}>英文</button>
      </div>}
    </div>
    {!disabled && <div className={s.row}>
      {!!available.length && <select aria-label="指标来源" value={indicator} onChange={event => select(event.target.value)}>
        <option value="">新指标</option>
        {available.map(item => <option key={item.id} value={item.id}>{item.name.zh} · {item.id}</option>)}
      </select>}
      <button type="button" disabled={sheet.rows.length >= 200} onClick={add}><Plus size={16}/>添加指标</button>
      <button type="button" disabled={!sheet.rows.length || !sheet.version.trim()} onClick={() => show(true)}>导入预检</button>
      {backup && sheet.rows === backup.after.rows && <button type="button" onClick={() => {
        update({rows:backup.before.rows});setBackup(undefined)
      }}>撤销本次导入</button>}
    </div>}
    {right && <>
      <div className={e.fields}>
        <label>第一列<select value={left.id} onChange={event => {
          if (event.target.value === right.id) chooseSecond(left.id)
          chooseFirst(event.target.value)
        }}>
          {sheet.columns.map(c => <option key={c.id} value={c.id}>{label(c.id)} · {c.target}</option>)}
        </select></label>
        <label>换一列<select value={right.id} onChange={event => chooseSecond(event.target.value)}>
          {sheet.columns.filter(c => c !== left).map(c => <option key={c.id} value={c.id}>{label(c.id)} · {c.target}</option>)}
        </select></label>
      </div>
      <div className={s.split}>
        <label className={a.switch}><input type="checkbox" checked={different} onChange={event => filter(event.target.checked)}/>只看差异</label>
        <small role="status">共 {rows.length} 项　差异 {diff.length} 项　未提供 {rows.filter(row => row.state === 'missing').length} 项
         　不可直接比较 {rows.filter(row => row.state === 'incomparable').length} 项</small>
      </div>
    </>}
    {rows.some(row => row.state === 'unlabelled') && <Notice tone="warning">
      {locale === 'en' ? '缺少英文指标名或列名。请补齐译文后再核对相应行。' : '请先补齐指标名和列名。'}
      这些行暂不计入差异或缺值。
    </Notice>}
    <small>选择指标格核对原文和方法。中英文共用原值、单位和方法编号。</small>
    {!!visible.length ? <table className={t.matrix}>
      <thead><tr><th scope="col">指标</th><th scope="col">{label(left.id)}</th>{right && <th scope="col">{label(right.id)}</th>}</tr></thead>
      <tbody>{visible.map(({row,label:name,one,two,state}) => <tr key={row.id} data-different={!!right && state === 'different'}>
        <th scope="row">{name || (locale === 'en' ? '缺英文指标名' : '未填写指标')}
          {row.summary && <small>摘要引用</small>}{right && <small>{states[state]}</small>}</th>
        <td><MatrixCell cell={one} open={() => choose({rowId:row.id,columnId:left.id})}/></td>
        {right && <td><MatrixCell cell={two} open={() => choose({rowId:row.id,columnId:right.id})}/></td>}
      </tr>)}</tbody>
    </table> : <Notice>{rows.length ? '当前两列没有可列出的差异。' : '本表尚未登记指标。'}</Notice>}
    {selected && chosen && <CellEditor {...props} row={chosen} columnId={selected.columnId} choose={choose} close={() => choose(undefined)}/>}
    {importing && !disabled && <TechnicalImport sheet={sheet} methods={draft.methods} close={() => show(false)} apply={next => {
      setBackup({before:sheet,after:next});update({rows:next.rows});show(false);filter(false)
    }}/>}
  </section>
}
