'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, ShieldCheck } from 'lucide-react'
import {
  canEdit, canManage, language, type BuilderAccess, type Issue, type PageTarget,
  type PublicationReceipt, type PublishScope, type SelectedTarget, type SiteContext,
} from './contracts'
import { api, failure, isObject, isRevision, issuesOf, numericId, publicationReceipt, requestKey, targetKey } from './transport'
import { PublicationRecovery } from './PublicationRecovery'
import { pendingRelease, sameRelease, type PublicationAttempt } from './publication-journal'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation, type IssueDestination } from './ui'
import s from './studio.module.css'

export type PublishProps = BuilderAccess & {
  site: SiteContext
  /** All stored drafts selected for first publication, or one page / appearance. */
  scope: PublishScope
  targets: SelectedTarget[]
  dirty: boolean
  onLocate?: (issue: Issue) => void
  describeIssue?: (issue: Issue) => IssueDestination
  onPublished: (receipt: PublicationReceipt) => void
  onRefresh?: () => void
  onClose: () => void
}

const names = { first: '首次发布', page: '发布此页', appearance: '仅发布外观' }
function matches(scope: PublishScope, site: SiteContext, targets: SelectedTarget[]) {
  if (!numericId(site.id) || !site.locales.includes('zh') || !targets.length ||
    new Set(targets.map(targetKey)).size !== targets.length ||
    targets.some(t => t.siteId !== site.id || !numericId(t.id) || !isRevision(t.revision) ||
      (t.kind === 'site' && (t.id !== site.id || t.revision !== site.revision)))) return false
  if (scope === 'first') {
    return site.state === 'staging' && !site.published && targets.some(t => t.kind === 'site') &&
      targets.some(t => t.kind === 'page')
  }
  return site.state === 'active' && site.published && targets.length === 1 &&
    (scope === 'page' ? targets[0].kind === 'page' : targets[0].kind === 'site')
}

export function PublishPanel(props: PublishProps) {
  const { site, scope, session, targets } = props
  if (!(scope === 'page' ? canEdit(session.role) && site.permissions.singlePage :
    canManage(session.role) && site.permissions.publish) || !matches(scope, site, targets)) return <NoAccess />
  // Any data change must discard the previous check and its confirmation.
  return <Publication key={JSON.stringify([session.scopeKey, site.id, site.revision, site.locales, scope, targets, props.dirty])} {...props} />
}

function Publication(props: PublishProps) {
  const { site, scope, targets, onLocate, onClose, dirty } = props
  const { run, busy: posting, denied } = useOperation(props)
  const journal = props.session.publications
  const lock = useRef<AbortController | null>(null)
  const [sending, setSending] = useState(false)
  const busy = sending || posting
  const [issues, setIssues] = useState<Issue[]>([])
  const [message, setMessage] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [dialog, setDialog] = useState(false)
  const [checked, setChecked] = useState<Record<string, number>>()
  const [recovery, setRecovery] = useState<PublicationAttempt | undefined>(() => journal?.forSite(site.id))
  const [retry, setRetry] = useState<PublicationAttempt>()
  useLayoutEffect(() => () => { lock.current?.abort() }, [])
  useLeaveWarning(sending || !!retry && (!journal || journal.volatile(retry)))
  const [receipt, setReceipt] = useState<PublicationReceipt>()
  const data = {
    scope, targets: targets.map(({ kind, id }): PageTarget => ({ kind, id })), locales: site.locales,
  }
  const root = api + '/sites/' + site.id
  const warnings = issues.some(i => i.severity === 'warning')

  async function check() {
    if (busy || dirty || recovery || receipt) return
    if (retry && (retry.expires <= Date.now() || !sameRelease(retry, site, scope, targets))) {
      setRecovery(retry)
      return
    }
    setChecked(undefined); setIssues([]); setConfirmed(false); setMessage('')
    const reply = await run({ method: 'POST', path: root + '/check', body: data }, false, 15_000)
    if (!reply) return
    const found = issuesOf(reply.body)
    setIssues(found ?? [])
    if (reply.status !== 200 || !isObject(reply.body) || !found) { setMessage(failure(reply)); return }
    const revisions = reply.body.revisionSet
    if (!isObject(revisions) || Object.keys(revisions).length !== targets.length ||
      !targets.every(t => revisions[targetKey(t)] === t.revision)) {
      setIssues([])
      setMessage('检查结果与当前版本不一致。请重新载入变更，再执行检查。')
      return
    }
    if (reply.body.canPublish !== true || found.some(i => i.severity === 'error')) {
      setMessage('检查未通过。草稿仍保留，修正后请重新检查。')
      return
    }
    setChecked(revisions as Record<string, number>)
  }
  async function publish() {
    if (busy || lock.current || dirty || receipt || recovery || !checked || (warnings && !confirmed) || !dialog) return
    const controller = new AbortController()
    lock.current = controller
    setSending(true)
    const entry = retry ?? pendingRelease(site, scope, targets, requestKey())
    try {
      const saved = await journal?.save(entry, controller.signal, site)
      if (controller.signal.aborted) return
      if (saved === 'blocked' || entry.expires <= Date.now() || !sameRelease(entry, site, scope, targets)) {
        setChecked(undefined); setDialog(false); setConfirmed(false)
        const other = journal?.forSite(site.id)
        if (other || retry) setRecovery(other ?? retry)
        else setMessage('当前请求范围无法确认，本次未提交。请刷新工作台后重新核对。')
        return
      }
      const reply = await run({ method: 'POST', path: root + '/publish',
        body: { ...data, requestId: entry.requestId, revisionSet: checked } }, false, 30_000)
      if (!reply || controller.signal.aborted) return
      setDialog(false); setChecked(undefined); setConfirmed(false); setMessage(''); setIssues([])
      const result = publicationReceipt(reply, site.slug, data.targets, checked)
      if (result) {
        journal?.forget(entry)
        setRetry(undefined); setReceipt(result)
        return
      }
      // Only a definitive first-attempt rejection ends local tracking.
      // A timeout, malformed receipt or a prior uncertain write still needs lookup.
      if (!retry && [400, 409, 422].includes(reply.status) && isObject(reply.body) &&
          typeof reply.body.code === 'string' && ['FORMAT', 'STALE', 'PUBLISH_BLOCKED', 'INVALID_PLAN',
            'SCOPE_VIOLATION'].includes(reply.body.code)) {
        journal?.forget(entry)
        setIssues(issuesOf(reply.body) ?? [])
        setMessage(failure(reply) + ' 草稿保留，未确认发布。')
        return
      }
      setRecovery(entry); setRetry(undefined)
    } finally {
      if (!controller.signal.aborted) {
        lock.current = null
        setSending(false)
      }
    }
  }

  if (denied) return <NoAccess />
  if (recovery) return <section className={s.studio} aria-label="核对发布结果">
    <PublicationRecovery {...props} site={site} entry={recovery} refresh={props.onRefresh ?? onClose} back={onClose}
      retry={!dirty && sameRelease(recovery, site, scope, targets) ? () => {
        setRetry(recovery); setRecovery(undefined)
        setMessage(''); setIssues([]); setChecked(undefined); setConfirmed(false)
      } : undefined} />
  </section>
  return <section className={s.studio} aria-label="发布中心">
    <div className={s.panel}>
      <div className={s.split}><h2>{names[scope]}</h2><small>{site.name} · {site.locales.map(language).join('、')} · {props.session.account}</small></div>
      {receipt ? <>
        <Notice tone="success">发布完成 · 事件 {receipt.eventId}</Notice>
        <ul>{receipt.objects.map(t => <li key={targetKey(t)}>
          {targets.find(original => targetKey(original) === targetKey(t))?.name} · 已发布 v{t.revision}
        </li>)}</ul>
        <div className={s.row}>
          <a href={receipt.visitorPath} target="_blank" rel="noreferrer">打开访客页面 <ArrowUpRight size={16} /></a>
          <button type="button" className={s.primary} onClick={() => props.onPublished(receipt)}>返回并刷新</button>
        </div>
      </> : <>
        <p>{scope === 'first' ? '完成全部页面与导航发布后，网站才会对访客开放。' : scope === 'appearance'
          ? '只更新主题、品牌色与外壳。其他未发字段若不能保留，将阻止本次发布。'
          : '只发布下方页面。共享结构和同一文档内的所有语言会一起生效。'}</p>
        <ul className={s.summaryRows}>
          {targets.map(t => <li key={targetKey(t)}>
            <strong>{t.name} · v{t.revision}</strong>
            <span>{t.changes.join('、') || '无额外差异说明'}</span>
          </li>)}
        </ul>
        {dirty && <Notice tone="warning">还有未保存的输入。请先保存草稿。</Notice>}
        {message && <Notice tone="danger">{message}</Notice>}
        {retry && <Notice tone="warning">将以原请求编号 <code>{retry.requestId}</code> 续办，请重新检查并确认同一批版本。</Notice>}
        <IssueList issues={issues} onLocate={busy ? undefined : onLocate} describe={busy ? undefined : props.describeIssue} />
        {checked && <Notice tone="success">已核对目标与基础版本。确认提交后，服务器将再次检查。</Notice>}
        {checked && warnings && <label className={s.check}><input type="checkbox" checked={confirmed}
          disabled={busy} onChange={e => setConfirmed(e.target.checked)} />我已查看并接受以上提示</label>}
        <div className={s.row}>
          <button type="button" disabled={busy} onClick={onClose}>返回编辑</button>
          <button type="button" disabled={busy || dirty} className={!checked ? s.primary : ''}
            onClick={() => void check()}><ShieldCheck size={16} />{busy ? '检查中…' : checked ? '重新检查' : '发布前检查'}</button>
          {checked && <button type="button" className={s.primary} disabled={busy || dirty || (warnings && !confirmed)}
            onClick={() => setDialog(true)}>{retry ? '续办原请求' : '核对并发布'}</button>}
        </div>
      </>}
      {dialog && <Dialog title={'确认' + names[scope] + '？'} close={() => setDialog(false)} busy={busy}>
        <p>{site.name} · {site.locales.map(language).join('、')} · 共 {targets.length} 个目标</p>
        <ul>{targets.map(t => <li key={targetKey(t)}>{t.name} · v{t.revision}</li>)}</ul>
        <p>变更会对访客生效。需要恢复时将先创建新的草稿。</p>
        <div className={s.row}>
          <button type="button" disabled={busy} onClick={() => setDialog(false)}>暂不发布</button>
          <button type="button" className={s.primary} disabled={busy} onClick={() => void publish()}>
            {busy ? '正在提交…' : retry ? '使用原编号续办' : '确认发布'}
          </button>
        </div>
      </Dialog>}
    </div>
  </section>
}

export type RestoreProps = BuilderAccess & {
  site: SiteContext
  version: import('./contracts').HistoryVersion
  dirty: boolean
  onClose: () => void
  onRestored: (revision: number) => void
}

export function RestorePanel(props: RestoreProps) {
  const { site, version, session } = props
  if (!site.permissions.history || !canManage(session.role) || !site.permissions.configure ||
    version.siteId !== site.id || !numericId(site.id) || !numericId(version.objectId) ||
    !isRevision(version.baseRevision) || (version.scope === 'appearance' && version.objectId !== site.id)) return <NoAccess />
  return <Restore key={JSON.stringify([session.scopeKey, version, props.dirty, site.revision])} {...props} />
}

function Restore(props: RestoreProps) {
  const { site, version, dirty, onClose, onRestored } = props
  const { busy, run, denied } = useOperation(props)
  const [dialog, setDialog] = useState(false)
  const [pending, setPending] = useState<string>()
  const [result, setResult] = useState<number>()
  const [issues, setIssues] = useState<Issue[]>([])
  const [message, setMessage] = useState('')
  const bilingualPage = version.scope === 'page' && site.locales.length > 1
  const chineseOnly = version.scope === 'page' && version.restoreLocale === 'zh'
  const blocked = dirty || !!version.unavailable.length || !version.fields.length ||
    (bilingualPage && !chineseOnly)
  const scopeMessage = version.scope === 'appearance'
    ? '只恢复外观到草稿。导航、联系方式和业务内容不变。'
    : chineseOnly
      ? '只恢复列出的中文文字。英文和共享结构不变。'
      : '只生成当前页的新草稿。已撤回资料的下载权限不会恢复。'
  async function apply() {
    if (busy || result || !dialog || blocked) return
    const id = pending ?? requestKey()
    setPending(id)
    const reply = await run({
      method: 'POST', path: api + '/sites/' + site.id + '/restore',
      body: { scope: version.scope, objectId: version.objectId, versionId: version.versionId,
        baseRevision: version.baseRevision, requestId: id },
    })
    if (!reply) return
    setDialog(false)
    const found = issuesOf(reply.body)
    setIssues(found ?? [])
    const data = reply.body
    if (reply.status === 200 && found && isObject(data) && isRevision(data.revision) &&
      data.revision > version.baseRevision && Array.isArray(data.diff) && data.diff.length) {
      setMessage(''); setPending(undefined); setResult(data.revision); return
    }
    if (reply.status >= 400 && reply.status < 500) setPending(undefined)
    setMessage(failure(reply.status ? reply : undefined))
  }
  if (denied) return <NoAccess />
  return <section className={s.studio} aria-label="恢复历史版本">
    <div className={s.panel}>
      <h2>{version.scope === 'appearance' ? '恢复外观' : '恢复页面'} · {version.title}</h2>
      <p>{site.name} · {site.locales.map(language).join('、')} · 当前 v{version.baseRevision}</p>
      <p>历史版本 {version.versionId} · {version.createdAt} · {version.author}</p>
      <ul className={s.summaryRows}>
        {version.fields.map((field, index) => <li key={index}>
          <strong>{field.label}</strong><span>当前草稿：{field.current}</span><span>历史值：{field.historical}</span>
        </li>)}
      </ul>
      {version.unavailable.map((item, i) => <Notice key={i} tone="danger">{item}</Notice>)}
      {dirty && <Notice tone="warning">请先处理未保存的编辑。</Notice>}
      {!version.fields.length && !version.unavailable.length && <p>没有可提交的恢复项。</p>}
      {!version.unavailable.length && version.fields.length > 0 &&
        (bilingualPage && !chineseOnly ? <Notice tone="warning">此版本没有可单独恢复的中文范围。</Notice> :
          <Notice>{scopeMessage}</Notice>)}
      {message && <Notice tone="danger">{message}</Notice>}
      <IssueList issues={issues} />
      {result ? <>
        <Notice tone="success">已生成 v{result} 草稿，未改变公开版本。请重新检查再发布。</Notice>
        <button type="button" onClick={() => onRestored(result)}>查看新草稿</button>
      </> : <div className={s.row}><button type="button" disabled={busy} onClick={onClose}>取消</button>
        <button type="button" disabled={blocked || busy} onClick={() => setDialog(true)}>
          {pending ? '重试原请求' : '恢复为新草稿'}</button></div>}
      {dialog && <Dialog title="将历史版本恢复为新草稿？" close={() => setDialog(false)} busy={busy}>
        <p>只生成新草稿，当前公开版本不变。</p>
        <p>{scopeMessage}</p>
        <div className={s.row}>
          <button type="button" onClick={() => setDialog(false)} disabled={busy}>取消</button>
          <button type="button" className={s.primary} disabled={busy} onClick={() => void apply()}>
            {busy ? '正在恢复…' : '确认生成草稿'}
          </button>
        </div>
      </Dialog>}
    </div>
  </section>
}
