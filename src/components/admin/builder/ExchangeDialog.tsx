'use client'

import React, { useState } from 'react'
import { hasAsciiControl } from '../../../lib/ascii-controls'
import {
  exchangeActions, exchangeFields, exchangeRowStates, type ExchangeBatch, type ExchangeCommand, type ExchangeConnection,
  type ExchangeField, type ExchangeReceipt, type ExchangeRow, type ExchangeView,
} from '../../../lib/builder/exchange-contract'
import { TransferDialog, type TransferProps } from './TransferDialog'
import { exchangeReceipt, stamp } from './transfer-view'
import { Notice, useLeaveWarning } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

export type ExchangeProps = TransferProps & {
  view:ExchangeView; receipt?:ExchangeReceipt; connectionId?:string; batchId?:string
  reload:(connectionId?:string,batchId?:string,receipt?:ExchangeReceipt) => void
}
type Props = ExchangeProps & { close:() => void; refresh:() => void }
const fields = Object.keys(exchangeFields) as ExchangeField[]
const label = (value:string,source=false) => /^[\p{Script=Han}A-Za-z0-9_. -]+$/u.test(value) &&
  (source || !value.includes(' ')) && !hasAsciiControl(value)
function localDate(input:string) {
  const date = new Date(input)
  return Number.isFinite(date.getTime()) && date.getFullYear() <= 9999 ? date.toISOString() : ''
}
function applyReceipt(props:Props,body:unknown,command:ExchangeCommand) {
  if (!exchangeReceipt(body,props.view,command)) return false
  props.reload(body.connectionId,'batchId' in command ? command.batchId : undefined,body)
  return true
}

export function ConfigureConnection(props:Props) {
  const {view} = props
  const [source,setSource] = useState('')
  const [pageId,setPageId] = useState('')
  const [columns,setColumns] = useState<Partial<Record<ExchangeField,string>>>({})
  const [hours,setHours] = useState('')
  const [until,setUntil] = useState('')
  const mappings = fields.flatMap(field => {
    const column = columns[field]?.trim()
    return column ? [{column,field}] : []
  })
  const intervalHours = Number(hours)
  const validUntil = localDate(until)
  const duplicate = new Set(mappings.map(row => row.column)).size !== mappings.length
  const invalidName = source && !label(source.trim(),true) || mappings.some(row => !label(row.column))
  const invalidFrequency = !Number.isInteger(intervalHours) || intervalHours < 1 || intervalHours > 8760
  const expired = !validUntil || validUntil <= view.asOf
  const ready = !view.blocked && view.pages.some(page => page.pageId === pageId) && source.trim() &&
    !invalidName && mappings.length && !duplicate && !invalidFrequency && !expired
  useLeaveWarning(!!(source || pageId || hours || until || mappings.length))
  return <TransferDialog<ExchangeCommand> {...props} kind="exchange" title="配置本地连接" version={view.version}
    choices={[{label:exchangeActions.configure,command:ready ?
      {action:'configure',source:source.trim(),pageId,mappings,intervalHours,validUntil} : undefined}]}
    receive={(body,command) => applyReceipt(props,body,command)}>
    <p>手动录入来源数据，逐行核对后写入中文草稿。不连接外部系统，不会自动发布。</p>
    <label>权威来源名称<input maxLength={48} value={source} onChange={e => setSource(e.target.value)} />
      <small>只填来源名称，不填写接口地址、密钥或个人信息。</small></label>
    <label>本站中文页面<select value={pageId} onChange={e => setPageId(e.target.value)}>
      <option value="">请选择有权编辑的页面</option>
      {view.pages.map(page => <option key={page.pageId} value={page.pageId}>{page.title} · 编号 {page.pageId}</option>)}
    </select></label>
    <div className={s.stack}>
      <strong>来源列与页面字段</strong>
      <small>至少填一项，其余留空。每个字段只接受一个权威来源。</small>
      {fields.map(field => <label key={field}>{exchangeFields[field]}对应的来源列
        <input value={columns[field] ?? ''} maxLength={64} onChange={e => setColumns({...columns,[field]:e.target.value})} />
      </label>)}
      {invalidName && <Notice tone="warning">请用中英文、数字、点、短横线或下划线填写，列名不能含空格。</Notice>}
      {duplicate && <Notice tone="warning">同一来源列只能填写一次。</Notice>}
    </div>
    <label>更新间隔（小时）<input type="number" min={1} max={8760} step={1} value={hours}
      aria-invalid={!!hours && invalidFrequency} onChange={e => setHours(e.target.value)} />
      <small>填写 1 至 8760 的整数。超过此间隔需提供新批次，不自动拉取。</small></label>
    <label>授权截止时间（本机时间）<input type="datetime-local" value={until} aria-invalid={!!until && expired}
      onChange={e => setUntil(e.target.value)} /></label>
    {until && expired && <Notice tone="warning">请选未来的授权截止时间。</Notice>}
    <small>断联或授权失效时停止接收。人工改过同一字段时，须另行核对差异。</small>
  </TransferDialog>
}

export function RowValues({row}:{row:ExchangeRow}) {
  return <div className={a.summary}>
    <strong>{exchangeFields[row.field]} · {exchangeRowStates[row.state]}</strong>
    <small>来源列　{row.column}</small>
    <p>上次核对值　{row.baseline || '（空）'}</p>
    <p>本站当前值　{row.current || '（空）'}</p>
    <p>来源值　{row.value || '（空）'}</p>
    <small>{row.reason}</small>
  </div>
}

export function BatchInput(props:Props & {connection:ExchangeConnection}) {
  const {view,connection} = props
  const [batchId,setBatchId] = useState('')
  const [date,setDate] = useState('')
  const [rows,setRows] = useState(() => connection.mappings.map(({column}) => ({column,value:'',selected:true})))
  const [preview,setPreview] = useState<{batch:ExchangeBatch;message:string}>()
  const updatedAt = localDate(date)
  const selected = rows.filter(row => row.selected).map(({column,value}) => ({column,value}))
  const invalid = selected.some(row => hasAsciiControl(row.value) || Array.from(row.value).length > 1200)
  const ready = label(batchId.trim()) && updatedAt && selected.length && !invalid
  useLeaveWarning(!!(date || batchId || rows.some(row => row.value)))
  function update(index:number,change:Partial<Pick<typeof rows[number],'value'|'selected'>>) {
    setPreview(undefined)
    setRows(rows.map((row,i) => i === index ? {...row,...change} : row))
  }
  const choices = (['preview','receive'] as const).filter(action => connection.actions.includes(action))
  return <TransferDialog<ExchangeCommand> {...props} kind="exchange" title="核对来源数据" version={view.version}
    choices={choices.map(action => ({label:exchangeActions[action],command:ready ? {
      action,connectionId:connection.connectionId,batchId:batchId.trim(),updatedAt,rows:selected,
    } : undefined}))}
    receive={(body,command) => {
      if (command.action !== 'preview') return applyReceipt(props,body,command)
      if (!exchangeReceipt(body,view,command) || !body.preview) return false
      setPreview({batch:body.preview,message:body.message})
      return true
    }}>
    <p>{connection.source} · 只录入可供本站展示的单行文本，不填来件、内部资料或凭据。</p>
    <label>批次编号<input value={batchId} maxLength={64} aria-invalid={!!batchId && !label(batchId.trim())}
      onChange={e => { setPreview(undefined); setBatchId(e.target.value) }} />
      <small>使用中英文、数字、点、短横线或下划线。重送同一批数据时保留原编号和更新时间。</small></label>
    <label>来源更新时间（本机时间）<input type="datetime-local" step={1} value={date}
      onChange={e => { setPreview(undefined); setDate(e.target.value) }} />
      <small>不能晚于当前时间。有效间隔为 {connection.intervalHours} 小时。</small></label>
    {rows.map(({column,value,selected},i) => <div key={column}>
      <label className={s.check}><input type="checkbox" checked={selected}
        onChange={e => update(i,{selected:e.target.checked})} />{column} · {exchangeFields[connection.mappings[i].field]}</label>
      {selected && <input aria-label={column + '的来源值'} value={value} onChange={e => update(i,{value:e.target.value})} />}
    </div>)}
    {invalid && <Notice tone="warning">每列最多 1200 字，不能包含控制字符。</Notice>}
    {!selected.length && <small>请至少选择一列。</small>}
    {preview ? <>
      <strong>试映射结果</strong>
      <small>{preview.message}</small>
      {preview.batch.rows.map(row => <RowValues row={row} key={row.column} />)}
    </> : <small>试映射只读。送入待核会记录本批数据，不会改动草稿或公开版。</small>}
  </TransferDialog>
}

export type ExchangeDecision = {
  command:Exclude<ExchangeCommand,{action:'configure'|'preview'|'receive'}>
  connection:ExchangeConnection; batch?:ExchangeBatch; row?:ExchangeRow
}
const impacts = {
  replay:'只重新核对未决行，已处理的内容保持原样。重放不会直接改动草稿。',
  accept:'仅把这一行采纳到中文草稿。公开版仍须按原流程审核发布。',
  resolve:'本站字段已被修改。确认后来源值会替换当前中文草稿的这一字段，公开版不变。',
  keep:'结束本行核对，保留当前本站值，不改动草稿。',
  offline:'登记来源不可用，停止接收和采纳。确认来源可用后再登记恢复。',
  online:'已确认来源恢复后才可继续接收，过期数据仍须重新提供。',
  pause:'暂停本地接收与采纳，已登记的批次保留。',
  resume:'恢复本地连接，仍须逐批核对来源时间与授权。',
  revoke:'撤销后本连接停止接收，原批次保留。再次使用须重新配置和授权。',
}
export function ConfirmExchange(props:Props & ExchangeDecision) {
  const {command,connection,batch,row} = props
  const title = command.action === 'replay' ? row ? '重放本行' : '重放本批' : exchangeActions[command.action]
  return <TransferDialog<ExchangeCommand> {...props} kind="exchange" title={title} version={props.view.version}
    choices={[{label:command.action === 'resolve' ? exchangeActions.resolve : '确认' + title,command}]}
    receive={(body,attempt) => applyReceipt(props,body,attempt)}>
    <p>{connection.source} · {props.view.pages.find(page => page.pageId === connection.pageId)?.title}</p>
    {batch && <small>批次 {batch.batchId} · 来源更新于 {stamp(batch.updatedAt)}</small>}
    {row && <RowValues row={row} />}
    <Notice tone={command.action === 'resolve' || command.action === 'revoke' ? 'warning' : 'info'}>
      {impacts[command.action]}
    </Notice>
  </TransferDialog>
}
