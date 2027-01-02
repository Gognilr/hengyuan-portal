'use client'

import React, { useEffect, useState, type ReactNode } from 'react'
import {
  scheduleZone, type ScheduleCommand, type ScheduleItem, type ScheduleList, type ScheduleScope,
  type ScheduleState, type ScheduleTarget,
} from '../../../lib/builder/schedule-contract'
import type { NewsEntry, NewsLibrary } from '../../../lib/builder/news-contract'
import { language, type BuilderAccess, type PageSummary, type SiteContext } from './contracts'
import { newsDeadline } from './news-reader'
import { scopeLabels, validLocales } from './release-view'
import { useReleaseRequest } from './ReleaseRequest'
import { api, isObject, isRevision, numericId } from './transport'
import { StatusBadge } from '../ui/StatusBadge'
import { Dialog, NoAccess, Notice, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import p from './publish-panel.module.css'

type Plan = Omit<Extract<ScheduleCommand,{action:'schedule'}>,'requestId'>
export type ScheduleTime = Pick<Plan,'localTime'|'expiresLocal'>
export type ReleaseTiming = 'publish' | 'schedule'

export function ReleaseTimingControl({value,disabled,onChange}:{
  value:ReleaseTiming; disabled:boolean; onChange:(value:ReleaseTiming)=>void
}) {
  return <div className={p.timing} role="group" aria-label="发布时间">
    <button type="button" disabled={disabled} aria-pressed={value === 'publish'}
      onClick={() => onChange('publish')}>立即发布</button>
    <button type="button" disabled={disabled} aria-pressed={value === 'schedule'}
      onClick={() => onChange('schedule')}>定时发布（北京时间）</button>
  </div>
}
const path = (siteId:string) => api + '/sites/' + siteId + '/schedules'
const scopes:Record<ScheduleScope,string> = {...scopeLabels,news:'新闻',newsDisplay:'资讯区展示规则'}
const states:Record<ScheduleState,string> = {
  queued:'待执行',cancelled:'已取消',paused:'暂停待核',published:'已发布，待核验',
  expired:'已到期，停止公开',superseded:'已由新版本替代',
}
const timestamp = (value:unknown):value is string =>
  typeof value === 'string' && value.endsWith('Z') && Number.isFinite(Date.parse(value))
export const scheduleTime = (time:string) =>
  new Date(time).toLocaleString('zh-CN',{timeZone:scheduleZone,hour12:false})

function readList(input:unknown,siteId:string):input is ScheduleList {
  if (!isObject(input) || input.siteId !== siteId || !Array.isArray(input.items)) return false
  const ids = new Set<string>()
  for (const row of input.items) {
    if (!isObject(row) || row.siteId !== siteId || !numericId(row.scheduleId) || ids.has(row.scheduleId) ||
        !isRevision(row.version) || !isRevision(row.baseRevision) || !numericId(row.eventId) || !numericId(row.objectId) ||
        typeof row.scope !== 'string' || !Object.hasOwn(scopes,row.scope) ||
        row.scope !== 'page' && row.scope !== 'news' && row.objectId !== siteId ||
        typeof row.state !== 'string' || !Object.hasOwn(states,row.state) || row.timeZone !== scheduleZone ||
        !timestamp(row.runAt) || !timestamp(row.updatedAt) ||
        row.publicationEventId !== undefined && !numericId(row.publicationEventId) ||
        row.message !== undefined && typeof row.message !== 'string') return false
    if (row.scope === 'newsDisplay' ? !Array.isArray(row.locales) || row.locales.length : !validLocales(row.locales)) return false
    if (row.expiresAt !== undefined && (row.scope !== 'news' || !timestamp(row.expiresAt) ||
        Date.parse(row.expiresAt) <= Date.parse(row.runAt))) return false
    ids.add(row.scheduleId)
  }
  return true
}

function receiptMatches(body:Record<string,unknown>,siteId:string,cancel?:ScheduleItem) {
  const state = body.state === 'ready' ? body.scheduleState : body.state
  return body.siteId === siteId && numericId(body.eventId) && numericId(body.scheduleId) &&
    (cancel ? state === 'cancelled' && body.scheduleId === cancel.scheduleId && body.version === cancel.version + 1 :
      state === 'queued' && body.version === 1)
}

export function createSchedule(operation:ReturnType<typeof useReleaseRequest>,siteId:string,target:ScheduleTarget,
  time:ScheduleTime,done:(message:string) => void) {
  const command:Plan = {action:'schedule',target,timeZone:scheduleZone,...time}
  return operation.submit(path(siteId),command,body => {
    if (!receiptMatches(body,siteId)) return false
    done('已登记计划 ' + body.scheduleId + ' · 事件 ' + body.eventId + '。北京时间 ' +
      time.localTime.replace('T',' ') + ' 计划发布' +
      (time.expiresLocal ? '，' + time.expiresLocal.replace('T',' ') + ' 整稿到期' : '') +
      '。请在“计划与到期”查看执行结果。')
    return true
  })
}

// A datetime-local value names a wall time in the site's zone, regardless of the operator's device.
function beijingMinute(value:string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return NaN
  const ms = Date.parse(value + ':00+08:00')
  return Number.isFinite(ms) && new Date(ms + 8 * 3600000).toISOString().slice(0,16) === value ? ms : NaN
}

export function ScheduleDialog({children,news,locked,close,submit}:{
  children:ReactNode; news?:{entry:NewsEntry;chinese:boolean}; locked:boolean
  close:() => void; submit:(time:ScheduleTime) => void
}) {
  const [localTime,setLocalTime] = useState('')
  const [expiresLocal,setExpiresLocal] = useState('')
  const [error,setError] = useState('')
  const deadline = newsDeadline(news?.entry)
  const canExpire = news?.chinese && (news.entry.canExpire ?? news.entry.withdraw)
  const needsExpiry = !!deadline && !!news?.chinese
  function confirm(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (locked) return
    const runAt = beijingMinute(localTime)
    if (!(runAt > Date.now())) { setError('请选择晚于当前北京时间的发布时间。');return }
    if (news && localTime.slice(0,10) < news.entry.draft.publishedAt) {
      setError('计划发布日期不能早于稿件的刊发日。');return
    }
    if (needsExpiry && !expiresLocal) { setError('请明确新的整稿截止时间。');return }
    if (expiresLocal && (!canExpire || !(beijingMinute(expiresLocal) > runAt))) {
      setError('整稿截止时间须晚于发布时间。');return
    }
    if (deadline && !news?.chinese && runAt >= Date.parse(deadline)) {
      setError('英文发布时间须早于整稿截止时间。请先核对中文原稿的有效期。');return
    }
    submit({localTime,...(expiresLocal && {expiresLocal})})
  }
  return <Dialog title="安排定时发布" busy={locked} close={close}>
    {children}
    <form className={s.stack} onSubmit={confirm}>
      <label>计划发布（北京时间）
        <input type="datetime-local" required disabled={locked} value={localTime}
          min={news?.entry.draft.publishedAt ? news.entry.draft.publishedAt + 'T00:00' : undefined}
          onChange={e => {setLocalTime(e.target.value);setError('')}}/>
        {news && <small>不早于稿件刊发日 {news.entry.draft.publishedAt}</small>}
      </label>
      {deadline && <p>原截止时间　{scheduleTime(deadline)}（北京时间）。
        {needsExpiry ? '本次中文发布生效后按新截止时间执行。' : '单独发布英文沿用原截止时间。'}</p>}
      {canExpire && <label>整稿截止（北京时间{!needsExpiry && '，可选'}）
        <input type="datetime-local" required={needsExpiry} disabled={locked} value={expiresLocal}
          onChange={e => {setExpiresLocal(e.target.value);setError('')}}/>
        <small>设置后，届时整篇新闻的所有语言将停止公开。</small>
      </label>}
      {needsExpiry && !canExpire && <Notice tone="warning">续期需有整稿撤回权限，请交有权限的发布人核对。</Notice>}
      <Notice>按北京时间（{scheduleZone}）执行。到时重新核对权限、来源、版本和有效期，未通过将暂停发布。</Notice>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className={s.row}>
        <button type="button" disabled={locked} onClick={close}>返回核对</button>
        <button type="submit" className={s.primary} disabled={locked || needsExpiry && !canExpire}>确认排期</button>
      </div>
    </form>
  </Dialog>
}

type DeskProps = BuilderAccess & {
  site:SiteContext; pages?:PageSummary[]; news?:NewsLibrary; close:() => void
  initialScheduleId?:string
  check:(item:ScheduleItem) => (() => void)|undefined
}
export function ScheduleDesk(props:DeskProps) {
  const {site,news,pages,close,check} = props
  const {busy,denied,run} = useOperation(props)
  const operation = useReleaseRequest(props)
  const [items,setItems] = useState<ScheduleItem[]>()
  const [scheduleId,setScheduleId] = useState(props.initialScheduleId)
  const [error,setError] = useState('')
  const [receipt,setReceipt] = useState('')
  const [pending,setPending] = useState<ScheduleItem>()
  const locked = busy || operation.locked
  async function load() {
    setItems(undefined);setError('')
    const reply = await run({method:'GET',path:path(site.id)},false,20000)
    if (!reply) return
    if (reply.status !== 200 || !readList(reply.body,site.id)) {
      setError('未能读取本站排期，请重新读取。')
      return
    }
    setItems(reply.body.items.filter(row => !news || row.scope === 'news' || row.scope === 'newsDisplay'))
  }
  useEffect(() => { void load() },[])
  function name(item:ScheduleItem) {
    if (item.scope === 'page') return pages?.find(p => p.id === item.objectId)?.title || '页面 ' + item.objectId
    if (item.scope === 'news') return news?.entries.find(p => p.id === item.objectId)?.draft.title || '新闻 ' + item.objectId
    return scopes[item.scope]
  }
  async function cancel(row:ScheduleItem) {
    if (locked || row.state !== 'queued') return
    setReceipt('')
    await operation.submit(path(site.id),{action:'cancel',scheduleId:row.scheduleId,version:row.version},body => {
      if (!receiptMatches(body,site.id,row)) return false
      setReceipt('已取消计划 ' + row.scheduleId + ' · 事件 ' + body.eventId + '。公开版本保持不变。')
      void load()
      return true
    })
    setPending(undefined)
  }
  if (denied || operation.denied) return <NoAccess/>
  const visible = scheduleId ? items?.filter(row => row.scheduleId === scheduleId) : items
  return <Dialog title="计划与到期" size="wide" close={close} busy={busy || operation.busy || operation.awaitingLookup}>
    <div className={s.split}>
      <strong>{site.name} · {news ? '新闻与展示规则' : '审核发布'} · 北京时间（{scheduleZone}）</strong>
      <button type="button" disabled={locked} onClick={() => {operation.clear();setReceipt('');void load()}}>重新读取</button>
    </div>
    {operation.status}
    {receipt && <Notice tone="success">{receipt}</Notice>}
    {error && <Notice tone="warning">{error}</Notice>}
    {busy && <Notice>正在读取排期…</Notice>}
    {scheduleId && <div className={s.row}>
      <strong>交接事项 · 计划 {scheduleId}</strong>
      <button type="button" disabled={locked} onClick={() => setScheduleId(undefined)}>查看全部排期</button>
    </div>}
    {visible?.length === 0 && <p>{scheduleId ? '原排期已不在当前可见范围，请返回项目重新核对。' : '暂无可查看的排期。'}</p>}
    {visible?.map(row => {
      const review = check(row)
      return <article key={row.scheduleId} className={a.panel}>
        <header className={a.head}>
          <h3>{name(row)}{!!row.locales.length && ' · ' + row.locales.map(language).join('、')}</h3>
          <StatusBadge tone={row.state === 'paused' ? 'warning' : 'neutral'}>{states[row.state]}</StatusBadge>
        </header>
        <div className={a.body}>
          <p>计划发布　{scheduleTime(row.runAt)}{row.expiresAt && '　整稿截止　' + scheduleTime(row.expiresAt)}</p>
          <small>锁定版本 v{row.baseRevision} · 计划 {row.scheduleId}（第 {row.version} 版） · 更新于 {scheduleTime(row.updatedAt)} · 事件 {row.eventId}
            {row.publicationEventId && ' · 发布事件 ' + row.publicationEventId}</small>
          {row.message && <Notice tone={row.state === 'paused' ? 'warning' : 'info'}>{row.message}</Notice>}
          {row.state === 'queued' ? <div className={s.row}>
            <button type="button" disabled={locked} onClick={() => setPending(row)}>取消计划</button>
          </div> : review && <div className={s.row}>
            <button type="button" disabled={locked} onClick={review}>
              {row.expiresAt && (row.state === 'published' || row.state === 'expired') ? '回原稿检查续期' : '重新核对'}
            </button>
          </div>}
        </div>
      </article>
    })}
    {pending && <Dialog title="取消这次排期？" close={() => setPending(undefined)} busy={operation.busy}>
      <strong>{site.name} · {name(pending)} · 计划 {pending.scheduleId}</strong>
      <p>原定北京时间 {scheduleTime(pending.runAt)} 发布。只取消尚未执行的计划，公开版本和草稿保持不变。</p>
      <div className={s.row}>
        <button type="button" disabled={locked} onClick={() => setPending(undefined)}>保留计划</button>
        <button type="button" disabled={locked} className={s.danger} onClick={() => void cancel(pending)}>确认取消</button>
      </div>
    </Dialog>}
  </Dialog>
}
