'use client'

import React, { useEffect, useState } from 'react'
import { deskTitles } from '../../../lib/builder/workbench-contract'
import { deskFilters, noticeLabels, stateLabels, type DeskDetail, type DeskItem, type DeskPage,
  type DeskQuery, type DeskQueue } from '../../../lib/intake/desk-contract'
import { MasterDetail } from '../ui/MasterDetail'
import { StatusBadge } from '../ui/StatusBadge'
import { useBusinessNavigation } from './BusinessNavigation'
import type { BuilderAccess, BuilderReply, SiteRow } from './contracts'
import { accessLost, api, isObject, isRevision, numericId } from './transport'
import { NoAccess, Notice } from './ui'
import { IntakeDeskDetail } from './IntakeDeskDetail'
import { IntakeHeader, QueueEntry, QueuePager, QueueTools, useDeskLeave } from './IntakeWorkspace'
import { useRetention } from './protected-view'
import c from './intake-desk.module.css'

type Props = BuilderAccess & {
  site:Pick<SiteRow,'id'|'name'> & {shortName?:string}; queue:DeskQueue
  target?:Pick<DeskItem,'id'|'mine'>; onBack:()=>void; backLabel?:string
}
type Filter = DeskQuery['filter']
const stages = [['open','待领取'],['mine','处理中'],['closed','已归档']] as const
const options = Object.entries(deskFilters) as [Filter,string][]
const badges = {...noticeLabels, pending:'通知未送达',failed:'通知未送达',sent:'通知已送达'}

function validItem(row:unknown):row is DeskItem {
  return isObject(row) && isRevision(row.id) && typeof row.receipt === 'string' && typeof row.subject === 'string' &&
    typeof row.createdAt === 'string' && Number.isFinite(Date.parse(row.createdAt)) && typeof row.mine === 'boolean' && typeof row.reminder === 'boolean' &&
    typeof row.state === 'string' && Object.hasOwn(stateLabels,row.state) &&
    typeof row.notification === 'string' && Object.hasOwn(noticeLabels,row.notification) &&
    (row.expiresAt === null || typeof row.expiresAt === 'string' && Number.isFinite(Date.parse(row.expiresAt)))
}
export function validDeskPage(body: unknown, siteId: string, queue: DeskQueue): body is DeskPage {
  return isObject(body) && body.kind === 'intake-list' && body.queue === queue && body.siteId === siteId &&
    Array.isArray(body.rows) && body.rows.every(validItem) && typeof body.more === 'boolean'
}

function validDetail(value:unknown,siteId:string,queue:DeskQueue,id:number):value is DeskDetail {
  return isObject(value) && value.kind === 'intake-detail' && value.siteId === siteId &&
    value.queue === queue && value.id === id && typeof value.revision === 'string' &&
    [value.process,value.claim,value.legacyProcessing,value.retry,value.assign,value.query].every(v => typeof v === 'boolean') &&
    Array.isArray(value.fields) && value.fields.every(field => isObject(field) &&
      typeof field.label === 'string' && typeof field.value === 'string') && Array.isArray(value.history) && Array.isArray(value.candidates) &&
    Array.isArray(value.attemptsLog) && validItem(value)
}

export function IntakeDesk(props:Props) {
  if (!numericId(props.site.id)) return <NoAccess/>
  return <Desk key={[props.session.scopeKey,props.queue,props.site.id,props.target?.id].join('/')} {...props}/>
}

function Desk(props:Props) {
  const {queue,site,request,session:{onAccessLost}} = props
  const nav = useBusinessNavigation()
  const path = api+'/sites/'+site.id+'/intake-desk/'+queue+'/'
  const [receipt,setReceipt] = useState('')
  const [query,setQuery] = useState<DeskQuery>({page:1,filter:props.target?.mine ? 'mine' : 'open',receipt:''})
  const [page,setPage] = useState<DeskPage>()
  const [error,setError] = useState('')
  const [selected,select] = useState<number | undefined>(props.target?.id)
  const [locked,setLocked] = useState(false)
  useDeskLeave(locked)

  function load(next:DeskQuery, keepDetail=false) {
    if (!keepDetail) select(undefined)
    setError(''); setPage(undefined); setQuery({...next})
  }
  function filter(key:Filter) {
    setReceipt('')
    load({page:1,filter:key,receipt:''})
  }
  function changed(row?:DeskDetail) {
    // Use the authoritative post-write state. A claim moves the row to the handler's queue.
    const stage = !row || !stages.some(([key]) => key === query.filter) ? query.filter
      : row.state === 'resolved' || row.state === 'archived' ? 'closed'
      : row.mine ? 'mine' : row.claim ? 'open' : 'all'
    load(stage === query.filter ? query : {filter:stage,page:1,receipt:''},true)
    nav?.refreshPending()
  }

  useEffect(() => {
    const controller = new AbortController()
    const failed = () => setError('未能读取本站来件。')
    const timeout = setTimeout(() => {controller.abort();failed()},20000)
    async function read() {
      try {
        const {body,status} = await request({method:'POST',path:path+'list',body:query},controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(status)) return onAccessLost()
        if (status !== 200 || !validDeskPage(body, site.id, queue)) return failed()
        setPage(body)
      } catch { if (!controller.signal.aborted) failed() }
      finally { clearTimeout(timeout) }
    }
    void read()
    return () => { clearTimeout(timeout); controller.abort() }
  },[path,query,request,onAccessLost,site.id,queue])

  const earliest = Math.min(...(page?.rows ?? []).flatMap(row => row.expiresAt ? [Date.parse(row.expiresAt)] : []))
  useRetention(earliest,() => changed())

  return <section className={c.desk} aria-label={deskTitles[queue]}>
    <IntakeHeader active={queue} locked={locked} onBack={props.onBack} backLabel={props.backLabel}/>
    <MasterDetail balanced>
      <section className={c.list} aria-label="本站来件">
        <QueueTools stages={stages} options={options} current={query.filter} filter={filter}
          receipt={receipt} edit={setReceipt} applied={query.receipt} locked={locked}
          search={() => load({filter:'all',page:1,receipt:receipt.trim()})} clear={() => filter('open')}
          refresh={() => {load(query); nav?.refreshPending()}}
          hint={'仅展示'+(site.shortName || site.name)+'本站收件，常规队列与专项保密通道严格隔离'}/>
        <div className={c.entries}>
          {error ? <Notice tone="warning">{error}<button type="button" disabled={locked}
            onClick={() => load(query)}>重新读取</button></Notice>
            : !page ? <div className={c.empty} role="status">正在读取本站来件…</div>
              : !page.rows.length ? <div className={c.empty} role="status">当前范围没有匹配的来件。</div>
                : page.rows.map(row => <QueueEntry key={row.id} selected={selected === row.id} locked={locked}
                  open={() => select(row.id)} receipt={row.receipt} subject={row.subject} time={row.createdAt}
                  status={stateLabels[row.state]+(row.mine ? ' · 我' : '')}
                  review={query.filter === 'open' && row.state === 'new' && row.reminder}>
                  <StatusBadge tone={row.notification === 'sent' ? 'verified' : row.notification === 'legacy' ? 'neutral' : 'warning'}>
                    {row.reminder ? '发给我的提醒' : badges[row.notification]}
                  </StatusBadge>
                </QueueEntry>)}
        </div>
        {page && <QueuePager page={query.page} more={page.more} locked={locked} go={n => load({...query,page:n})}/>}
      </section>
      <section className={c.detail} aria-label="来件详情">
        {selected !== undefined ? <OpenCase key={selected} {...props} id={selected} path={path}
          changed={changed} onLock={setLocked}/> : <p className={c.empty}>选择左侧来件查看详情。</p>}
      </section>
    </MasterDetail>
  </section>
}

function OpenCase(props:Props & {
  id:number; path:string; changed:(row?:DeskDetail)=>void; onLock:(locked:boolean)=>void
}) {
  const {request,session:{onAccessLost},path,id,site,queue,changed,onLock} = props
  const [row,setRow] = useState<DeskDetail>()
  const [notice,setNotice] = useState('')
  const [error,setError] = useState('')
  const [attempt,readAgain] = useState(0)
  const reload = (message:string) => {
    setError('');setNotice(message);setRow(undefined);readAgain(n => n+1)
    changed()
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
        if (reply.status !== 200 || !validDetail(reply.body,site.id,queue,id)) return fail()
        setRow(reply.body)
      } catch { if (!controller.signal.aborted) fail() }
      finally { clearTimeout(timeout) }
    }
    void read()
    return () => {clearTimeout(timeout);controller.abort()}
  },[attempt,path,id,onAccessLost,request,queue,site.id])
  useRetention(row?.expiresAt ? Date.parse(row.expiresAt) : Infinity,() => {
    setRow(undefined);setError('该来件的保留期限已到。')
  })
  function update(reply:BuilderReply,message:string) {
    if (reply.status !== 200 || !validDetail(reply.body,site.id,queue,id)) return false
    setRow(reply.body)
    setNotice(reply.body.replayed ? '已核对原请求，以下是当前办理状态。' : message)
    changed(reply.body)
    return true
  }
  if (error) return <Notice tone="warning">{error}<button type="button" onClick={() => reload('')}>重新读取</button></Notice>
  if (!row) return <p className={c.empty} role="status">正在读取来件…</p>
  return <IntakeDeskDetail key={row.revision} {...props} row={row} notice={notice}
    reload={reload} update={update} onLock={onLock}/>
}
