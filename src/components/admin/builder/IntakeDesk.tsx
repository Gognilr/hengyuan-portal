'use client'

import React, { useEffect, useState } from 'react'
import { Inbox, LockKeyhole, Search } from 'lucide-react'
import { deskTitles } from '../../../lib/builder/workbench-contract'
import { deskFilters, noticeLabels, stateLabels, type DeskDetail, type DeskItem, type DeskPage,
  type DeskQuery, type DeskQueue } from '../../../lib/intake/desk-contract'
import type { BuilderAccess, BuilderReply, SiteRow } from './contracts'
import { accessLost, api, isObject, isRevision, numericId } from './transport'
import { Dialog, NoAccess, Notice } from './ui'
import { IntakeDeskDetail } from './IntakeDeskDetail'
import a from './management.module.css'
import c from './certificate.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {site:Pick<SiteRow,'id'|'name'>;queue:DeskQueue;onBack:()=>void;backLabel?:string}
type Filter = DeskQuery['filter']
const keys = Object.keys(deskFilters) as Filter[]
const date = (value:string) => new Date(value).toLocaleString('zh-CN',{hour12:false})

function validItem(row:unknown):row is DeskItem {
  return isObject(row) && isRevision(row.id) && typeof row.receipt === 'string' && typeof row.subject === 'string' &&
    typeof row.createdAt === 'string' && typeof row.mine === 'boolean' && typeof row.reminder === 'boolean' &&
    typeof row.state === 'string' && Object.hasOwn(stateLabels,row.state) &&
    typeof row.notification === 'string' && Object.hasOwn(noticeLabels,row.notification) &&
    (row.expiresAt === null || typeof row.expiresAt === 'string' && Number.isFinite(Date.parse(row.expiresAt)))
}
function validDetail(value:unknown,props:Pick<Props,'site'|'queue'>,id:number):value is DeskDetail {
  return isObject(value) && value.kind === 'intake-detail' && value.siteId === props.site.id &&
    value.queue === props.queue && value.id === id && typeof value.revision === 'string' &&
    [value.process,value.claim,value.legacyProcessing,value.retry,value.assign,value.query].every(v => typeof v === 'boolean') &&
    Array.isArray(value.fields) && Array.isArray(value.history) && Array.isArray(value.candidates) &&
    Array.isArray(value.attemptsLog) && validItem(value)
}

export function IntakeDesk(props:Props) {
  if (!numericId(props.site.id)) return <NoAccess/>
  return <Desk key={[props.session.scopeKey,props.queue,props.site.id].join('/')} {...props}/>
}

function Desk(props:Props) {
  const {queue,site,onBack,backLabel,request,session:{onAccessLost}} = props
  const title = deskTitles[queue]
  const path = api+'/sites/'+site.id+'/intake-desk/'+queue+'/'
  const [receipt,setReceipt] = useState('')
  const [query,setQuery] = useState<DeskQuery>({page:1,filter:'all',receipt:''})
  const [page,setPage] = useState<DeskPage>()
  const [error,setError] = useState('')
  const [selected,select] = useState<number>()

  function load(next:DeskQuery) {
    setError(''); setPage(undefined); setQuery({...next})
  }
  function filter(key:Filter) { load({...query,filter:key,page:1}) }

  useEffect(() => {
    const controller = new AbortController()
    const failed = () => setError('未能读取本站来件。')
    const timeout = setTimeout(() => {controller.abort();failed()},20000)
    async function read() {
      try {
        const {body,status} = await request({method:'POST',path:path+'list',body:query},controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(status)) return onAccessLost()
        if (status !== 200 || !isObject(body) || body.kind !== 'intake-list' || body.queue !== queue ||
            body.siteId !== site.id || !Array.isArray(body.rows) || !body.rows.every(validItem) ||
            typeof body.more !== 'boolean') return failed()
        setPage(body as DeskPage)
      } catch { if (!controller.signal.aborted) failed() }
      finally { clearTimeout(timeout) }
    }
    void read()
    return () => { clearTimeout(timeout); controller.abort() }
  },[path,query,request,onAccessLost,site.id,queue])

  useEffect(() => {
    const earliest = Math.min(...(page?.rows ?? []).flatMap(row => row.expiresAt ? [Date.parse(row.expiresAt)] : []))
    if (!Number.isFinite(earliest)) return
    const timer = setTimeout(() => {setPage(undefined);setQuery(previous => ({...previous}))},
      Math.min(Math.max(earliest-Date.now(),0),2_147_483_647))
    return () => clearTimeout(timer)
  },[page])

  return <section className={s.studio+' '+a.shell} aria-label={title}>
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　业务处理</small><h1>{title}</h1></div>
        <button type="button" onClick={onBack}>{backLabel ?? '返回工作台'}</button>
      </div>
      <div className={c.layout}>
        <section className={a.panel}><div className={a.body}>
          <h2>本站收件</h2>
          <div className={c.nav}>{keys.map(key => <button type="button" key={key}
            aria-pressed={query.filter === key} onClick={() => filter(key)}>
            {key === 'all' && <Inbox aria-hidden size={17}/>}{deskFilters[key]}</button>)}</div>
          <select className={c.select} aria-label="本站收件" value={query.filter}
            onChange={event => filter(event.target.value as Filter)}>
            {keys.map(key => <option key={key} value={key}>{deskFilters[key]}</option>)}
          </select>
          <small className={s.row}><LockKeyhole aria-hidden size={14}/>收件详情仅限授权人员查看</small>
        </div></section>
        <section className={a.panel} aria-label={deskFilters[query.filter]}>
          <div className={a.head}>
            <form autoComplete="off" className={s.row} onSubmit={event => {
              event.preventDefault();load({...query,page:1,receipt:receipt.trim()})
            }}>
              <div className={c.search}><Search aria-hidden size={17}/>
                <input type="search" aria-label="按完整回执编号查询" placeholder="输入完整回执编号" maxLength={100}
                  value={receipt} onChange={event => setReceipt(event.target.value)}/></div>
              <button type="submit">查回执</button>
              {!!(query.receipt || receipt) && <button type="button" onClick={() => {
                setReceipt('');load({...query,page:1,receipt:''})
              }}>清空</button>}
            </form>
            <button type="button" onClick={() => load(query)}>刷新</button>
          </div>
          <div className={c.labels}><span>来件与回执</span><span>站内通知</span><span>办理状态</span><span>操作</span></div>
          {error ? <div className={a.body}><Notice tone="warning">{error}请刷新重试。</Notice></div>
            : !page ? <div className={a.body} role="status">正在读取本站来件…</div>
              : !page.rows.length ? <div className={a.body}>当前范围没有匹配的来件。</div>
                : page.rows.map(row => <div className={c.item} key={row.id}>
                  <div className={c.identity}><div><strong>{row.subject}　{row.receipt}</strong>{date(row.createdAt)}</div></div>
                  <div className={c.status}><span data-warning={row.notification === 'failed'}>
                    {row.reminder ? '发给我的提醒' : noticeLabels[row.notification]}</span></div>
                  <span>{stateLabels[row.state]} {row.mine && '· 我'}</span>
                  <button type="button" onClick={() => select(row.id)}>查看详情</button>
                </div>)}
          {page && (page.more || query.page>1) && <div className={a.head}>
            <button type="button" disabled={query.page<=1} onClick={() => load({...query,page:query.page-1})}>上一页</button>
            第 {query.page} 页
            <button type="button" disabled={!page.more} onClick={() => load({...query,page:query.page+1})}>下一页</button>
          </div>}
        </section>
      </div>
      {selected && <OpenCase key={selected} {...props} id={selected} path={path} close={() => {
        select(undefined); load(query)
      }}/>}
    </div>
  </section>
}

function OpenCase(props:Props & {id:number;path:string;close:()=>void}) {
  const {request,session:{onAccessLost},path,id,close,site,queue} = props
  const [row,setRow] = useState<DeskDetail>()
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [error,setError] = useState('')
  const [attempt,readAgain] = useState(0)
  const reload = (message:string) => {
    setError('');setNotice(message);setRow(undefined);readAgain(n => n+1)
  }
  useEffect(() => {
    const controller = new AbortController()
    const fail = () => setError('详情暂时不可用。')
    const timeout = setTimeout(() => {controller.abort();fail()},20000)
    async function read() {
      try {
        const reply = await request({method:'GET',path:path+id},controller.signal)
        if (controller.signal.aborted) return
        if (reply.status === 404) return setError('该来件已到期或不在当前授权范围。')
        if (accessLost(reply.status)) return onAccessLost()
        if (reply.status !== 200 || !validDetail(reply.body,{site,queue},id)) return fail()
        setRow(reply.body)
      } catch { if (!controller.signal.aborted) fail() }
      finally { clearTimeout(timeout) }
    }
    void read()
    return () => {clearTimeout(timeout);controller.abort()}
  },[attempt,path,id,onAccessLost,request,queue,site])
  useEffect(() => {
    if (!row?.expiresAt) return
    const deadline = Date.parse(row.expiresAt)
    let timer:ReturnType<typeof setTimeout>
    const expire = () => {
      if (deadline>Date.now()) timer=setTimeout(expire,Math.min(deadline-Date.now(),2_147_483_647))
      else {setRow(undefined);setBusy(false);setError('该来件的保留期限已到。')}
    }
    timer = setTimeout(expire,Math.max(0,Math.min(deadline-Date.now(),2_147_483_647)))
    return () => clearTimeout(timer)
  },[row])
  function update(reply:BuilderReply,message:string) {
    if (reply.status !== 200 || !validDetail(reply.body,props,id)) return false
    setRow(reply.body);setNotice(reply.body.replayed ? '已核对原请求，以下是当前办理状态。' : message)
    return true
  }
  return <Dialog title="来件详情" size="wide" close={close} busy={busy}>
    {error ? <Notice tone="warning">{error}<button type="button" onClick={() => reload('')}>重新读取</button></Notice>
      : !row ? <p role="status">正在读取来件…</p> : <>
        {notice && <Notice>{notice}</Notice>}
        <IntakeDeskDetail key={row.revision} {...props} row={row} reload={reload} update={update} setBusy={setBusy}/>
      </>}
  </Dialog>
}
