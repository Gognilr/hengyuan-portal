'use client'

import React, { useEffect, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { useBusinessNavigation } from './BusinessNavigation'
import { IntakeHeader, useDeskLeave } from './IntakeWorkspace'
import type { IntakeSettings } from '../../../lib/intake/contract'
import { language, type BuilderRequest, type Issue } from './contracts'
import { IntakeLinks, type IntakeProps } from './IntakeLinks'
import { IntakeTable } from './IntakeTable'
import { contactIssue, initialDraft, intakeItems, intakeSettings, modeLabels, optionalLabel, routeIssue } from './intake-view'
import { same } from './merge'
import { accessLost, api, failure, isObject, issuesOf, numericId, requestKey } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import c from './intake-desk.module.css'
import i from './intake.module.css'

type Action = 'contacts' | 'routes' | 'cleanup'
type Confirm = Action | 'back' | 'reload'
type Attempt = { action: Action; command: BuilderRequest }
const titles = { contacts: '联系部门与 FAQ', routes: '渠道、表单与隐私' }
const operations = { contacts: '保存联系卡', routes: '保存受理规则', cleanup: '清理本批到期来件' }

export function IntakeManagement(props: IntakeProps) {
  if (!numericId(props.site.id) || !props.site.intake?.[props.view]) return <NoAccess />
  return <Workspace key={JSON.stringify([props.session.scopeKey, props.site.id, props.view])} {...props} />
}

function firstIssue(draft: IntakeSettings, view: IntakeProps['view']) {
  if (view === 'contacts') {
    for (const row of draft.contacts) {
      const issue = contactIssue(row)
      if (issue) return [language(row.locale), row.department || '部门联系卡', issue].join(' · ')
    }
  } else {
    for (const row of draft.routes) {
      const issue = routeIssue(row, draft)
      const position = draft.positions.find(p => p.placement === row.placement && p.locale === row.locale)
      if (issue) return [language(row.locale), position?.label || row.placement, issue].join(' · ')
    }
  }
}

function changes(base: IntakeSettings, draft: IntakeSettings, view: IntakeProps['view']) {
  function project(settings: IntakeSettings) {
    const rows = new Map<string, { title: string; detail: string; value: unknown }>()
    if (view === 'contacts') {
      for (const row of settings.contacts) {
        rows.set(row.locale + '/' + row.key, { title: language(row.locale) + ' · ' + row.department,
          detail: row.verified ? '核准公开' : '待核对', value: row })
      }
    } else {
      for (const row of settings.routes) {
        const position = settings.positions.find(p => p.locale === row.locale && p.placement === row.placement)
        const recipient = position?.recipients.find(person => person.id === row.recipientId)
        const extras = position && (position.kind === 'career' || position.kind === 'supplier') ? [
          row.optional.length ? '选填 ' + row.optional.map(key => optionalLabel(position.kind, key)).join('、') : '无额外选填项',
          row.optional.includes('attachment') ? '限 1 份 PDF，最大 2 MiB' : '不收附件',
          row.query ? '开放进度查询' : '不开放进度查询',
        ] : []
        rows.set(row.locale + '/' + row.placement, {
          title: language(row.locale) + ' · ' + (position?.label ?? row.placement),
          detail: row.mode !== 'open' ? modeLabels[row.mode] : !row.approved || !recipient ? '待核对' :
            [modeLabels.open, recipient.name, ...extras, '保留 ' + row.retentionDays + ' 天', '告知 ' + row.noticeVersion].join(' · '),
          value: row,
        })
      }
    }
    return rows
  }
  const previous = project(base), next = project(draft)
  return [...new Set([...previous.keys(), ...next.keys()])].flatMap(key => {
    const before = previous.get(key), after = next.get(key)
    if (same(before?.value, after?.value)) return []
    return [<li key={key}><strong>{after?.title || before?.title}</strong>
      <del>{before?.detail ?? '未设置'}</del><span>{after?.detail ?? '移除本条设置'}</span></li>]
  })
}

function Impact({ draft, view, base }: { draft: IntakeSettings; view: IntakeProps['view']; base?: IntakeSettings }) {
  const count = draft[view].length
  const enabled = view === 'contacts' ? draft.contacts.filter(row => row.verified).length :
    draft.routes.filter(row => row.mode === 'open' && row.approved).length
  return <div className={a.summary}>
    <strong>保存后立即应用于本站</strong>
    {view === 'contacts' ? <p>核准公开 {enabled} 条，未核准 {count - enabled} 条。移除或取消核准会收起对应的公开联系卡。</p>
      : <p>开放受理 {enabled} 个位置，其余位置不收新件。已收来件保留提交时的字段、告知版本与期限。</p>}
    <small>本次保存包含全部语言。未启用的语言和模块不会对外展示。</small>
    {base && <ul className={a.changes}>{changes(base, draft, view)}</ul>}
  </div>
}

function Workspace(props: IntakeProps) {
  const { site, request, session, view, onBack, backLabel } = props
  const nav = useBusinessNavigation()
  const path = api + '/sites/' + site.id + '/intake-settings'
  const configure = site.intake?.routes === true
  const [load, reload] = useState(0)
  const [base, setBase] = useState<IntakeSettings>()
  const [draft, setDraft] = useState<IntakeSettings>()
  const [failed, setFailed] = useState(false)
  const [confirm, setConfirm] = useState<Confirm>()
  const [attempt, setAttempt] = useState<Attempt>()
  const [waiting, setWaiting] = useState(false)
  const [stale, setStale] = useState(false)
  const [message, setMessage] = useState('')
  const [receipt, setReceipt] = useState('')
  const [issues, setIssues] = useState<Issue[]>([])
  const { busy, denied, run } = useOperation(props)
  const dirty = !!(draft && base && !same(base[view], draft[view]))
  const locked = busy || waiting || stale || !!attempt
  const issue = draft && firstIssue(draft, view)
  useLeaveWarning(!denied && (dirty || !!attempt))
  useDeskLeave(dirty || busy || waiting || !!attempt || !!confirm)

  function reset(next: IntakeSettings) {
    const initial = initialDraft(next)
    setBase(initial)
    setDraft(initial)
    setMessage('')
    setIssues([])
    setAttempt(undefined)
    setStale(false)
  }
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => { controller.abort(); setFailed(true) }, 30000)
    request({ method: 'GET', path }, controller.signal).then(reply => {
      if (controller.signal.aborted) return
      if (accessLost(reply.status)) return session.onAccessLost()
      if (reply.status === 200 && intakeSettings(reply.body, site.id, configure)) reset(reply.body)
      else setFailed(true)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) }).finally(() => clearTimeout(timer))
    return () => { controller.abort(); clearTimeout(timer) }
  }, [path, site.id, configure, request, session, load])

  if (denied) return <NoAccess />
  function refresh() {
    setBase(undefined)
    setDraft(undefined)
    setAttempt(undefined)
    setStale(false)
    setConfirm(undefined)
    setFailed(false)
    setReceipt('')
    setIssues([])
    setMessage('')
    reload(n => n + 1)
  }
  async function commit(action: Action) {
    if (busy || waiting || stale || !draft || !base) return
    const clear = action === 'cleanup'
    if (clear ? !configure || view !== 'routes' || dirty || !base.expired : action !== view || !dirty || issue) return
    const current: Attempt = attempt ?? { action, command: { method: 'POST', path, body: {
      requestId: requestKey(), baseRevision: base.revision, basis: base.basis, action,
      ...(!clear && { items: intakeItems(draft, view) }),
    } } }
    setAttempt(current)
    setWaiting(true)
    setReceipt('')
    setMessage('')
    setIssues([])
    try {
      const reply = await run(current.command, false, 30000)
      if (!reply) return
      setConfirm(undefined)
      const revision = base.revision + (clear ? 0 : 1)
      if (reply.status !== 200 || !isObject(reply.body) || reply.body.ok !== true ||
          reply.body.revision !== revision || clear && reply.body.cleared !== base.expired) {
        if (reply.status >= 400 && reply.status < 500) setAttempt(undefined)
        if (reply.status === 409) setStale(true)
        setIssues(issuesOf(reply.body) ?? [])
        setMessage(failure(reply.status ? reply : undefined))
        return
      }
      const fresh = await run({ method: 'GET', path }, false, 30000)
      if (!fresh) return
      setAttempt(undefined)
      if (fresh.status !== 200 || !intakeSettings(fresh.body, site.id, configure) || fresh.body.revision !== revision ||
          !clear && !same(fresh.body[view], intakeItems(draft, view))) {
        setMessage('收到操作回执，但尚未核对最新内容。请重新读取并核对本站设置。')
        setStale(true)
        return
      }
      reset(fresh.body)
      if (clear) nav?.refreshPending()
      setReceipt(clear ? '本批已清理 ' + base.expired + ' 件。' :
        '已应用本站' + (view === 'contacts' ? '联系卡' : '受理规则') + ' · v' + revision)
    } finally { setWaiting(false) }
  }

  return <section className={c.desk} aria-label={titles[view]}>
    <IntakeHeader active={view} locked={locked || dirty} onBack={onBack} backLabel={backLabel}/>
    <div className={s.studio + ' ' + a.shell + ' ' + i.settings + ' ' + i.layout}>
      <div className={s.split}>
        <h2>{titles[view]}</h2>
        <div className={s.row}>
          {(dirty || attempt) && <button type="button" disabled={waiting} onClick={() => setConfirm('back')}>
            <SymbolIcon name="arrow_back"/>{backLabel}</button>}
          <button type="button" className={s.primary} disabled={locked || !dirty || !!issue} onClick={() => setConfirm(view)}>
            <SymbolIcon name="save"/>{operations[view]}</button>
        </div>
      </div>
      {failed ? <Notice tone="warning">本站设置读取失败。<button type="button" onClick={refresh}>重新读取</button></Notice>
        : !base || !draft ? <p role="status">正在读取本站设置…</p> : <>
          <div className={s.split}>
            <IntakeLinks {...props} locked={locked || dirty} />
            <span className={a.scope}><SymbolIcon name="verified_user"/>仅限{site.name} · v{base.revision}</span>
          </div>
          {receipt && <Notice tone="success">{receipt}</Notice>}
          {message && <Notice tone="warning">{message}</Notice>}
          <IssueList issues={issues} />
          {issue && <Notice tone="warning">{issue}</Notice>}
          {(dirty || attempt || stale) && <div className={s.row}>
            {dirty && !locked && <button type="button" onClick={() => reset(base)}>放弃本次输入</button>}
            {attempt && <button type="button" disabled={waiting} onClick={() => void commit(attempt.action)}>原编号重试</button>}
            {(stale || attempt) && <button type="button" disabled={waiting} onClick={() => setConfirm('reload')}>重新读取</button>}
          </div>}
          <IntakeTable settings={draft} view={view} locked={locked} focus={props.focus} change={next => {
            if (locked) return
            setDraft(next); setReceipt(''); setMessage(''); setIssues([])
          }} />
          {dirty && <Impact draft={draft} view={view} />}
          {view === 'routes' && configure && <section className={a.panel}>
            <header className={a.head}><h2>到期清理</h2><small>本批 {base.expired} 件 · 每批最多 100 件</small></header>
            <div className={a.body}>
              <p>按收件时确定的期限处理。清理移除联系信息、提交内容、内部备注和对外答复，保留去重和经办审计记录。</p>
              <div className={s.row}>
                <button type="button" disabled={locked || dirty} onClick={refresh}>更新到期范围</button>
                <button type="button" className={s.danger} disabled={locked || dirty || !base.expired}
                  onClick={() => setConfirm('cleanup')}>{operations.cleanup}</button>
              </div>
            </div>
          </section>}
          {confirm && <Dialog title={confirm === 'back' ? '返回' + backLabel : confirm === 'reload' ? '重新读取' : operations[confirm]}
            busy={waiting} close={() => setConfirm(undefined)}>
            <strong>{site.name} · v{base.revision}</strong>
            {confirm === 'back' || confirm === 'reload' ?
              <p>本地输入将被清除。{attempt && '上次请求的结果尚未确认，请重新核对已保存的内容。'}</p>
              : confirm === 'cleanup' ? <Notice tone="warning">将清理本站已到期的 {base.expired} 件来件，清理后无法恢复原文。</Notice>
                : <Impact base={base} draft={draft} view={view} />}
            <div className={s.row}>
              <button type="button" disabled={waiting} onClick={() => setConfirm(undefined)}>取消</button>
              <button type="button" disabled={waiting} className={confirm === 'cleanup' ? s.danger : s.primary}
                onClick={() => confirm === 'back' ? onBack() : confirm === 'reload' ? refresh() : void commit(confirm)}>
                {confirm === 'back' ? '确认返回' : confirm === 'reload' ? '确认重新读取' :
                  confirm === 'cleanup' ? '确认清理' : '确认保存并应用'}</button>
            </div>
          </Dialog>}
        </>}
    </div>
  </section>
}
