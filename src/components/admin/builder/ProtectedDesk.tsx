'use client'

import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { MasterDetail } from '../ui/MasterDetail'
import { StatusBadge } from '../ui/StatusBadge'
import { IntakeHeader, QueueEntry, QueuePager, QueueTools, useDeskLeave } from './IntakeWorkspace'
import type { ProtectedItem, ProtectedQueue } from '../../../lib/intake/protected-contract'
import type { WorkbenchSite } from '../../../lib/builder/workbench-contract'
import type { BuilderAccess } from './contracts'
import { ProtectedCase } from './ProtectedCase'
import { ProtectedSettings } from './ProtectedSettings'
import { date, states, titles, useProtectedRead, useRetention, validItem, validPage, type ProtectedScope } from './protected-view'
import { api, isObject, numericId } from './transport'
import { NoAccess, Notice, useOperation } from './ui'
import c from './intake-desk.module.css'

type Props = BuilderAccess & {
  site:WorkbenchSite; queue:ProtectedQueue; onBack:()=>void; backLabel:string
}
const filters = { all:'全部来件', new:'待领取', mine:'我在办理', reminders:'发给我的提醒', resolved:'已办结', sealed:'已封存' }
const stages = [['new','待领取'],['mine','处理中'],['resolved','已办结']] as const
type Filter = keyof typeof filters
type Query = { page:number; filter:Filter; receipt:string }

export function ProtectedDesk(props:Props) {
  const {site,queue,session,request} = props
  if (!numericId(site.id) || !(queue === 'complaint' ? site.native.inbox : site.native.reports)) return <NoAccess/>
  const scope = {siteId:site.id,queue,session,request,path:api+'/sites/'+site.id+'/protected/'+queue+'/'}
  return <Desk key={[session.scopeKey,site.id,queue].join('/')} scope={scope} name={site.name}
    onBack={props.onBack} backLabel={props.backLabel}/>
}

function download(rows:ProtectedItem[]) {
  const csv = [['回执编号','收到时间','办理状态'],...rows.map(row => [row.receipt,date(row.createdAt),states[row.state]])]
    .map(cells => cells.map(text => {
      const safe = /^[=+@-]/.test(text.trimStart()) ? "'"+text : text
      return '"'+safe.replaceAll('"','""')+'"'
    }).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
  const link = document.createElement('a')
  link.href = url
  link.download = '投诉建议台账.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url),1000)
}

function Desk({scope,name,onBack,backLabel}:Pick<Props,'onBack'|'backLabel'> & {scope:ProtectedScope;name:string}) {
  const {queue,path,siteId} = scope
  const title = titles[queue]
  const [query,setQuery] = useState<Query>({page:1,filter:'all',receipt:''})
  const [receipt,setReceipt] = useState('')
  const [settings,configure] = useState(false)
  const [selected,select] = useState<number>()
  const [notice,setNotice] = useState('')
  const [error,setError] = useState('')
  const {data:page,failed,reload} = useProtectedRead(scope,'list',validPage,query)
  const {run,busy} = useOperation(scope)
  const [editing,setEditing] = useState(false)
  const locked = busy || editing
  useDeskLeave(locked)
  const earliest = Math.min(...(page?.rows ?? []).flatMap(row => row.expiresAt ? [Date.parse(row.expiresAt)] : []))
  useRetention(settings ? Infinity : earliest,reload)

  function load(next:Query) {
    if (locked) return
    select(undefined);setNotice('');setError('');setQuery({...next})
  }
  function filter(key:Filter) { load({...query,page:1,filter:key}) }
  async function exportPage() {
    if (locked || queue !== 'complaint' || query.filter === 'sealed' ||
        !page?.receive || !page.exportable || !page.rows.length) return
    setNotice('');setError('')
    const reply = await run({method:'POST',path:path+'export',body:query},false,20000)
    if (!reply) return
    const {body,status} = reply
    if (status !== 200 || !isObject(body) || body.siteId !== siteId || body.queue !== queue ||
        !Array.isArray(body.rows) || !body.rows.every(validItem) || body.rows.length !== page.rows.length ||
        !body.rows.every((row,i) => row.state !== 'sealed' && row.id === page.rows[i].id && row.revision === page.rows[i].revision &&
          (!row.expiresAt || Date.parse(row.expiresAt)>Date.now()))) {
      setError('无法核对当前页，未导出台账。请刷新后重试。')
      reload()
      return
    }
    download(body.rows)
  }
  if (page?.configure && (settings || !page.receive)) {
    return <ProtectedSettings scope={scope} name={name} onLock={setEditing} backLabel={page.receive ? '返回来件' : backLabel}
      onBack={page.receive ? () => { configure(false); reload() } : onBack}/>
  }
  const options = (Object.entries(filters) as [Filter,string][]).filter(([key]) => key !== 'sealed' || page?.sealed)
  const ledger = queue === 'complaint' && query.filter !== 'sealed' && page?.receive
  return <section className={c.desk} aria-label={title}>
    <IntakeHeader active={queue} locked={locked} onBack={onBack} backLabel={backLabel}>
      {page?.configure && <button type="button" disabled={locked} className={c.button} onClick={() => {
        select(undefined);setError('');setNotice('');configure(true)
      }}><SymbolIcon name="settings"/>受理设置</button>}
    </IntakeHeader>
    <MasterDetail balanced>
      <section className={c.list} aria-label={title+'专道'}>
        {page?.receive && <QueueTools protectedQueue stages={stages} options={options} current={query.filter}
          filter={filter} receipt={receipt} edit={setReceipt} applied={query.receipt} locked={locked}
          search={() => load({...query,page:1,receipt:receipt.trim()})} refresh={() => load(query)}
          clear={() => {setReceipt('');load({page:1,filter:'all',receipt:''})}}
          hint={name+' · '+title+'专道，来件仅限本通道授权人员查阅'}/>}
        {error && <Notice tone="warning">{error}</Notice>}
        {failed ? <Notice tone="warning">暂时无法读取来件。<button type="button" onClick={reload}>重新读取</button>
          {(query.receipt || query.filter !== 'all' || query.page !== 1) && <button type="button"
            onClick={() => {setReceipt('');load({page:1,filter:'all',receipt:''})}}>清空筛选</button>}</Notice>
          : !page ? <p role="status" className={c.empty}>正在读取…</p> : page.receive && <>
            <div className={c.entries}>
              {page.rows.map(row => <QueueEntry key={row.id} receipt={row.receipt} subject={title}
                time={row.createdAt} selected={selected === row.id} locked={locked}
                status={row.mine ? '我在办理' : states[row.state]}
                open={() => {setNotice('');setError('');select(row.id)}}>
                <StatusBadge tone={row.state === 'new' ? 'warning' : 'neutral'}>
                  {row.reminder ? '提醒我办理' : states[row.state]}
                </StatusBadge>
              </QueueEntry>)}
              {!page.rows.length && <p className={c.empty} role="status">当前范围没有匹配的来件。</p>}
            </div>
            {ledger && <div className={c.ledger}>
              {page.total !== undefined && <small>共 {page.total} 件</small>}
              {page.exportable && <button type="button" className={c.button}
                disabled={locked || !page.rows.length || receipt.trim() !== query.receipt}
                onClick={() => void exportPage()}>导出本页台账</button>}
            </div>}
            <QueuePager page={query.page} more={page.more} locked={locked} go={n => load({...query,page:n})}/>
          </>}
      </section>
      <section className={c.detail} aria-label={title+' · 来件详情'}>
        {selected !== undefined && !failed && page?.receive !== false
          ? <ProtectedCase key={selected} scope={scope} id={selected} onLock={setEditing}
            changed={action => {
              if (action === 'claim' && query.filter === 'new') setQuery({...query,filter:'mine',page:1})
              else reload()
            }} close={message => {select(undefined);setNotice(message ?? '');reload()}}/>
          : <p className={c.empty} role="status">{notice || '选择左侧来件查看详情。'}</p>}
      </section>
    </MasterDetail>
  </section>
}
