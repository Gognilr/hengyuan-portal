'use client'

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { History, Pencil, ShieldCheck } from 'lucide-react'
import { useStudioLeave } from './StudioHeader'
import {
  canCheckRelease, canPublish, canReadHistory, canRestoreHistory, language, type BuilderAccess, type Issue, type PageTarget,
  type Locale, type PageSummary,
  type PublicationReceipt, type PublishScope, type SelectedTarget, type SiteContext,
} from './contracts'
import { api, failure, isObject, isRevision, issuesOf, numericId, publicationReceipt, requestKey, targetKey } from './transport'
import { PublicationRecovery } from './PublicationRecovery'
import { useReleaseRequest } from './ReleaseRequest'
import { createSchedule, ScheduleDialog, scheduleTime, type ScheduleTime } from './ReleaseSchedule'
import { useRestorePreview } from './RestorePreview'
import { changeStates, fieldName, reviewReceipt, validLocales, validReleaseCheck, type ReviewAction } from './release-view'
import type { ReleaseCheck, ReleaseField } from '../../../lib/builder/publication-contract'
import { CandidateComparison, type CheckedPage } from './CandidateComparison'
import { NavigationComparison, readNavigationComparison, type CheckedNavigation } from './NavigationComparison'
import { pendingRelease, sameRelease, type PublicationAttempt } from './publication-journal'
import type { ImageImpact } from '../../../lib/builder/image-release'
import { devices, scopes } from '../../../lib/builder/image-slots'
import { encodeRouteSlug } from '../../../lib/site/routes'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation, type IssueDestination } from './ui'
import s from './studio.module.css'
import n from './navigation-review.module.css'
import c from './candidate-comparison.module.css'

export type PublishProps = BuilderAccess & {
  site: SiteContext
  /** First publication, one page, or exactly one independent site domain. */
  scope: PublishScope
  targets: SelectedTarget[]
  pages?:PageSummary[]
  candidateId?:string
  changeId?:string
  onReleases?:() => void
  onHistory?:() => void
  onField?:(field:ReleaseField) => void
  onEdit?:(pageId:string,locale:Locale) => void
  dirty: boolean
  onLocate?: (issue: Issue) => void
  describeIssue?: (issue: Issue) => IssueDestination
  onPublished: (receipt: PublicationReceipt) => void
  onRefresh?: () => void
  onClose: () => void
}

const names = { first: '首次发布', page: '发布此页', appearance: '仅发布外观', navigation: '仅发布导航',footer:'仅发布页脚版权' }
const leaveReview = (go: () => void) => go()

export function ReleaseHeading({site,title,children}:{
  site:SiteContext; title:'发布中心'|'历史与恢复'; children?:React.ReactNode
}) {
  return <header className={n.heading}>
    <div>
      <small className={n.crumb}><span>工作台　/　</span><b>{site.name}</b>　/　审核发布</small>
      <h1>{title}</h1>
    </div>
    {children && <div className={n.actions}>{children}</div>}
  </header>
}
const actions = { submit:'提交核对', approve:'核对通过', return:'退回到字段', withdraw:'撤回送审' }
function readCandidates(input:unknown,site:SiteContext,targets:SelectedTarget[],versions:Record<string,unknown>) {
  if (!Array.isArray(input)) return
  const seen = new Set<string>()
  const rows: CheckedPage[] = []
  for (const item of input) {
    if (!isObject(item) || !numericId(item.pageId) || (item.locale !== 'zh' && item.locale !== 'en') ||
        !site.locales.includes(item.locale) || !targets.some(t => t.kind === 'page' && t.id === item.pageId) ||
        typeof item.candidateId !== 'string' || !/^[a-f0-9]{64}$/.test(item.candidateId) ||
        !isObject(item.revisionSet) || !Object.values(item.revisionSet).every(isRevision) ||
        item.revisionSet['page/' + item.pageId] !== versions['page/' + item.pageId] ||
        item.revisionSet['site/' + site.id] !== site.revision || !Array.isArray(item.changes) ||
        !item.changes.every(row => isObject(row) && typeof row.label === 'string' &&
          typeof row.before === 'string' && typeof row.after === 'string')) return
    const key = 'candidate/' + item.pageId + ':' + item.locale
    if (seen.has(key) || versions[key + ':' + item.candidateId] !== 1) return
    seen.add(key)
    rows.push({pageId:item.pageId,locale:item.locale,candidateId:item.candidateId,
      revisionSet:item.revisionSet as Record<string,number>,changes:item.changes})
  }
  if (seen.size !== targets.filter(t => t.kind === 'page').length * site.locales.length ||
      seen.size !== Object.keys(versions).filter(k => k.startsWith('candidate/')).length) return
  return rows
}
const deviceLabel = {common:'通用',desk:'电脑',tablet:'平板',phone:'手机'}
function validView(value:unknown) {
  return value === null || isObject(value) && isRevision(value.media) &&
    [value.x,value.y].every(v => typeof v === 'number' && v >= 0 && v <= 1)
}
function imageView(value:ImageImpact['changes'][number]['before']) {
  return value ? '#' + value.media + '（' + Math.round(value.x*100) + '%，' + Math.round(value.y*100) + '%）' : '无可用图'
}
function validImpact(value: unknown,targets: SelectedTarget[]): value is ImageImpact {
  return isObject(value) && targets.some(t => t.kind === 'page' && t.id === value.pageId) &&
    typeof value.label === 'string' && typeof value.blockKey === 'string' && typeof value.slot === 'string' &&
    devices.some(d => d === value.device) && scopes.some(s => s === value.scope) && isRevision(value.revision) &&
    [value.before,value.after].every(id => id === null || isRevision(id)) &&
    Array.isArray(value.views) && value.views.every(v => typeof v === 'string' && /^(zh|en)\/(desk|tablet|phone)$/.test(v)) &&
    Array.isArray(value.changes) && value.changes.length === value.views.length &&
    value.changes.every(item => isObject(item) && typeof item.view === 'string' && /^(zh|en)\/(desk|tablet|phone)$/.test(item.view) &&
      validView(item.before) && validView(item.after))
}
function impactView(view: string) {
  const [locale,screen] = view.split('/')
  return (locale === 'en' ? '英文' : '中文') + deviceLabel[screen as keyof typeof deviceLabel]
}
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
  if (!canCheckRelease(site,scope,props.pages,targets[0]?.id) || !matches(scope,site,targets) ||
      props.changeId !== undefined && !numericId(props.changeId)) return <NoAccess />
  // Any data change must discard the previous check and its confirmation.
  return <Publication key={JSON.stringify([session.scopeKey,site.id,site.revision,site.locales,scope,targets,props.dirty,
    props.candidateId,props.changeId,site.permissions])} {...props} />
}

function Publication(props: PublishProps) {
  const { site, scope, targets, onLocate, onClose, dirty } = props
  const { run, busy: posting, denied } = useOperation(props)
  const journal = props.session.publications
  const lock = useRef<AbortController | null>(null)
  const [sending, setSending] = useState(false)
  const operation = useReleaseRequest(props)
  const busy = sending || posting || operation.locked
  const publisher = canPublish(site,scope,targets[0].id)
  const [action,setAction] = useState<ReviewAction>()
  const [path,setPath] = useState('')
  const [review,setReview] = useState<ReturnType<typeof reviewReceipt>>()
  const [release,setRelease] = useState<ReleaseCheck>()
  const [issues, setIssues] = useState<Issue[]>([])
  const [message, setMessage] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [confirmedLocales,setConfirmedLocales] = useState<Locale[]>([])
  const [dialog, setDialog] = useState<'publish'|'schedule'|false>(false)
  const [scheduled,setScheduled] = useState('')
  const [checked, setChecked] = useState<Record<string, number>>()
  const [navigation,setNavigation] = useState<CheckedNavigation>()
  const [candidates,setCandidates] = useState<CheckedPage[]>([])
  const [selection,setSelection] = useState(0)
  const active = candidates[selection]
  const selectedPage = props.pages?.find(page => page.id === active?.pageId)
  const changed = useCallback(() => {
    setChecked(undefined); setDialog(false); setConfirmed(false); setCandidates([]); setImpacts([])
    setAction(undefined); setRelease(undefined); setNavigation(undefined)
    setMessage('预览依赖已变化，请重新读取页面并检查本次发布。')
  },[])
  const [impacts,setImpacts] = useState<ImageImpact[]>([])
  const [affected,setAffected] = useState(site.locales)
  const [recovery, setRecovery] = useState<PublicationAttempt | undefined>(() => journal?.forSite(site.id))
  const [retry, setRetry] = useState<PublicationAttempt>()
  useStudioLeave(busy || denied || operation.denied || dirty || action || dialog || recovery || retry ? false : leaveReview)
  useLayoutEffect(() => () => { lock.current?.abort() }, [])
  useLeaveWarning(sending || !!retry && (!journal || journal.volatile(retry)))
  const [receipt, setReceipt] = useState<PublicationReceipt>()
  const data = {
    scope, targets: targets.map(({ kind, id }): PageTarget => ({ kind, id })), locales: site.locales,
  }
  const root = api + '/sites/' + site.id
  const change = release?.change
  const returned = change?.state === 'returned' && change.fields.find(f => f.path === change.path)
  const address = '/sites/' + encodeURIComponent(site.slug) +
    (scope === 'page' && targets[0].slug && targets[0].slug !== 'home' ? '/' + encodeRouteSlug(targets[0].slug) : '')
  const warnings = issues.some(i => i.severity === 'warning')
  const needsConfirmation = (warnings && !confirmed) ||
    ((scope === 'navigation' || affected.length > 1) && !affected.every(locale => confirmedLocales.includes(locale)))
  function invalidate() {
    setAction(undefined); setDialog(false); setChecked(undefined); setConfirmed(false); setNavigation(undefined)
    setRelease(undefined); setCandidates([]); setImpacts([]); setIssues([]); setConfirmedLocales([]); setPath('')
  }
  useLayoutEffect(() => {
    if (!release || busy) return
    const timer = setTimeout(() => {
      invalidate()
      setMessage('本次确认已过期。请重新检查版本和影响范围。')
    },Math.max(0,Date.parse(release.expiresAt) - Date.now()))
    return () => clearTimeout(timer)
  },[release,busy])
  function expired() {
    if (release && Date.parse(release.expiresAt) > Date.now()) return false
    invalidate()
    setMessage('本次确认已过期，请重新检查。')
    return true
  }

  async function check() {
    if (busy || dirty || recovery || receipt || scheduled) return
    if (retry && (retry.expires <= Date.now() || !sameRelease(retry, site, scope, targets))) {
      setRecovery(retry)
      return
    }
    const changeId = retry?.changeId ?? review?.changeId ?? props.changeId
    invalidate(); setMessage(''); setAffected(site.locales); setSelection(0); operation.clear()
    const reply = await run({ method: 'POST',path: root + (publisher ? '/check' : '/submit-check'),
      body: { ...data,...(props.candidateId && {candidateId:props.candidateId}),...(changeId && {changeId}) } }, false, 15_000)
    if (!reply) return
    const found = issuesOf(reply.body)
    setIssues(found ?? [])
    if (reply.status !== 200 || !isObject(reply.body) || !found) { setMessage(failure(reply)); return }
    if (reply.body.canPublish !== true || found.some(i => i.severity === 'error')) {
      setMessage('检查未通过。草稿仍保留，修正后请重新检查。')
      return
    }
    const {release:decision,affectedLocales} = reply.body
    if (!validReleaseCheck(decision,site,scope,data.targets,changeId,address) || Date.parse(decision.expiresAt) <= Date.now() ||
        !validLocales(affectedLocales) || !affectedLocales.every(lang => site.locales.includes(lang)) ||
        !publisher && (decision.canReview || decision.canConfirm)) {
      setMessage('无法确认本次变更、授权或语言范围，请重新读取后再检查。')
      return
    }
    const revisions = reply.body.revisionSet
    const confirmation = isObject(revisions) && Object.keys(revisions).find(key => /^confirmation\/[a-f0-9]{64}$/.test(key))
    const stamp = isObject(revisions) && Object.keys(revisions).find(key => /^photo\/[a-f0-9]{64}$/.test(key))
    const render = isObject(revisions) && Object.keys(revisions).find(key => /^render\/[a-f0-9]{64}$/.test(key))
    const menu = isObject(revisions) && Object.keys(revisions).find(key => /^navigation\/[a-f0-9]{64}$/.test(key))
    const route = isObject(revisions) && Object.keys(revisions).find(key => /^route\/[a-f0-9]{64}$/.test(key))
    if (!isObject(revisions) || !confirmation || !Object.entries(revisions).every(([key,value]) => isRevision(value) &&
        (key === confirmation ? value === 1 : scope === 'navigation' ? key === 'site/' + site.id || key === 'links/' + site.id ||
          /^(page|destination)\/[1-9]\d*$/.test(key) || key === menu && value === 1 :
        targets.some(t => targetKey(t) === key) || scope === 'page' && key === route && value === 1 || !!render && (key === render ||
          /^candidate\/[1-9]\d*:(zh|en):[a-f0-9]{64}$/.test(key)) || !!stamp && (key === stamp ||
          /^(placement|asset|license|link)\/[a-z0-9.:-]+$/.test(key)))) ||
      scope === 'navigation' && (!menu || props.candidateId && menu !== 'navigation/' + props.candidateId) ||
      !targets.every(t => revisions[targetKey(t)] === t.revision)) {
      setMessage('检查结果与当前版本不一致。请重新载入变更，再执行检查。')
      return
    }
    if (retry && (retry.imageCheck !== (stamp || undefined) || retry.renderCheck !== (render || undefined) ||
        retry.navigationCheck !== (menu || undefined) || retry.routeCheck !== (route || undefined) ||
        retry.confirmation !== confirmation || retry.changeId !== decision.change?.changeId ||
        retry.affected?.join() !== affectedLocales.join() || !decision.canConfirm)) {
      setRetry(undefined); setRecovery(retry)
      return
    }
    if (scope === 'navigation') {
      const comparison = readNavigationComparison(reply.body,site.locales)
      if (!comparison) {
        setMessage('未能核对完整的公开菜单、导航草稿或受影响语言。请重新读取后再检查。')
        return
      }
      setNavigation(comparison)
    }
    if (stamp) {
      const {imageImpacts} = reply.body
      if (!Array.isArray(imageImpacts) || !imageImpacts.every((row): row is ImageImpact => validImpact(row,targets))) {
        setMessage('图片影响范围不完整，请重新检查。')
        return
      }
      setImpacts(imageImpacts)
    }
    if (scope === 'first' || scope === 'page') {
      const rows = render && readCandidates(reply.body.candidates,site,targets,revisions)
      if (!rows || !rows.length) { changed(); return }
      if (props.candidateId) {
        const selected = rows.findIndex(row => row.candidateId === props.candidateId)
        if (selected < 0) { changed(); return }
        setSelection(selected)
      }
      setCandidates(rows)
    }
    setChecked(revisions as Record<string, number>); setAffected(affectedLocales); setRelease(decision); setReview(undefined)
  }
  async function decide() {
    if (busy || dirty || retry || receipt || recovery || !action || !release || !checked || expired()) return
    if (action === 'submit' ? !release.canSubmit : !change || !release.canReview || !change.canReview) return
    if (action === 'return' ? !release.fields.some(f => f.path === path) : needsConfirmation) return
    await operation.submit(root + '/changes',{
      ...data,locales:affected,revisionSet:checked,action,
      ...(action !== 'submit' && change && {changeId:change.changeId,version:change.version}),
      ...(action === 'return' && {path}),
    },body => {
      const result = reviewReceipt(body,action,change)
      if (!result) return false
      setReview(result)
      return true
    })
    invalidate()
  }
  async function publish(time?:ScheduleTime) {
    if (busy || lock.current || dirty || receipt || scheduled || recovery || !checked || !publisher || !release?.canConfirm ||
        needsConfirmation || (scope === 'navigation' && !navigation) || dialog !== (time ? 'schedule' : 'publish') || expired()) return
    if (time) {
      if (retry) return
      await createSchedule(operation,site.id,{...data,locales:affected,revisionSet:checked},time,setScheduled)
      invalidate()
      return
    }
    const controller = new AbortController()
    lock.current = controller
    setSending(true)
    const entry = retry ?? pendingRelease(site, scope, targets, requestKey(),
      Object.keys(checked).find(key => key.startsWith('photo/')),Object.keys(checked).find(key => key.startsWith('render/')),
      Object.keys(checked).find(key => key.startsWith('navigation/')),Object.keys(checked).find(key => key.startsWith('route/')),
      Object.keys(checked).find(key => key.startsWith('confirmation/')),change?.changeId,affected)
    try {
      const saved = await journal?.save(entry, controller.signal, site)
      if (controller.signal.aborted) return
      if (saved === 'blocked' || entry.expires <= Date.now() || !sameRelease(entry, site, scope, targets)) {
        invalidate()
        const other = journal?.forSite(site.id)
        if (other || retry) setRecovery(other ?? retry)
        else setMessage('当前请求范围无法确认，本次未提交。请刷新工作台后重新核对。')
        return
      }
      const reply = await run({ method: 'POST', path: root + '/publish',
        body: { ...data, locales:affected, requestId: entry.requestId, revisionSet: checked } }, false, 30_000)
      if (!reply || controller.signal.aborted) return
      invalidate(); setMessage('')
      const result = publicationReceipt(reply,site.slug,data.targets,checked,scope === 'page' ? targets[0].slug : undefined,change?.changeId)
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

  if (denied || operation.denied) return <NoAccess />
  if (recovery) return <section className={s.studio + ' ' + n.page} aria-label="核对发布结果">
    <div className={n.main}>
    <ReleaseHeading site={site} title="发布中心" />
    <PublicationRecovery {...props} site={site} entry={recovery} refresh={props.onRefresh ?? onClose} back={onClose}
      retry={!dirty && sameRelease(recovery, site, scope, targets) ? () => {
        setRetry(recovery); setRecovery(undefined)
        setMessage(''); setIssues([]); setChecked(undefined); setConfirmed(false)
      } : undefined} />
    </div>
  </section>
  function confirmLocale(lang:Locale,accepted:boolean) {
    setConfirmedLocales(list => [...list.filter(item => item !== lang),...(accepted ? [lang] : [])])
  }
  const comparison = checked && release && <div className={s.stack}>
    {navigation && <NavigationComparison site={site} checked={navigation} revisions={checked}
      confirmed={confirmedLocales} busy={busy} confirm={confirmLocale} />}
    {active && selectedPage && <section aria-label="页面版本对照">
      <div className={s.split}>
        {candidates.length > 1 && <select aria-label="选择核对页面与语言" disabled={busy}
          value={selection} onChange={event => setSelection(Number(event.target.value))}>
          {candidates.map((item,index) => <option key={item.candidateId} value={index}>
            {targets.find(t => t.kind === 'page' && t.id === item.pageId)?.name} · {language(item.locale)}
          </option>)}
        </select>}
        <small data-candidate-id={active.candidateId}>候选版本 {active.candidateId.slice(0,12)}</small>
      </div>
      <CandidateComparison key={active.candidateId} request={props.request} session={props.session} site={site}
        checked={active} page={selectedPage} onStale={changed}
        onEdit={!busy && props.onEdit && selectedPage.permissions?.edit && selectedPage.permissions.readLocales.includes(active.locale)
          ? () => props.onEdit?.(active.pageId,active.locale) : undefined} />
    </section>}
    {!navigation && <section className={c.compare} aria-label="本次发布字段">
      <div className={c.heading}><div><h2>发布前后对照</h2><span className={c.count}>{release.fields.length} 处修改</span></div></div>
      <div className={c.matrix} role="table" aria-label="逐字段对比">
        <div className={c.record + ' ' + n.field} role="row">
          <b role="columnheader">字段</b><span role="columnheader">当前公开</span><strong role="columnheader">本次草稿</strong>
        </div>
        {release.fields.map((field,index) => <div key={field.path + index} className={c.record + ' ' + n.field} role="row">
          <b role="rowheader">
            {scope === 'first' && <small>{targets.find(t => targetKey(t) === targetKey(field))?.name}</small>}
            {fieldName(field)}
          </b>
          <span role="cell">{field.before || '未填写'}</span><strong role="cell">{field.after || '清空'}</strong>
        </div>)}
      </div>
      {!release.fields.length && <p className={c.pending}>未取得可列出的字段改动。</p>}
    </section>}
    {Object.keys(release.dependencies).length > 0 && <details className={n.versions}>
      <summary>核对关联版本 · 不随本次发布写入</summary>
      {Object.entries(release.dependencies).map(([key,value]) => <div key={key}>{key} · v{value}</div>)}
    </details>}
  </div>
  const returnField = release?.fields.find(f => f.path === path)
  const summary = dialog && <>
    <p>{site.name} · {affected.map(language).join('、')} · 共 {targets.length} 个目标</p>
    {change && <p>变更单 {change.changeId} · 第 {change.version} 版</p>}
    {release && <p>公开地址　{release.visitorPath} · {release.fields.length} 处修改</p>}
    {navigation && <p>仅发布导航，共 {navigation.navigationChanges.length} 处改动。
      {navigation.navigation.draft.length ? '访客将看到本次确认的菜单。' : '访客菜单将清空。'}
      外观、联系方式、模块和页面草稿保持不变。</p>}
    {!!impacts.length && <p>包含 {impacts.length} 处图位变更，其他位置保留当前版本。</p>}
    <ul>{targets.map(t => <li key={targetKey(t)}>{t.name} · v{t.revision}</li>)}</ul>
  </>
  const scopeCard = <section className={s.panel + ' ' + n.scope} aria-label="发布范围">
      <div className={s.split}><h2>发布范围</h2>
        {props.onReleases && <button className={s.action} type="button" disabled={busy} onClick={props.onReleases}>送审与待核</button>}
      </div>
      <div className={s.split}><h2>{names[scope]}</h2>
        <small>{site.name} · {(release || receipt || scheduled ? affected : site.locales).map(language).join('、')} · {props.session.account}</small></div>
      {!scheduled && !receipt && <>
        <p>{scope === 'first' ? '完成全部页面与导航发布后，网站才会对访客开放。' : scope === 'navigation'
          ? '仅更新本站共用菜单和各语言文字。保留全站外观、联系方式、模块和页面草稿。'
          : scope === 'footer' ? '只发布页脚版权声明。备案、联系方式、链接、外观和页面草稿保持不变。'
          : scope === 'appearance'
          ? '只更新主题、品牌色与外壳。其他未发字段若不能保留，将阻止本次发布。'
          : '只发布下方页面。检查时会列出图位变化和实际受影响的语言。'}</p>
        <ul className={s.summaryRows}>
          {targets.map(t => <li key={targetKey(t)}>
            <strong>{t.name} · v{t.revision}</strong>
            <span>{t.changes.join('、') || '无额外差异说明'}</span>
          </li>)}
        </ul>
      </>}
    </section>
  const panel = <div className={s.panel + ' ' + n.scope}>
      {scheduled ? <Notice tone="success">{scheduled}</Notice> : receipt ? <>
        <Notice tone="success">发布完成 · 变更单 {receipt.changeId} · 事件 {receipt.eventId}</Notice>
        <ul>{receipt.objects.map(t => <li key={targetKey(t)}>
          {targets.find(original => targetKey(original) === targetKey(t))?.name} · 已发布 v{t.revision}
        </li>)}</ul>
        <div className={s.row}>
          {affected.map(lang => <a key={lang} href={receipt.visitorPath + (lang === 'en' ? '?lang=en' : '') +
            (scope === 'footer' ? '#site-footer' : '')} target="_blank" rel="noreferrer">打开访客页面 · {language(lang)}</a>)}
          <button type="button" className={s.primary} onClick={() => props.onPublished(receipt)}>返回并刷新</button>
        </div>
      </> : <>
        <h2>发布前核对</h2>
        {dirty && <Notice tone="warning">还有未保存的输入。请先保存草稿。</Notice>}
        {scope === 'page' && checked && selectedPage?.publishedSlug && selectedPage.publishedSlug !== selectedPage.slug &&
          Object.keys(checked).some(key => key.startsWith('route/')) && <section aria-label="页面地址变化">
          <h3>单页发布后，旧地址将永久跳转至新地址</h3>
          <dl className={s.summary}>
            <dt>原公开地址</dt><dd>/sites/{site.slug}/{encodeRouteSlug(selectedPage.publishedSlug)}</dd>
            <dt>本次新地址</dt><dd>/sites/{site.slug}/{encodeRouteSlug(selectedPage.slug)}</dd>
            <dt>跳转规则</dt><dd>301 · {affected.map(language).join('、')}</dd>
            {!!selectedPage.oldPaths?.length && <><dt>其他旧地址</dt><dd>{selectedPage.oldPaths.join('、')}</dd></>}
            {!!selectedPage.references?.length && <><dt>关联引用</dt><dd>{selectedPage.references.join('、')}</dd></>}
          </dl>
        </section>}
        {!!impacts.length && <section aria-label="图位变更">
          <h3>图位变更 · {affected.map(language).join('、')}</h3>
          <ul className={s.summaryRows}>{impacts.map(item => <li
            key={[item.pageId,item.blockKey,item.slot,item.scope,item.device].join(':')}>
            <strong>{targets.find(t => t.id === item.pageId && t.kind === 'page')?.name} / {item.blockKey} / {item.label}</strong>
            <span>{item.scope === 'shared' ? '本站共用' : language(item.scope)} · {deviceLabel[item.device]} · v{item.revision}</span>
            <span>原图 {item.before ? '#' + item.before : '未指定或不可用'} · 新图 {item.after ? '#' + item.after : '未单独指定'}</span>
            {item.changes.length ? item.changes.map(change => <small key={change.view}>
              {impactView(change.view)} · 原 {imageView(change.before)} · 新 {imageView(change.after)}
            </small>) : <small>显示内容不变</small>}
          </li>)}</ul>
        </section>}
        {message && <Notice tone="danger">{message}</Notice>}
        {retry && <Notice tone="warning">将以原请求编号 <code>{retry.requestId}</code> 续办，请重新检查并确认同一批版本。</Notice>}
        <IssueList issues={issues} onLocate={busy ? undefined : onLocate} describe={busy ? undefined : props.describeIssue} />
        {operation.status}
        {review && <Notice tone="success">变更单 {review.changeId} · {changeStates[review.state]} · 事件 {review.eventId}。
          公开版保持不变。{review.state === 'approved' && '请重新检查后单独确认发布。'}</Notice>}
        {release && <>
          <small>访客地址　{release.visitorPath}</small>
          <small>核对方式　{release.mode === 'direct' ? '发布人直接确认' : '先提交核对'}
            {release.reviewerId && ' · 指定核对人 #' + release.reviewerId}</small>
          <small>本次检查有效至 {scheduleTime(release.expiresAt)}（北京时间）</small>
          {change && <p>变更单 {change.changeId} · 第 {change.version} 版 · {changeStates[change.state]}</p>}
          {release.message && <Notice>{release.message}</Notice>}
          {returned && <div className={s.row}><strong>退回字段　{fieldName(returned)}</strong>
            {props.onField && (returned.locale === 'shared' || site.locales.includes(returned.locale)) &&
              (returned.kind === 'site' ? site.permissions.configure :
              props.pages?.some(p => p.id === returned.id && p.permissions?.edit &&
                p.permissions.readLocales.includes(returned.locale === 'en' ? 'en' : 'zh'))) &&
              <button type="button" disabled={busy} onClick={() => props.onField?.(returned)}>修改退回字段</button>}
          </div>}
          {!navigation && affected.length > 1 && affected.map(lang => <label className={s.check} key={lang}>
            <input type="checkbox" checked={confirmedLocales.includes(lang)} disabled={busy}
              onChange={event => confirmLocale(lang,event.target.checked)} />我已核对{language(lang)}版及共用字段</label>)}
        </>}
        {checked && navigation && <div className={n.checklist}>
          {affected.map(lang => <div key={lang}><span>{language(lang)}菜单</span>
            <strong>{confirmedLocales.includes(lang) ? '已核对' : '请在对比中核对'}</strong></div>)}
        </div>}
        {checked && warnings && <label className={s.check}><input type="checkbox" checked={confirmed}
          disabled={busy} onChange={e => setConfirmed(e.target.checked)} />我已查看并接受以上提示</label>}
        <div className={s.row}>
          <button type="button" disabled={busy || dirty} className={!checked ? s.primary : ''}
            onClick={() => void check()}><ShieldCheck size={16} />{posting ? '检查中…' : checked || review ? '重新检查' : '发布前检查'}</button>
          {!retry && checked && release?.canSubmit && <button type="button"
            className={release.canConfirm ? '' : s.primary} disabled={busy || dirty || needsConfirmation}
            onClick={() => setAction('submit')}>提交核对</button>}
          {!retry && checked && release?.canReview && change?.canReview && <>
            <button type="button" disabled={busy || dirty || !release.fields.length} onClick={() => setAction('return')}>退回到字段</button>
            <button type="button" className={s.primary} disabled={busy || dirty || needsConfirmation}
              onClick={() => setAction('approve')}>核对通过</button>
          </>}
          {publisher && checked && release?.canConfirm && <>
            {!retry && <button type="button" disabled={busy || dirty || needsConfirmation}
              onClick={() => setDialog('schedule')}>定时发布</button>}
            <button type="button" className={s.primary} disabled={busy || dirty || needsConfirmation}
              onClick={() => setDialog('publish')}>{retry ? '续办原请求' : '核对并发布'}</button>
          </>}
        </div>
      </>}
      {action && release && <Dialog title={actions[action]} close={() => setAction(undefined)} busy={operation.busy}>
        <p>{site.name} · {names[scope]} · {affected.map(language).join('、')} · {release.fields.length} 处修改</p>
        {action !== 'submit' && change && <p>变更单 {change.changeId} · 第 {change.version} 版 · 提交人 {change.submittedBy}</p>}
        {action === 'return' && <label>需要修改的字段
          <select value={path} onChange={e => setPath(e.target.value)} disabled={busy}>
            <option value="">请选择字段</option>
            {release.fields.map((field,index) => <option key={field.path + index} value={field.path}>
              {targets.find(t => targetKey(t) === targetKey(field))?.name} · {fieldName(field)}
            </option>)}
          </select>
          {returnField && <small>当前公开　{returnField.before}　草稿　{returnField.after}</small>}
        </label>}
        <p>只更新变更单，当前公开版保持不变。{action === 'approve' && '通过后仍需单独确认发布。'}</p>
        <div className={s.row}>
          <button type="button" disabled={busy} onClick={() => setAction(undefined)}>取消</button>
          <button type="button" className={s.primary} disabled={busy || action === 'return' && !returnField}
            onClick={() => void decide()}>确认{actions[action]}</button>
        </div>
      </Dialog>}
      {dialog === 'schedule' && <ScheduleDialog locked={busy} close={() => setDialog(false)} submit={time => void publish(time)}>
        <strong>{names[scope]}</strong>
        {summary}
      </ScheduleDialog>}
      {dialog === 'publish' && <Dialog title={'确认' + names[scope] + '？'} close={() => setDialog(false)} busy={busy}>
        {summary}
        <p>变更会对访客生效。需要恢复时将先创建新的草稿。</p>
        <div className={s.row}>
          <button type="button" disabled={busy} onClick={() => setDialog(false)}>暂不发布</button>
          <button type="button" className={s.primary} disabled={busy} onClick={() => void publish()}>
            {busy ? '正在提交…' : retry ? '使用原编号续办' : '确认发布'}
          </button>
        </div>
      </Dialog>}
    </div>
  const returnDisabled = sending || posting || operation.busy || operation.awaitingLookup
  return <section className={s.studio + ' ' + n.page} aria-label="发布中心">
    <div className={n.main}>
      <ReleaseHeading site={site} title="发布中心">
        <button type="button" className={props.onHistory ? n.wideBack : undefined} disabled={returnDisabled} onClick={onClose}>
          <Pencil size={16} aria-hidden />返回编辑</button>
        {props.onHistory && <button type="button" disabled={busy} onClick={props.onHistory}>
          <History size={16} aria-hidden />历史版本</button>}
      </ReleaseHeading>
      <div className={n.release}>
        {comparison ? <>{comparison}<div className={n.side}>{scopeCard}{panel}</div></> : <>{scopeCard}{panel}</>}
      </div>
      {props.onHistory && <button type="button" className={n.narrowBack} disabled={returnDisabled} onClick={onClose}>
        <Pencil size={16} aria-hidden />返回编辑</button>}
    </div>
  </section>
}

export type RestoreProps = BuilderAccess & {
  site: SiteContext
  page?: PageSummary
  version: import('./contracts').HistoryVersion
  dirty: boolean
  onClose: () => void
  onRestored: (revision: number) => void
  onLocked?: (locked:boolean) => void
}

export function RestorePanel(props: RestoreProps) {
  const { site, version, session, page } = props
  if (!canReadHistory(site,version.scope,page) ||
    (version.scope === 'page' && (page?.id !== version.objectId || page.revision !== version.baseRevision)) ||
    (version.scope !== 'page' && version.baseRevision !== site.revision) || !numericId(version.versionId) ||
    version.siteId !== site.id || !numericId(site.id) || !numericId(version.objectId) ||
    !isRevision(version.baseRevision) || (version.scope !== 'page' && version.objectId !== site.id)) return <NoAccess />
  return <Restore key={JSON.stringify([session.scopeKey,version,props.dirty,site.id,site.slug,site.revision,site.permissions,
    site.locales,site.liveEnglish,site.published,site.state,page])} {...props} />
}

function Restore(props: RestoreProps) {
  const { site, version, dirty, onClose, onRestored, onLocked } = props
  const operation = useReleaseRequest(props)
  const { busy, locked, denied } = operation
  const [dialog, setDialog] = useState(false)
  const [result, setResult] = useState<{revision:number;eventId?:string}>()
  const viewDraft = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (result && !dialog) viewDraft.current?.focus()
  }, [result, dialog])
  const [issues, setIssues] = useState<Issue[]>([])
  const writable = canRestoreHistory(site,version,props.page)
  const grouped = version.fields.length > 0 && version.fields.every(f => !!f.group)
  const groups = new Map<string,typeof version.fields>()
  if (grouped) for (const field of version.fields) {
    if (!field.group) continue
    const entries = groups.get(field.group) ?? []
    entries.push(field)
    groups.set(field.group,entries)
  }
  const [selected,setSelected] = useState(() => [...groups.keys()].filter(key => !groups.get(key)?.some(f => f.blocked)))
  useLayoutEffect(() => {
    onLocked?.(locked || dialog || !!result)
    return () => onLocked?.(false)
  },[locked,dialog,result,onLocked])
  const bilingualPage = version.scope === 'page' && site.locales.length > 1
  const chineseOnly = version.scope === 'page' && version.restoreLocale === 'zh'
  const pictures = version.scope === 'page' && version.restoreImages === true
  const blocked = !writable || dirty || !!version.unavailable.length || !version.fields.length ||
    (grouped ? !selected.length : version.fields.some(f => f.blocked)) ||
    (bilingualPage && !chineseOnly && !pictures)
  const chosen = grouped ? [...groups.keys()].filter(key => selected.includes(key)) : undefined
  const preview = useRestorePreview(props,!blocked && !locked && !result,chosen)
  useLayoutEffect(() => {
    if (preview.failed) setDialog(false)
  },[preview.failed])
  const scopeMessage = version.scope === 'navigation'
    ? '只恢复本站共享菜单、目标及各语言文字到新草稿。公开导航、外观和其他草稿保持不变。'
    : version.scope === 'footer'
    ? '只将页脚版权恢复为草稿。备案、联系方式、导航与外观不变。'
    : version.scope === 'appearance'
    ? '只恢复外观到草稿。导航、联系方式和业务内容不变。'
    : pictures ? '按记录恢复所列区段的图片、说明和取景到新草稿。包含共用或独立语言图位。失效图片需要另行修复。'
    : chineseOnly
      ? '只恢复列出的中文文字。英文和共享结构不变。'
      : '只生成当前页的新草稿。已撤回资料的下载权限不会恢复。'
  async function apply() {
    if (locked || result || !dialog || blocked || preview.pending || preview.failed) return
    if (version.scope === 'appearance') preview.clear()
    await operation.submit(api + '/sites/' + site.id + '/restore', {
      scope:version.scope, objectId:version.objectId, versionId:version.versionId, baseRevision:version.baseRevision,
      ...(chosen && {groups:chosen}),
    },data => {
      const found = issuesOf(data)
      if (!found || !isRevision(data.revision) || data.revision !== version.baseRevision + 1 ||
          !Array.isArray(data.diff) || !data.diff.length) return false
      setIssues(found); setResult({revision:data.revision,...(numericId(data.eventId) && {eventId:data.eventId})})
      return true
    })
    setDialog(false)
  }
  if (denied || preview.denied) return <NoAccess />
  return <section className={s.studio + ' ' + n.restore} aria-label={writable ? '恢复历史版本' : '查看历史版本'}>
    <div className={s.panel}>
      <h2>{writable ? '从版本 ' + version.versionId + ' 恢复' : '版本 ' + version.versionId + ' · 仅可查看'} · {version.title}</h2>
      <p>{site.name} · {site.locales.map(language).join('、')} · 当前 v{version.baseRevision}</p>
      <p>历史版本 {version.versionId} · {version.createdAt} · {version.author}</p>
      <small>这里仅将所选内容恢复为新草稿，公开版不变。程序版本回退和灾备还原由平台运维另行处理。</small>
      {writable && grouped && <fieldset disabled={locked || !!result || !!version.unavailable.length}>
        <legend>恢复范围 · 已选 {selected.length} 组</legend>
        {[...groups].map(([key,fields]) => {
          const unavailable = fields.find(field => field.blocked)?.blocked
          return <label className={s.check} key={key}>
            <input type="checkbox" checked={selected.includes(key)} disabled={!!unavailable} onChange={event => {
              preview.clear()
              setSelected(event.target.checked ? [...selected,key] : selected.filter(item => item !== key))
            }} />
            {fields.map(f => f.label).join('、')}{unavailable && ' · ' + unavailable}
          </label>
        })}
      </fieldset>}
      {preview.view}
      <ul className={n.diff}>
        {version.fields.map((field, index) => <li key={index}>
          <strong>{field.label}</strong><span>当前草稿　{field.current}</span><span>历史值　{field.historical}</span>
          {field.blocked ? <small>{field.blocked}</small> :
            writable && field.group && grouped && !selected.includes(field.group) && <small>保留当前值</small>}
        </li>)}
      </ul>
      {version.unavailable.map((item, i) => <Notice key={i} tone="danger">{item}</Notice>)}
      {writable && dirty && <Notice tone="warning">请先处理未保存的编辑。</Notice>}
      {!version.fields.length && !version.unavailable.length && <p>与当前草稿没有差异。</p>}
      {writable && !version.unavailable.length && version.fields.length > 0 &&
        (bilingualPage && !chineseOnly && !pictures ? <Notice tone="warning">此版本没有可单独恢复的中文范围。</Notice> :
          <Notice>{scopeMessage}</Notice>)}
      {operation.status}
      <IssueList issues={issues} />
      {!writable ? <button type="button" onClick={onClose}>返回</button> : result ? <>
        <Notice tone="success">已生成 v{result.revision} 草稿{result.eventId && ' · 事件 ' + result.eventId}，未改变公开版本。请重新检查再发布。</Notice>
        <button type="button" ref={viewDraft} onClick={() => onRestored(result.revision)}>查看新草稿</button>
      </> : <div className={s.row + ' ' + n.restoreButtons}><button type="button" disabled={busy} onClick={onClose}>取消</button>
        {preview.button}
        <button type="button" className={s.primary} disabled={blocked || locked}
          onClick={() => {
            // Keep in-flight appearance frames mounted through confirmation.
            // Cancelling a frame cannot guarantee its server-side read has ended.
            if (!preview.pending) preview.clear()
            setDialog(true)
          }}>恢复为新草稿</button></div>}
      {writable && dialog && <Dialog title="将历史版本恢复为新草稿？" close={() => setDialog(false)} busy={busy} cycleFocus>
        <p>只生成新草稿，当前公开版本不变。</p>
        <p>{scopeMessage}</p>
        {preview.pending && <p role="status">正在载入两侧预览，核对完成后可确认生成草稿。</p>}
        <ul>{version.fields.filter(field => !grouped || field.group && selected.includes(field.group)).map((field,index) =>
          <li key={index}>{field.label}　{field.historical}</li>)}</ul>
        <div className={s.row}>
          <button type="button" onClick={() => setDialog(false)} disabled={busy}>取消</button>
          <button type="button" className={s.primary} disabled={busy || preview.pending || preview.failed}
            aria-busy={preview.pending || undefined} onClick={() => void apply()}>
            {busy ? '正在恢复…' : '确认生成草稿'}
          </button>
        </div>
      </Dialog>}
    </div>
  </section>
}
