'use client'

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CircleCheck, LockKeyhole, Search } from 'lucide-react'
import { deskTitles } from '../../../lib/builder/workbench-contract'
import { deskFilters, noticeLabels, stateLabels, type DeskDetail, type DeskItem, type DeskPage,
  type DeskQuery, type DeskQueue } from '../../../lib/intake/desk-contract'
import type { BuilderAccess, BuilderReply, SiteRow } from './contracts'
import { accessLost, api, isObject, isRevision, numericId } from './transport'
import { Dialog, NoAccess, Notice } from './ui'
import { IntakeDeskDetail } from './IntakeDeskDetail'
import { useStudioLeave } from './StudioHeader'
import a from './management.module.css'
import c from './intake-desk.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {site:Pick<SiteRow,'id'|'name'>;queue:DeskQueue;target?:Pick<DeskItem,'id'|'mine'>;onBack:()=>void;backLabel?:string}
type Filter = DeskQuery['filter']
const queues = {
  inquiry: { code:'B01', role:'商务经办', note:'重复件按原回执核查，本地清单不入队。' },
  supplier: { code:'B02', role:'供方经办', note:'资质附件另验权限，缺项只登记待补。' },
  career: { code:'B03', role:'招聘经办', note:'按收到时的岗位快照核对，岗位关闭不清旧件。' },
  form: { code:'B06', role:'指定表单经办', note:'按提交时的表单版次办理，关闭停收新件。' },
} satisfies Record<DeskQueue,{code:string;role:string;note:string}>
const stages = [['open','待领取'],['mine','处理中'],['closed','已归档']] as const
const headings:Record<Filter,string> = {
  ...deskFilters, open:'待处理', mine:'我在办理', closed:'已办结与已归档',
}
const leave = (go:()=>void) => go()
const date = (value:string) => new Date(value).toLocaleString('zh-CN',{hour12:false})

function validItem(row:unknown):row is DeskItem {
  return isObject(row) && isRevision(row.id) && typeof row.receipt === 'string' && typeof row.subject === 'string' &&
    typeof row.createdAt === 'string' && typeof row.mine === 'boolean' && typeof row.reminder === 'boolean' &&
    typeof row.state === 'string' && Object.hasOwn(stateLabels,row.state) &&
    typeof row.notification === 'string' && Object.hasOwn(noticeLabels,row.notification) &&
    (row.expiresAt === null || typeof row.expiresAt === 'string' && Number.isFinite(Date.parse(row.expiresAt)))
}
export function validDeskPage(body: unknown, siteId: string, queue: DeskQueue): body is DeskPage {
  return isObject(body) && body.kind === 'intake-list' && body.queue === queue && body.siteId === siteId &&
    Array.isArray(body.rows) && body.rows.every(validItem) && typeof body.more === 'boolean'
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
  const scope = queues[queue]
  const path = api+'/sites/'+site.id+'/intake-desk/'+queue+'/'
  const [receipt,setReceipt] = useState('')
  const [query,setQuery] = useState<DeskQuery>({page:1,filter:props.target?.mine ? 'mine' : 'open',receipt:''})
  const [page,setPage] = useState<DeskPage>()
  const [error,setError] = useState('')
  const [selected,select] = useState<number | undefined>(props.target?.id)
  const buttons = useRef(new Map<number,HTMLButtonElement>())
  const returning = useRef<number | undefined>(undefined)
  const heading = useRef<HTMLHeadingElement>(null)
  // While the modal owns the draft or an outstanding command, the frame cannot leave.
  useStudioLeave(selected === undefined ? leave : false)
  useLayoutEffect(() => {
    if (returning.current === undefined || (!page && !error)) return
    const target = buttons.current.get(returning.current) ?? heading.current
    returning.current = undefined
    target?.focus({preventScroll:true})
    target?.scrollIntoView?.({block:'nearest'})
  },[page,error])

  function load(next:DeskQuery) {
    setError(''); setPage(undefined); setQuery({...next})
  }
  function filter(key:Filter) {
    setReceipt('')
    load({page:1,filter:key,receipt:''})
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

  useEffect(() => {
    const earliest = Math.min(...(page?.rows ?? []).flatMap(row => row.expiresAt ? [Date.parse(row.expiresAt)] : []))
    if (!Number.isFinite(earliest)) return
    const timer = setTimeout(() => {setPage(undefined);setQuery(previous => ({...previous}))},
      Math.min(Math.max(earliest-Date.now(),0),2_147_483_647))
    return () => clearTimeout(timer)
  },[page])

  const searching = !!(receipt || query.receipt) || !stages.some(([key]) => key === query.filter)
  return <section className={s.studio+' '+a.shell+' '+c.desk} aria-label={title}>
    <div className={c.inner}>
      <header className={c.heading}>
        <div>
          <div className={c.crumb}><b>{site.name}</b><span>中文 / 仅本人队列</span><span>{scope.role}</span></div>
          <h1>{title}</h1>
        </div>
        <button type="button" disabled={selected !== undefined} onClick={onBack}
          title={'返回'+(backLabel ?? '工作台')}>返回</button>
      </header>
      <div className={c.stack}>
        <div className={c.permission}>
          <CircleCheck size={19} aria-hidden/>
          <div><strong>只显示本人获准的队列</strong><small>{scope.note}</small></div>
        </div>
        <section className={c.panel} aria-label="我的受理">
          <div className={c.pair}><h2>我的受理</h2><small>仅本站</small></div>
          <div className={c.pair}>
            <div className={c.stages} role="group" aria-label="受理状态">
              {stages.map(([key,label]) => <button type="button" key={key}
                aria-pressed={query.filter === key} onClick={() => filter(key)}>{label}</button>)}
            </div>
            <span className={c.code}>{scope.code}</span>
          </div>
        </section>
        <section className={c.panel} aria-label={headings[query.filter]}>
          <div className={c.pair}>
            <h2 tabIndex={-1} ref={heading}>{headings[query.filter]}</h2>
            <form autoComplete="off" className={c.search} data-active={searching} onSubmit={event => {
              event.preventDefault()
              load({filter:'all',page:1,receipt:receipt.trim()})
            }}>
              <label className={c.lookup}><Search size={15} aria-hidden/>
                <input type="search" aria-label="按完整回执编号查询" placeholder="回执与筛选" maxLength={100}
                  value={receipt} onChange={event => setReceipt(event.target.value)}/>
              </label>
              <div className={c.tools}>
                <button type="submit">查回执</button>
                {!!(query.receipt || receipt) && <button type="button" onClick={() => filter('open')}>清空</button>}
                <select aria-label="本站收件" value={query.filter} onChange={event => filter(event.target.value as Filter)}>
                  {Object.entries(deskFilters).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                <button type="button" onClick={() => load(query)}>刷新</button>
              </div>
            </form>
          </div>
          {error ? <Notice tone="warning">{error}<button type="button" onClick={() => load(query)}>重新读取</button></Notice>
            : !page ? <div role="status">正在读取本站来件…</div>
              : !page.rows.length ? <div role="status">当前范围没有匹配的来件。</div>
                : <div>{page.rows.map(row => {
                  // This entry only opens the review. The current detail and revision
                  // authorize the separate confirmation, never the list or its label.
                  const review = query.filter === 'open' && row.state === 'new' && row.reminder
                  return <div className={c.item} key={row.id}>
                    <span className={c.lock}><LockKeyhole size={19} aria-hidden/></span>
                    <div className={c.identity}>
                      <strong>{row.subject}　{stateLabels[row.state]}{row.mine && ' · 我'}</strong>
                      <small>{row.receipt}<time dateTime={row.createdAt}> · {date(row.createdAt)}</time>
                        <span data-warning={row.notification === 'failed' || row.notification === 'pending'}>
                          {' · '}{row.reminder ? '发给我的提醒' : noticeLabels[row.notification]}
                        </span>
                      </small>
                    </div>
                    <button type="button" className={s.primary} aria-haspopup="dialog"
                      ref={button => {
                        if (button) buttons.current.set(row.id,button)
                        else buttons.current.delete(row.id)
                      }}
                      title={review ? '先查看详情，核对权限后单独确认领取' : undefined}
                      onClick={() => select(row.id)}>{review ? '查看并领取' : '查看详情'}</button>
                  </div>
                })}</div>}
          {page && (page.more || query.page>1) && <div className={c.pair}>
            <button type="button" disabled={query.page<=1} onClick={() => load({...query,page:query.page-1})}>上一页</button>
            第 {query.page} 页
            <button type="button" disabled={!page.more} onClick={() => load({...query,page:query.page+1})}>下一页</button>
          </div>}
          <small>{queue === 'supplier' ? '审核备注不公开。访客只能查询固定的进度提示。' :
            '领取、处理记录、对外答复分别留痕。受理资料不进入公开搜索。'}</small>
        </section>
      </div>
      {selected && <OpenCase key={selected} {...props} id={selected} path={path} close={() => {
        returning.current = selected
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
