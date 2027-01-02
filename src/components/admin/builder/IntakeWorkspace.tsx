'use client'

import React, { useId, useLayoutEffect } from 'react'
import type { DeskQueue } from '../../../lib/intake/desk-contract'
import type { ProtectedQueue } from '../../../lib/intake/protected-contract'
import { SymbolIcon } from '../AdminBrand'
import { FilterBar } from '../ui/FilterBar'
import { PageHeader } from '../ui/PageHeader'
import { StatusBadge } from '../ui/StatusBadge'
import { useBusinessNavigation } from './BusinessNavigation'
import { useStudioLeave } from './StudioHeader'
import c from './intake-desk.module.css'

const ordinary: Record<DeskQueue,string> = {
  inquiry:'商务询价', supplier:'供方准入', career:'招聘投递', form:'自定义表单',
}
const restricted: Record<ProtectedQueue,string> = {
  complaint:'投诉建议（专道）', report:'违规举报（专道）',
}
const allowLeave = (go:()=>void) => go()

export function useDeskLeave(locked:boolean) {
  useStudioLeave(locked ? false : allowLeave)
}

// The list and shell share the detail's lock. Unmounting an expired record releases it.
export function useCaseLock(locked:boolean, onLock:(locked:boolean)=>void) {
  useLayoutEffect(() => {
    onLock(locked)
    return () => onLock(false)
  },[locked,onLock])
}

export function IntakeHeader({active, locked, onBack, backLabel, children}: {
  active:DeskQueue | ProtectedQueue | 'contacts' | 'routes'
  locked:boolean; onBack:()=>void; backLabel?:string; children?:React.ReactNode
}) {
  const nav = useBusinessNavigation()
  const visible = (key:string) => nav ? nav.actions.has(key) : key === active
  const queues = (Object.keys(ordinary) as DeskQueue[]).filter(visible)
  const channels = (Object.keys(restricted) as ProtectedQueue[]).filter(visible)
  const definitions = nav?.actions.has('definitions') && !nav.actions.has('routes')
  const hasOrigin = backLabel && backLabel !== '单站工作台' && backLabel !== '网站'
  function button(key:string, label:string) {
    return <button className={c.button} type="button" aria-current={active === key ? 'page' : undefined}
      disabled={locked} onClick={() => { if (key !== active) nav?.open(key) }}>{label}</button>
  }
  return <PageHeader title="询盘与收件" actions={<>
    {(!nav || hasOrigin) && <button className={c.button} type="button" disabled={locked} onClick={onBack}>
      <SymbolIcon name="arrow_back"/>返回{backLabel || '工作台'}</button>}
    {children}
    {nav?.actions.has('contacts') && button('contacts','联系部门与 FAQ')}
    {nav?.actions.has('routes') && button('routes','渠道、表单与隐私')}
    {definitions && button('definitions','维护自定义表单')}
  </>}>
    {(!!queues.length || !!channels.length) && <nav className={c.tabs} aria-label="收件队列">
      {!!queues.length && <div role="group" aria-label="常规队列">{queues.map(key => {
        const count = nav?.pending?.[key]
        return <button key={key} type="button" disabled={locked} aria-current={active === key ? 'page' : undefined}
          onClick={() => { if (key !== active) nav?.open(key) }}>
          {ordinary[key]}{!!count && <span className={c.count}>{count}</span>}
        </button>
      })}</div>}
      {!!channels.length && <div role="group" aria-label="保密专道">{channels.map(key =>
        <button key={key} type="button" disabled={locked} aria-current={active === key ? 'page' : undefined}
          onClick={() => { if (key !== active) nav?.open(key) }}>
          <SymbolIcon name="lock"/>{restricted[key]}
        </button>)}</div>}
    </nav>}
  </PageHeader>
}

export function QueueTools<T extends string>({stages, options, current, filter, receipt, edit, search, clear, refresh,
  locked, applied, hint, protectedQueue=false}: {
  stages:ReadonlyArray<readonly [T,string]>; options:ReadonlyArray<readonly [T,string]>; current:T
  filter:(key:T)=>void; receipt:string; edit:(text:string)=>void; search:()=>void; clear:()=>void
  refresh:()=>void; locked:boolean; applied:string; hint:string; protectedQueue?:boolean
}) {
  const extra = !stages.some(([key]) => key === current)
  return <form autoComplete="off" className={c.tools} onSubmit={event => {
    event.preventDefault()
    if (!locked) search()
  }}>
    <FilterBar label="回执与筛选">
      <div className={c.stages} role="group" aria-label="受理状态">
        {stages.map(([key,label]) => <button type="button" key={key} disabled={locked}
          aria-pressed={current === key} onClick={() => filter(key)}>{label}</button>)}
      </div>
      <div className={c.lookup}>
        <input type="search" aria-label="按完整回执编号查询" placeholder="输入完整回执编号" maxLength={100}
          autoComplete="off" spellCheck={false} disabled={locked} value={receipt} onChange={e => edit(e.target.value)}/>
        <button type="submit" className={c.button} disabled={locked}>查回执</button>
        <label className={c.icon} title="筛选来件" data-active={extra}>
          <SymbolIcon name="filter_list"/>
          <select aria-label={protectedQueue ? '筛选来件' : '本站收件'} disabled={locked} value={current}
            onChange={event => filter(event.target.value as T)}>
            {options.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <button type="button" className={c.icon} title="刷新列表" aria-label="刷新列表" disabled={locked}
          onClick={refresh}><SymbolIcon name="refresh"/></button>
      </div>
      <div className={c.hint}>
        <SymbolIcon name={protectedQueue ? 'lock' : 'info'}/>
        <span>{extra ? options.find(([key]) => key === current)?.[1] : hint}{applied && ' · 按完整回执查询'}</span>
        {(!!(receipt || applied) || extra) && <button type="button" disabled={locked} onClick={clear}>清空</button>}
      </div>
    </FilterBar>
  </form>
}

const clock = new Intl.DateTimeFormat('sv-SE',{
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,
})
export const caseTime = (value:string) => clock.format(new Date(value))

export function QueueEntry({selected, locked, open, receipt, subject, time, status, children, review}: {
  selected:boolean; locked:boolean; open:()=>void; receipt:string; subject:string; time:string
  status:string; children:React.ReactNode; review?:boolean
}) {
  const label = useId()
  return <button type="button" className={c.entry} aria-label={review ? '查看并领取' : '查看详情'}
    aria-describedby={label} aria-pressed={selected} disabled={locked}
    title={review ? '先查看详情，核对权限后单独确认领取' : undefined} onClick={open}>
    <span id={label}>
      <strong>{receipt} · {subject}</strong>
      <small>{status} · <time dateTime={time}>{caseTime(time)}</time></small>
    </span>
    {children}
  </button>
}

export function QueuePager({page, more, locked, go}: {
  page:number; more:boolean; locked:boolean; go:(page:number)=>void
}) {
  return page > 1 || more ? <div className={c.pager}>
    <button type="button" disabled={locked || page <= 1} onClick={() => go(page-1)}>上一页</button>
    第 {page} 页
    <button type="button" disabled={locked || !more} onClick={() => go(page+1)}>下一页</button>
  </div> : null
}

export function CaseHeading({receipt, status, expiresAt}: {
  receipt:string; status:string; expiresAt:string|null
}) {
  const number = receipt.split('.')[0]
  const abbreviated = number.length > 20 ? number.slice(0,11)+'…'+number.slice(-6) : number
  return <div className={c.heading}>
    <details className={c.receipt}>
      <summary title="查看完整回执编号">回执编号 {abbreviated}<SymbolIcon name="expand_more"/></summary>
      <code>{receipt}</code>
    </details>
    <StatusBadge tone={status === '待领取' ? 'warning' : 'neutral'}>{status}</StatusBadge>
    {expiresAt && <time dateTime={expiresAt} title={caseTime(expiresAt)}>保留至 {caseTime(expiresAt).slice(0,10)}</time>}
  </div>
}

export function CaseFields({fields}: {fields:{label:string;value:string}[]}) {
  return <dl className={c.fields} aria-label="来件信息">{fields.map(({label,value},index) =>
    <div key={index} data-wide={label.length > 6 || value.length > 15 || /说明|意向产品|备注|简介/.test(label)}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>)}</dl>
}
