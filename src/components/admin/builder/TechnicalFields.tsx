import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import type { TechnicalProduct } from '../../../lib/builder/technical-contract'
import type { TechnicalColumn, TechnicalDraft, TechnicalMethod, TechnicalSample, TechnicalSheet,
  TechnicalText } from '../../../lib/site/materials/technical-contract'
import type { BuilderAccess, SiteContext } from './contracts'
import { ImageLibrary } from './ImageLibrary'
import { requestKey } from './transport'
import { Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import e from './enterprise.module.css'

export type TechnicalFields = {
  product:TechnicalProduct; draft:TechnicalDraft; change:(next:TechnicalDraft)=>void
  disabled:boolean; english:boolean
}
export const blankText = ():TechnicalText => ({zh:'',en:''})
export function LocalText({value,label,english,change}:{
  value:TechnicalText;label:string;english:boolean;change:(next:TechnicalText)=>void
}) {
  return <div className={e.fields}>
    <label>{label} · 中文<input maxLength={500} value={value.zh} onChange={event => change({...value,zh:event.target.value})}/></label>
    {english && <label>{label} · 英文<input maxLength={500} value={value.en} onChange={event => change({...value,en:event.target.value})}/></label>}
  </div>
}

export function columnLabel(product:TechnicalProduct,column:TechnicalColumn) {
  if (column.kind === 'application') {
    const item = product.applications.find(row => row.id === column.target)
    return '用途 · '+(item?.label.zh || '待核')+' · '+column.target
  }
  const grade = product.grades.find(row => row.gradeCode === column.target)
  return '牌号 · '+column.target+(grade?.gradeTag.zh ? ' · '+grade.gradeTag.zh : '')
}

export function moved<T>(list:T[],index:number,step:number) {
  const copy = [...list]
  const [item] = copy.splice(index,1)
  copy.splice(index+step,0,item)
  return copy
}

export function SampleFields({product,draft,change,disabled,english,site,request,session,basis}:TechnicalFields &
  BuilderAccess & {site:SiteContext; basis:number}) {
  const [picker,select] = useState<string>()
  const [expanded,expand] = useState<string>()
  const {samples,sheets} = draft
  const selected = samples.find(row => row.id === picker)
  const update = (id:string,patch:Partial<TechnicalSample>) =>
    change({...draft,samples:samples.map(row => row.id === id ? {...row,...patch} : row)})
  const available = sheets.flatMap(sheet => {
    const title = (sheet.title.zh || '新表')+' · '+(sheet.version || '待填版本')
    return [
      {key:JSON.stringify([sheet.id,'']),label:title+' · 整表',sheetId:sheet.id,columnId:''},
      ...sheet.columns.map(column => ({key:JSON.stringify([sheet.id,column.id]),label:title+' · '+columnLabel(product,column),
        sheetId:sheet.id,columnId:column.id})),
    ]
  })
  return <>
    <fieldset className={s.stack} disabled={disabled}>
      <div className={s.split}>
        <h3>样品与批次</h3>
        <button type="button" disabled={samples.length >= 200} onClick={() => {
          const id = requestKey()
          change({...draft,samples:[...samples,{id,name:blankText(),processing:blankText(),particleSize:'',
            batch:'',source:'',sheetId:'',columnId:'',image:null,imageRevision:null}]})
          expand(id)
        }}><SymbolIcon name="add"/>登记样品</button>
      </div>
      <small>粒度照录原文，未标单位请保留原样。试验条件在检测方法中维护。批次记录仅供内部核对。</small>
      {samples.length > 0 && <small>首页按顺序选用当前语言首个可公开的样品。若各粒度单独建档，请在产品档案设置首页精选顺序。</small>}
      {samples.map((item, index) => {
        const key = item.sheetId || item.columnId ? JSON.stringify([item.sheetId,item.columnId]) : ''
        return <details key={item.id} className={s.group} open={expanded === item.id} onToggle={event => {
          if (event.currentTarget.open) expand(item.id)
          else expand(id => id === item.id ? undefined : id)
        }}>
          <summary>{index === 0 && '首选 · '}{item.name.zh || '新样品'}　{item.processing.zh}　{item.particleSize}</summary>
          <div className={s.stack}>
            {samples.length > 1 && <div className={s.row}>
              <button type="button" disabled={!index}
                onClick={() => change({...draft,samples:[item,...samples.filter(row => row.id !== item.id)]})}>设为首选样品</button>
              <button type="button" disabled={!index}
                onClick={() => change({...draft,samples:moved(samples,index,-1)})}>上移</button>
              <button type="button" disabled={index === samples.length - 1}
                onClick={() => change({...draft,samples:moved(samples,index,1)})}>下移</button>
            </div>}
            <small>样品标识　{item.id}</small>
            <LocalText label="样品名称" value={item.name} english={english} change={name => update(item.id,{name})}/>
            <LocalText label="加工状态" value={item.processing} english={english} change={processing => update(item.id,{processing})}/>
            <div className={e.fields}>
              <label>粒度原文<input maxLength={256} value={item.particleSize} onChange={event => update(item.id,{particleSize:event.target.value})}/></label>
              <label>批次或报告编号<input maxLength={256} value={item.batch} onChange={event => update(item.id,{batch:event.target.value})}/></label>
              <label>原图与样品出处<input maxLength={500} value={item.source} onChange={event => update(item.id,{source:event.target.value})}/></label>
              <label>适用表与列<select value={key} onChange={event => {
                const target = available.find(row => row.key === event.target.value)
                update(item.id,{sheetId:target?.sheetId ?? '',columnId:target?.columnId ?? ''})
              }}>
                <option value="">未关联</option>
                {key && !available.some(row => row.key === key) && <option value={key} disabled>原关联已失效</option>}
                {available.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}
              </select></label>
            </div>
            <div className={s.split}>
              <div className={s.row}>
                <span>{item.image ? '原图 #'+item.image+' · 版本 '+item.imageRevision : '未选择原图'}</span>
                <button type="button" onClick={() => select(item.id)}>{item.image ? '更换原图' : '选择原图'}</button>
                {item.image && <button type="button" onClick={() => update(item.id,{image:null,imageRevision:null})}>移除原图</button>}
              </div>
              <button type="button" className={s.danger}
                onClick={() => change({...draft,samples:samples.filter(row => row.id !== item.id)})}>移除样品</button>
            </div>
          </div>
        </details>
      })}
    </fieldset>
    {selected && !disabled && <ImageLibrary {...{site,session,request,basis}} locale="zh" pageTitle={product.name}
      positionLabel={(selected.name.zh || '新样品')+' · 原图'} shared figure={false} current={selected.image}
      position={selected.image ? 'default' : 'insert'} close={() => select(undefined)}
      apply={({id,revision}) => {update(selected.id,{image:id,imageRevision:revision});select(undefined)}}/>}
  </>
}

export function methodLabel(method:TechnicalMethod) {
  return (method.code || '新方法')+' · '+(method.version.trim() || '未注明版次')+(method.conflict ? ' · 依据冲突' : '')
}

function usage(sheets:TechnicalSheet[],product:TechnicalProduct,method?:TechnicalMethod) {
  const locations:string[] = []
  const units = new Map<string,string[]>()
  for (const sheet of sheets) {
    const columns = new Map(sheet.columns.map(column => [column.id,columnLabel(product,column)]))
    for (const row of sheet.rows) for (const cell of row.cells) {
      const location = [sheet.title.zh || '新表',row.name.zh || '新指标',columns.get(cell.columnId) || '原列待核'].join(' / ')
      if (cell.methodId === method?.id) locations.push(location)
      if (!cell.unit) continue
      const items = units.get(cell.unit) ?? []
      items.push(location)
      units.set(cell.unit,items)
    }
  }
  return {locations,units}
}

export function MethodFields({product,draft,change,disabled,english}:TechnicalFields) {
  const {methods,sheets} = draft
  const [selected,select] = useState('')
  const method = methods.find(row => row.id === selected) ?? methods[0]
  const locked = product.live?.methods.some(row => row.id === method?.id)
  const {locations,units} = usage(sheets,product,method)
  function create(from?:TechnicalMethod) {
    const next = {id:requestKey(),code:from?.code ?? '',version:'',source:'',scope:from?.scope ?? blankText(),
      specimen:from?.specimen ?? blankText(),condition:from?.condition ?? blankText(),conflict:false}
    change({...draft,methods:[...methods,next]})
    select(next.id)
  }
  const update = (patch:Partial<TechnicalMethod>) =>
    change({...draft,methods:methods.map(row => row.id === method.id ? {...row,...patch} : row)})
  return <div className={s.stack}>
    <div className={s.row}>
      {method && <select aria-label="检测方法与版本" value={method.id} onChange={event => select(event.target.value)}>
        {methods.map(row => <option key={row.id} value={row.id}>{methodLabel(row)} · {row.id}</option>)}
      </select>}
      {!disabled && <button type="button" disabled={methods.length >= 500} onClick={() => create()}><SymbolIcon name="add"/>登记方法</button>}
      {method && !disabled && <button type="button" disabled={methods.length >= 500} onClick={() => create(method)}>另建版本</button>}
    </div>
    {method ? <>
      <small>方法标识　{method.id}。标准未注明版次时留空。另建版本后，请在对应指标格选择新版。</small>
      {locked && <Notice>已发布的方法保留原版，变更请另建版本。</Notice>}
      <fieldset className={s.stack} disabled={disabled || locked}>
        <div className={e.fields}>
          <label>方法号<input maxLength={128} value={method.code} onChange={event => update({code:event.target.value})}/></label>
          <label>标准版次<input maxLength={128} value={method.version} onChange={event => update({version:event.target.value})}/></label>
        </div>
        <LocalText value={method.scope} label="适用范围" english={english} change={scope => update({scope})}/>
        <LocalText value={method.specimen} label="试样" english={english} change={specimen => update({specimen})}/>
        <LocalText value={method.condition} label="试验条件" english={english} change={condition => update({condition})}/>
        <label>核对依据<input maxLength={500} value={method.source} onChange={event => update({source:event.target.value})}/></label>
      </fieldset>
      <label className={a.switch}><input type="checkbox" checked={method.conflict} disabled={disabled}
        onChange={event => update({conflict:event.target.checked})}/>依据冲突，挂起使用</label>
      {method.conflict && <Notice tone="warning">引用此方法的启用表不能发布，已生效版本继续保留。</Notice>}
      <div className={s.split}>
        <h3>当前引用 · {locations.length} 格</h3>
        {!disabled && !locked && !locations.length && <button type="button" className={s.danger}
          onClick={() => change({...draft,methods:methods.filter(row => row.id !== method.id)})}>移除未使用的方法</button>}
      </div>
      {!!locations.length && <ul>{locations.map((label,i) => <li key={i}>{label}</li>)}</ul>}
    </> : <small>尚未登记检测方法。</small>}
    <h3>本档案单位</h3>
    <small>在指标格按原文维护。已有数值更换单位前需另填表版本，不能直接换算。</small>
    {Array.from(units,([unit,items]) => <details className={s.group} key={unit}>
      <summary>{unit} · {items.length} 格</summary>
      <ul>{items.map((label,i) => <li key={i}>{label}</li>)}</ul>
    </details>)}
  </div>
}
