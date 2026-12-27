'use client'

import React, { useState } from 'react'
import { Building2, Save, ShieldCheck } from 'lucide-react'
import type { ProjectChange, ProjectProfile, ProjectView } from '../../../lib/builder/project-contract'
import { transferTitles, type BuilderAccess, type SiteRow } from './contracts'
import { same } from './merge'
import { ProjectChecklist } from './ProjectChecklist'
import { ProjectHandover } from './ProjectHandover'
import {
  itemProblem, projectItems, projectLinks, projectPerson, projectRead, projectReceipt, validProfileLine, validProject,
  type ProjectAttempt, type ProjectDestinations, type ProjectTarget,
} from './project-view'
import { api, failure, isObject, issuesOf, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

type Props = BuilderAccess & {
  site:SiteRow; initial:ProjectView; backLabel:string; onBack:() => void; onReload:() => void
  destinations:ProjectDestinations; startHandover?:boolean; onPending:(target:ProjectTarget) => void
  onOffboard?:() => void
}
const panels = { profile:'项目概览', tasks:'交付清单', handover:'负责人交接' }
const states = { preparing:'交付准备中', offered:'等待接手', operating:'日常运营' }
const labels:Record<keyof ProjectProfile,string> = { goal:'业务目标', audience:'关键访客', scope:'交付范围' }
const profileKeys = Object.keys(labels) as (keyof ProjectProfile)[]

function reflected(before:ProjectView,change:ProjectChange,next:ProjectView) {
  if (change.action === 'save') return same(next.profile,change.profile) && same(projectItems(next),change.tasks)
  if (change.action === 'offer') return next.state === 'offered' && next.successorId === change.successorId
  if (change.action === 'accept') return next.state === 'operating' && next.ownerId === before.successorId
  if (change.action === 'claim') return !!next.ownerId && next.ownerId !== before.ownerId
  return next.state !== 'offered' && next.ownerId === before.ownerId
}

export function ProjectDesk(props:Props) {
  const {site,initial,onBack,onReload,destinations} = props
  const [view,setView] = useState(initial)
  const [profile,setProfile] = useState(initial.profile)
  const [items,setItems] = useState(() => projectItems(initial))
  const [panel,setPanel] = useState<keyof typeof panels>(props.startHandover || initial.state === 'offered' ? 'handover' : 'profile')
  const [editing,setEditing] = useState<number>()
  const [attempt,setAttempt] = useState<ProjectAttempt>()
  const [stale,setStale] = useState(false)
  const [warning,setWarning] = useState('')
  const [receipt,setReceipt] = useState('')
  const [leaving,setLeaving] = useState<'back'|'reload'>()
  const {busy,denied,run} = useOperation(props)
  const dirty = !same(profile,view.profile) || !same(items,projectItems(view))
  const locked = busy || stale || !!attempt
  const first = !view.ownerId && view.version === 0
  const invalidProfile = profileKeys.find(key => !validProfileLine(profile[key]))
  const invalidItem = items.findIndex(item => !!itemProblem(item,view))
  const missing = invalidItem >= 0 ? invalidItem : view.tasks.findIndex(task => task.problem)
  const unsaved = dirty || !!attempt
  const completed = items.filter(row => row.done).length
  useLeaveWarning(unsaved)
  if (denied || !site.permissions.project || view.siteId !== site.id) return <NoAccess />

  function reset(next:ProjectView) {
    setView(next)
    setProfile(next.profile)
    setItems(projectItems(next))
    setEditing(undefined)
    setWarning('')
    setAttempt(undefined)
    setStale(false)
  }
  async function submit(change:ProjectAttempt) {
    if (busy || stale || (attempt && change !== attempt)) return
    setAttempt(change)
    setReceipt('')
    setWarning('')
    const reply = await run({method:'POST',path:api + '/sites/' + site.id + '/project/write',body:change},false,20000)
    if (!reply) return
    const saved = projectReceipt(reply,site.id,change)
    if (!saved) {
      const code = isObject(reply.body) && reply.body.code
      if (reply.status >= 400 && reply.status < 500 && reply.status !== 408 && code !== 'RETRY_LATER') {
        setAttempt(undefined)
        setStale(reply.status === 409 || code === 'STALE')
        const issue = issuesOf(reply.body)?.[0]
        setWarning(issue?.message ?? failure(reply))
        if (issue?.path === '/profile') setPanel('profile')
        const index = view.tasks.findIndex(task => issue?.path === '/tasks/' + task.key)
        if (index >= 0) { setPanel('tasks'); setEditing(index) }
      } else setWarning('尚未确认交接记录的处理结果，请使用原编号重试。')
      return
    }
    const latest = await run(projectRead(site.id),false,20000)
    if (!latest) return
    if (latest.status !== 200 || !validProject(latest.body,site.id)) {
      setWarning('收到回执 ' + saved.eventId + '，尚未核对最新清单，请按原编号重试。')
      return
    }
    if (latest.body.version !== saved.version || !reflected(view,change,latest.body)) {
      setAttempt(undefined)
      setStale(true)
      setWarning('回执 ' + saved.eventId + ' 对应的内容与当前清单不一致，请保留本次输入后重新读取。')
      return
    }
    reset(latest.body)
    setReceipt(saved.message + ' · 第 ' + saved.version + ' 版 · 回执 ' + saved.eventId)
  }
  function request(change:ProjectChange) {
    if (!locked) void submit({...change,requestId:requestKey()})
  }
  function save() {
    if (!view.canEdit || (!first && !dirty) || invalidProfile || invalidItem >= 0) return
    const {goal,audience,scope} = profile
    request({action:'save',version:view.version,basis:view.basis,tasks:items,
      profile:{goal:goal.trim(),audience:audience.trim(),scope:scope.trim()}})
  }
  function focusMissing() {
    setPanel('tasks')
    setEditing(missing)
  }

  return <section className={s.studio + ' ' + a.shell} aria-label="项目概览与交付">
    <div className={a.inner}>
      <div className={s.split}>
        <div><small>工作台　/　{site.name}　/　项目交付</small><h1>项目概览与交付</h1></div>
        <div className={s.row}>
          <button type="button" disabled={busy} onClick={() => unsaved ? setLeaving('back') : onBack()}>
            <Building2 size={17} />{props.backLabel}</button>
          <button type="button" disabled={busy} onClick={() => unsaved ? setLeaving('reload') : onReload()}>重新读取</button>
          {view.canEdit && <button type="button" className={s.primary} onClick={save}
            disabled={locked || (!dirty && !first) || !!invalidProfile || invalidItem >= 0}>
            <Save size={17} />{first ? '由我负责并保存' : '保存项目清单'}</button>}
        </div>
      </div>
      <div className={s.split}>
        <nav className={a.tabs} aria-label="项目交付栏目">
          {(Object.keys(panels) as (keyof typeof panels)[]).map(key =>
            <button type="button" key={key} aria-pressed={panel === key} disabled={busy}
              onClick={() => setPanel(key)}>{panels[key]}</button>)}
        </nav>
        <span className={a.scope}><ShieldCheck size={16} />当前操作仅限{site.name}</span>
      </div>
      {receipt && <Notice tone="success">{receipt}</Notice>}
      {warning && <Notice tone="warning">{warning}</Notice>}
      {busy && <Notice>正在处理请求并核对最新清单…</Notice>}
      {attempt && !busy && <div className={s.row}>
        <button type="button" onClick={() => void submit(attempt)}>原编号重试</button>
        <small>重试前请勿重复发起交接。</small>
      </div>}
      {dirty && !locked && <div className={s.row}>
        <small>有尚未保存的修改。交接或前往其他栏目处理前，请先保存清单。</small>
        <button type="button" onClick={() => reset(view)}>放弃本次修改</button>
      </div>}
      {invalidProfile && panel !== 'profile' &&
        <Notice tone="warning">请回到项目概览核对“{labels[invalidProfile]}”。</Notice>}
      <div className={a.layout}>
        {panel === 'profile' && <section className={a.panel}>
          <header className={a.head}><h2>项目概览</h2><small>{view.environment} · {states[view.state]}</small></header>
          <div className={a.body}>
            {first && view.canEdit && <Notice>已按本站准备交付清单。首次保存后，由你负责这个项目。</Notice>}
            {profileKeys.map(key => <label key={key}>{labels[key]}
              <input value={profile[key]} readOnly={locked || !view.canEdit} maxLength={120}
                aria-invalid={!validProfileLine(profile[key])} onChange={e => setProfile({...profile,[key]:e.target.value})} />
            </label>)}
            <small>每项限 120 字，可分次补齐。请勿填写业务原文、网址或联系方式。</small>
            {invalidProfile && <Notice tone="warning">请检查“{labels[invalidProfile]}”，仅保留单行文字，移除链接、邮箱和特殊控制符。</Notice>}
            <div className={s.split}>
              <strong>交付清单 · 已核对 {completed} / {items.length} 项</strong>
              <button type="button" onClick={() => setPanel('tasks')}>查看交付清单</button>
            </div>
          </div>
        </section>}
        {panel === 'tasks' && <ProjectChecklist view={view} items={items} locked={locked}
          editing={editing} select={setEditing} update={setItems} destinations={locked || dirty ? {} : destinations} />}
        {panel === 'handover' && <ProjectHandover key={view.version} siteName={site.name} view={view}
          locked={locked || dirty} destinations={destinations} onRequest={request} onPending={props.onPending} />}
        <aside className={a.panel}>
          <header className={a.head}><h2>交接准备</h2><small>{view.version ? '第 ' + view.version + ' 版' : '尚未保存'}</small></header>
          <div className={a.body}>
            <div className={a.summary}><strong>{site.name} · {view.environment}</strong>
              <small>项目负责人　{projectPerson(view,view.ownerId)}</small>
              {view.successorId && <small>接手人　{projectPerson(view,view.successorId)}</small>}
            </div>
            {invalidItem >= 0 && <Notice tone="warning">{view.tasks[invalidItem].title} · {itemProblem(items[invalidItem],view)}</Notice>}
            {dirty ? <small>保存后重新核对交接条件。</small> : view.blockers.length ? <>
              <strong>交接前还需处理</strong>
              <ul>{view.blockers.map((text,i) => <li key={i}>{text}</li>)}</ul>
            </> : <p>{view.state === 'offered' ? '请接手人逐项确认。' : '交接前请核对未结事项与接手人。'}</p>}
            {missing >= 0 && (!dirty || invalidItem >= 0) &&
              <button type="button" disabled={busy} onClick={focusMissing}>核对{view.tasks[missing].title}</button>}
            {panel !== 'handover' && <button type="button" disabled={busy} onClick={() => setPanel('handover')}>
              {view.canAccept ? '查看待接手清单' : '查看未结事项与交接'}</button>}
            {(['proof','redesign'] as const).map(key => destinations[key] &&
              <button type="button" key={key} disabled={locked || dirty} onClick={destinations[key]}>{projectLinks[key]}</button>)}
            {site.permissions.offboard && props.onOffboard &&
              <button type="button" disabled={locked || dirty} onClick={props.onOffboard}>{transferTitles.offboard}</button>}
          </div>
        </aside>
      </div>
      {leaving && <Dialog title={leaving === 'reload' ? '重新读取项目？' : '离开项目？'} close={() => setLeaving(undefined)}>
        <p>{attempt ? '上次请求结果仍待核对。离开后请先读取最新清单，避免重复操作。' :
          '本次未保存的修改将被放弃。'}</p>
        <div className={s.row}>
          <button type="button" onClick={() => setLeaving(undefined)}>留在项目</button>
          <button type="button" className={s.primary} onClick={leaving === 'reload' ? onReload : onBack}>
            {leaving === 'reload' ? '重新读取' : '确认离开'}</button>
        </div>
      </Dialog>}
    </div>
  </section>
}
