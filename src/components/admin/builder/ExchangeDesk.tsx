'use client'

import React, { useEffect, useState } from 'react'
import {
  exchangeActions, exchangeFields, exchangeStates, type ExchangeConnection, type ExchangeView,
} from '../../../lib/builder/exchange-contract'
import { BatchInput, ConfigureConnection, ConfirmExchange, RowValues, type ExchangeDecision, type ExchangeProps } from './ExchangeDialog'
import { TransferFrame } from './TransferDialog'
import { stamp } from './transfer-view'
import { NoAccess, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

// The server computes all grants and freshness. Stop using its snapshot when
// an authorization or a batch reaches a time boundary while the desk is open.
function useSnapshotExpiry(view:ExchangeView) {
  const [expired,setExpired] = useState(false)
  useEffect(() => {
    const start = Date.parse(view.asOf)
    let deadline = Infinity
    for (const connection of view.connections) {
      if (['active','paused','offline'].includes(connection.state)) {
        deadline = Math.min(deadline,Date.parse(connection.validUntil))
      }
      if (connection.state !== 'active') continue
      for (const batch of connection.batches) {
        const expires = Date.parse(batch.updatedAt) + connection.intervalHours * 3600000
        if (expires > start) deadline = Math.min(deadline,expires)
      }
    }
    if (!Number.isFinite(deadline)) return
    const end = Date.now() + deadline - start
    let timer:ReturnType<typeof setTimeout>
    function schedule() {
      const remaining = end - Date.now()
      if (remaining <= 0) setExpired(true)
      else timer = setTimeout(schedule,Math.min(remaining,2147483647))
    }
    schedule()
    return () => clearTimeout(timer)
  },[view])
  return expired
}

function ConnectionSummary({connection,view,expired,openBatch,decide}:{
  connection:ExchangeConnection; view:ExchangeView; expired:boolean
  openBatch:() => void; decide:(change:ExchangeDecision) => void
}) {
  const page = view.pages.find(row => row.pageId === connection.pageId)
  const ready = !view.blocked && !expired
  return <aside className={a.panel}>
    <header className={a.head}><h2>操作影响</h2><small>连接编号 {connection.connectionId}</small></header>
    <div className={a.body}>
      <div className={a.summary}>
        <strong>{connection.source} · {expired ? '待重新读取' : exchangeStates[connection.state]}</strong>
        <small>负责人编号 {connection.ownerId} · {page?.title} · 中文草稿第 {page?.revision} 版</small>
      </div>
      <div><h3>权威来源与对应字段</h3>
        {connection.mappings.map(row => <p key={row.field}>{row.column}　对应　{exchangeFields[row.field]}</p>)}
      </div>
      <div>
        <strong>手动接收 · 每 {connection.intervalHours} 小时更新</strong>
        <small>授权至 {stamp(connection.validUntil)}</small>
        <small>{connection.lastUpdatedAt ? '来源最近更新于 ' + stamp(connection.lastUpdatedAt) : '尚未收到来源数据'}</small>
      </div>
      {!expired && <Notice tone={connection.fresh ? 'info' : 'warning'}>{connection.next}</Notice>}
      {ready && <div className={s.row}>
        {(connection.actions.includes('preview') || connection.actions.includes('receive')) &&
          <button type="button" className={s.primary} onClick={openBatch}>试映射与接收</button>}
        {connection.actions.map(action => action !== 'preview' && action !== 'receive' &&
          <button type="button" key={action} onClick={() => decide({connection,command:{action,connectionId:connection.connectionId}})}>
            {exchangeActions[action]}</button>)}
      </div>}
      <small>逐行核对后才能改中文草稿。断联时暂停接收与采纳，恢复后继续核对。</small>
    </div>
  </aside>
}

export function ExchangeDesk(props:ExchangeProps) {
  const {site,view,reload,receipt} = props
  const [panel,setPanel] = useState<'connections'|'batches'>(props.batchId ? 'batches' : 'connections')
  const [selected,setSelected] = useState(props.connectionId)
  const [batchId,setBatchId] = useState(props.batchId)
  const [dialog,setDialog] = useState<'configure'|'input'|ExchangeDecision>()
  const expired = useSnapshotExpiry(view)
  const connection = view.connections.find(item => item.connectionId === selected) ?? view.connections[0]
  const batch = connection?.batches.find(item => item.batchId === batchId) ?? connection?.batches[0]
  const refresh = () => reload(connection?.connectionId,panel === 'batches' ? batch?.batchId : undefined)
  const controls = {...props,refresh,close:() => setDialog(undefined)}
  if (!site.permissions.exchange || site.id !== view.siteId || site.revision !== view.revision ||
      (receipt && receipt.siteId !== site.id)) return <NoAccess />
  const current = receipt && receipt.version === view.version && view.connections.some(row => row.connectionId === receipt.connectionId)
  const enabled = !view.blocked && !expired
  function select(id:string) {
    setSelected(id)
    setBatchId(undefined)
  }
  return <TransferFrame {...props} kind="exchange" refresh={refresh} tabs={<>
    <button type="button" aria-pressed={panel === 'connections'} onClick={() => setPanel('connections')}>本地连接</button>
    <button type="button" aria-pressed={panel === 'batches'} disabled={!connection}
      onClick={() => setPanel('batches')}>同步批次与差异</button>
  </>}>
    <small>仅在本机手动交换 · 数据截至 {stamp(view.asOf)} · 不连接外部系统，不自动发布</small>
    {receipt && <Notice tone={current ? 'info' : 'warning'}>
      {receipt.eventId && '回执 ' + receipt.eventId + ' · '}
      {current ? receipt.message : '连接或批次已有变化，请以最新读取的状态为准。'}
    </Notice>}
    {view.blocked && <Notice tone="warning">本站已暂停交换。恢复后请重新核对授权。</Notice>}
    {expired && <Notice tone="warning">授权或数据时效已变化，请重新读取后核对。
      <button type="button" onClick={refresh}>重新读取</button>
    </Notice>}
    <div className={a.layout}>
      {panel === 'connections' ? <section className={a.panel}>
        <header className={a.head}><h2>本地连接</h2>
          {enabled && !!view.pages.length && <button type="button" className={s.primary}
            onClick={() => setDialog('configure')}>配置本地连接</button>}
        </header>
        {view.connections.length ? <>
          <div className={a.labels}><span>权威来源</span><span>中文页面与最近更新</span><span>状态</span></div>
          {view.connections.map(item => <div key={item.connectionId} className={a.module} data-selected={connection === item}>
            <button type="button" aria-pressed={connection === item} onClick={() => select(item.connectionId)}>{item.source}</button>
            <span>{view.pages.find(page => page.pageId === item.pageId)?.title}
              <small>{item.lastUpdatedAt ? stamp(item.lastUpdatedAt) : '暂无数据'}</small>
            </span>
            <strong>{expired ? '待重新读取' : exchangeStates[item.state]}</strong>
          </div>)}
          <div className={a.body}><button type="button" onClick={() => setPanel('batches')}>查看所选连接的批次与差异</button></div>
        </> : <div className={a.body}>{view.pages.length ? '暂无连接。请先指定来源和对应字段。' :
          '当前没有可交换的页面，请核对本站中文页面编辑权限。'}</div>}
      </section> : connection && <section className={a.panel}>
        <header className={a.head}><h2>同步批次与差异</h2>
          <select aria-label="选择连接" value={connection.connectionId} onChange={e => select(e.target.value)}>
            {view.connections.map(item => <option key={item.connectionId} value={item.connectionId}>
              {item.source} · 编号 {item.connectionId}</option>)}
          </select>
        </header>
        <div className={a.body}>
          {!batch ? <p>暂无批次。请先试映射并送入待核。</p> : <>
            <label>批次编号与来源更新时间<select value={batch.batchId} onChange={e => setBatchId(e.target.value)}>
              {connection.batches.map(item => <option key={item.batchId} value={item.batchId}>
                {item.batchId} · {stamp(item.updatedAt)}</option>)}
            </select></label>
            {batch.canReplay && enabled && <button type="button" onClick={() => setDialog({connection,batch,
              command:{action:'replay',connectionId:connection.connectionId,batchId:batch.batchId}})}>重放本批未决行</button>}
            {batch.rows.map(row => <div key={row.column} className={s.stack}>
              <RowValues row={row} />
              <div className={s.row}><small>已处理 {row.attempts} 次</small>
                {enabled && row.actions.map(action => <button type="button" key={action}
                  onClick={() => setDialog({connection,batch,row,command:{action,connectionId:connection.connectionId,
                    batchId:batch.batchId,column:row.column}})}>{action === 'replay' ? '重放本行' : exchangeActions[action]}</button>)}
              </div>
            </div>)}
          </>}
        </div>
      </section>}
      {connection ? <ConnectionSummary view={view} connection={connection} expired={expired}
        openBatch={() => setDialog('input')} decide={setDialog} /> :
        <aside className={a.panel}>
          <header className={a.head}><h2>操作影响</h2></header>
          <div className={a.body}>同一字段只指定一个权威来源。手工修改和来源更新有差异时，由有权人员逐项决定。</div>
        </aside>}
    </div>
    {dialog === 'configure' && <ConfigureConnection {...controls} />}
    {dialog === 'input' && connection && <BatchInput {...controls} connection={connection} />}
    {typeof dialog === 'object' && <ConfirmExchange {...controls} {...dialog} />}
  </TransferFrame>
}
