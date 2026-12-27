'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import { Building2, Inbox, Search, Settings2 } from 'lucide-react'
import type { ProtectedItem, ProtectedQueue } from '../../../lib/intake/protected-contract'
import type { WorkbenchSite } from '../../../lib/builder/workbench-contract'
import type { BuilderAccess } from './contracts'
import { ProtectedCase } from './ProtectedCase'
import { ProtectedSettings } from './ProtectedSettings'
import { date, states, titles, useProtectedRead, useRetention, validItem, validPage, type ProtectedScope } from './protected-view'
import { api, isObject, numericId } from './transport'
import { NoAccess, Notice, useOperation } from './ui'
import a from './management.module.css'
import n from './news-desk.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {
  site:WorkbenchSite; queue:ProtectedQueue; onBack:()=>void; backLabel:string
}
const filters = { all:'全部来件', new:'待领取', mine:'我在办理', reminders:'发给我的提醒', resolved:'已办结', sealed:'已封存' }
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
  const buttons = useRef(new Map<number,HTMLButtonElement>())
  const returning = useRef<number | undefined>(undefined)
  const heading = useRef<HTMLHeadingElement>(null)
  const earliest = Math.min(...(page?.rows ?? []).flatMap(row => row.expiresAt ? [Date.parse(row.expiresAt)] : []))
  useRetention(settings || selected !== undefined ? Infinity : earliest,reload)
  useLayoutEffect(() => {
    if (!page || returning.current === undefined) return
    const button = buttons.current.get(returning.current) ?? heading.current
    returning.current = undefined
    button?.focus({preventScroll:true})
    button?.scrollIntoView?.({block:'nearest'})
  },[page])

  function load(next:Query) {
    if (busy) return
    setNotice('');setError('');setQuery({...next})
  }
  function filter(key:Filter) { load({...query,page:1,filter:key}) }
  async function exportPage() {
    if (busy || queue !== 'complaint' || query.filter === 'sealed' ||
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
    return <ProtectedSettings scope={scope} name={name} backLabel={page.receive ? '返回来件' : backLabel}
      onBack={page.receive ? () => { configure(false); reload() } : onBack}/>
  }
  const keys = (Object.keys(filters) as Filter[]).filter(key => key !== 'sealed' || page?.sealed)
  return <section className={s.studio+' '+a.shell+' '+n.desk} aria-label={title}>
    <div className={n.inner}>
      <header className={n.heading}>
        <div><div className={n.crumb}><button type="button" disabled={busy} onClick={onBack}>{backLabel}</button>
          <span>/</span><b>{name}</b><span>/</span>业务处理</div>
          <h1 tabIndex={-1} ref={heading}>{title}</h1>
        </div>
        <div className={s.row}>
          <button type="button" disabled={busy} onClick={onBack}><Building2 size={17}/>{backLabel}</button>
          {page?.configure && <button type="button" disabled={busy} onClick={() => {
            setError('');setNotice('');configure(true)
          }}><Settings2 size={17}/>受理设置</button>}
        </div>
      </header>
      {notice && <Notice>{notice}</Notice>}
      {error && <Notice tone="warning">{error}</Notice>}
      {failed ? <Notice tone="warning">暂时无法读取来件。<button type="button" onClick={reload}>重新读取</button>
        {(query.receipt || query.filter !== 'all' || query.page !== 1) && <button type="button"
          onClick={() => {setReceipt('');load({page:1,filter:'all',receipt:''})}}>清空筛选</button>}</Notice> :
        !page ? <p role="status">正在读取…</p> : page.receive && <div className={n.layout}>
          <nav className={a.panel+' '+n.nav} aria-label={title}>
            <h2>{queue === 'report' ? '专门受理' : '本站收件'}</h2>
            <div className={n.modes} style={{flexWrap:'wrap'}}>{keys.map(key =>
              <button type="button" key={key} aria-pressed={query.filter === key} disabled={busy} onClick={() => filter(key)}>
                {key === 'all' && <Inbox aria-hidden size={18}/>}{filters[key]}</button>)}</div>
            <select aria-label="筛选来件" disabled={busy} value={query.filter}
              onChange={event => filter(event.target.value as Filter)}>
              {keys.map(key => <option key={key} value={key}>{filters[key]}</option>)}
            </select>
          </nav>
          <section className={a.panel+' '+n.list} aria-label={filters[query.filter]}>
            <form autoComplete="off" className={n.tools} onSubmit={event => {
              event.preventDefault();load({...query,page:1,receipt:receipt.trim()})
            }}>
              <div className={n.query}><Search size={17} aria-hidden/>
                <input type="search" value={receipt} maxLength={100} placeholder="输入完整回执编号"
                  autoComplete="off" spellCheck={false} aria-label="按完整回执编号查询" disabled={busy}
                  onChange={event => setReceipt(event.target.value)}/></div>
              <button type="submit" className={s.action} disabled={busy}>查回执</button>
              {!!(receipt || query.receipt) && <button type="button" className={s.action} disabled={busy}
                onClick={() => {setReceipt('');load({...query,page:1,receipt:''})}}>清空</button>}
              <button type="button" className={s.action} disabled={busy} onClick={() => load(query)}>刷新</button>
              {queue === 'complaint' && query.filter !== 'sealed' && page.exportable && <button type="button" className={s.action}
                disabled={busy || !page.rows.length || receipt.trim() !== query.receipt}
                onClick={() => void exportPage()}>导出本页台账</button>}
            </form>
            <div className={n.entry+' '+n.labels}><span>回执与收到时间</span><span>站内提醒</span>
              <span>办理状态</span><span>操作</span></div>
            {page.rows.map(row => <article key={row.id} className={n.entry}>
              <div className={n.info}><div><h3>{row.receipt}</h3><small>{date(row.createdAt)} {row.mine && '· 我在办理'}</small></div></div>
              <span className={n.language}>{row.reminder ? '提醒我办理' : '—'}</span>
              <div className={n.status}><span className={n.tag} data-warning={row.state === 'new'}>{states[row.state]}</span></div>
              <div className={n.actions}><button type="button" className={s.action} disabled={busy}
                ref={node => { if (node) buttons.current.set(row.id,node); else buttons.current.delete(row.id) }}
                onClick={() => {setNotice('');setError('');select(row.id)}}>查看详情</button></div>
            </article>)}
            {!page.rows.length && <div className={a.body} role="status">当前范围没有匹配的来件。</div>}
            <footer className={n.foot} style={{flexWrap:'wrap'}}>
              {queue === 'complaint' && query.filter !== 'sealed' && page.total !== undefined && <small>共 {page.total} 件</small>}
              {(query.page > 1 || page.more) && <div className={s.row}>
                <button type="button" disabled={busy || query.page<=1}
                  onClick={() => load({...query,page:query.page-1})}>上一页</button>
                第 {query.page} 页
                <button type="button" disabled={busy || !page.more}
                  onClick={() => load({...query,page:query.page+1})}>下一页</button>
              </div>}
            </footer>
          </section>
        </div>}
      {selected !== undefined && page?.receive && <ProtectedCase key={selected} scope={scope} id={selected}
        close={message => { returning.current = selected; select(undefined);setNotice(message ?? '');reload() }}/>}
    </div>
  </section>
}
