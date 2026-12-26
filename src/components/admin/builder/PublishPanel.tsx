'use client'

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, ShieldCheck } from 'lucide-react'
import {
  canPublish, canRestoreNavigation, language, type BuilderAccess, type Issue, type PageTarget,
  type Locale, type PageSummary,
  type PublicationReceipt, type PublishScope, type SelectedTarget, type SiteContext,
} from './contracts'
import { api, failure, isObject, isRevision, issuesOf, numericId, publicationReceipt, requestKey, targetKey } from './transport'
import { PublicationRecovery } from './PublicationRecovery'
import { CandidateComparison, type CheckedPage } from './CandidateComparison'
import { NavigationComparison, readNavigationComparison, type CheckedNavigation } from './NavigationComparison'
import { pendingRelease, sameRelease, type PublicationAttempt } from './publication-journal'
import type { ImageImpact } from '../../../lib/builder/image-release'
import { devices, scopes } from '../../../lib/builder/image-slots'
import { encodeRouteSlug } from '../../../lib/site/routes'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation, type IssueDestination } from './ui'
import s from './studio.module.css'
import n from './navigation-review.module.css'

export type PublishProps = BuilderAccess & {
  site: SiteContext
  /** First publication, one page, or exactly one independent site domain. */
  scope: PublishScope
  targets: SelectedTarget[]
  pages?:PageSummary[]
  candidateId?:string
  onEdit?:(pageId:string,locale:Locale) => void
  dirty: boolean
  onLocate?: (issue: Issue) => void
  describeIssue?: (issue: Issue) => IssueDestination
  onPublished: (receipt: PublicationReceipt) => void
  onRefresh?: () => void
  onClose: () => void
}

const names = { first: '首次发布', page: '发布此页', appearance: '仅发布外观', navigation: '仅发布导航' }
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
  if (!canPublish(site, scope, targets[0]?.id) || !matches(scope, site, targets)) return <NoAccess />
  // Any data change must discard the previous check and its confirmation.
  return <Publication key={JSON.stringify([session.scopeKey, site.id, site.revision, site.locales, scope, targets, props.dirty, props.candidateId])} {...props} />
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
  const [confirmedLocales,setConfirmedLocales] = useState<Locale[]>([])
  const [dialog, setDialog] = useState(false)
  const [checked, setChecked] = useState<Record<string, number>>()
  const [navigation,setNavigation] = useState<CheckedNavigation>()
  const [candidates,setCandidates] = useState<CheckedPage[]>([])
  const [selection,setSelection] = useState(0)
  const active = candidates[selection]
  const selectedPage = props.pages?.find(page => page.id === active?.pageId)
  const changed = useCallback(() => {
    setChecked(undefined); setDialog(false); setConfirmed(false); setCandidates([]); setImpacts([])
    setMessage('预览依赖已变化，请重新读取页面并检查本次发布。')
  },[])
  const [impacts,setImpacts] = useState<ImageImpact[]>([])
  const [affected,setAffected] = useState(site.locales)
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
  const needsConfirmation = (warnings && !confirmed) ||
    (scope === 'navigation' && !affected.every(locale => confirmedLocales.includes(locale)))

  async function check() {
    if (busy || dirty || recovery || receipt) return
    if (retry && (retry.expires <= Date.now() || !sameRelease(retry, site, scope, targets))) {
      setRecovery(retry)
      return
    }
    setChecked(undefined); setIssues([]); setConfirmed(false); setMessage(''); setImpacts([]); setAffected(site.locales)
    setCandidates([]); setSelection(0); setNavigation(undefined); setConfirmedLocales([])
    const reply = await run({ method: 'POST', path: root + '/check',
      body: { ...data,...(props.candidateId && {candidateId:props.candidateId}) } }, false, 15_000)
    if (!reply) return
    const found = issuesOf(reply.body)
    setIssues(found ?? [])
    if (reply.status !== 200 || !isObject(reply.body) || !found) { setMessage(failure(reply)); return }
    const revisions = reply.body.revisionSet
    const stamp = isObject(revisions) && Object.keys(revisions).find(key => /^photo\/[a-f0-9]{64}$/.test(key))
    const render = isObject(revisions) && Object.keys(revisions).find(key => /^render\/[a-f0-9]{64}$/.test(key))
    const menu = isObject(revisions) && Object.keys(revisions).find(key => /^navigation\/[a-f0-9]{64}$/.test(key))
    const route = isObject(revisions) && Object.keys(revisions).find(key => /^route\/[a-f0-9]{64}$/.test(key))
    if (!isObject(revisions) || !Object.entries(revisions).every(([key,value]) => isRevision(value) &&
        (scope === 'navigation' ? key === 'site/' + site.id || key === 'links/' + site.id ||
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
        retry.navigationCheck !== (menu || undefined) || retry.routeCheck !== (route || undefined))) {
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
      setAffected(comparison.affectedLocales)
    }
    if (stamp) {
      const {imageImpacts,affectedLocales} = reply.body
      if (!Array.isArray(imageImpacts) || !imageImpacts.every((row): row is ImageImpact => validImpact(row,targets)) ||
          !Array.isArray(affectedLocales) || !affectedLocales.length || !affectedLocales.every(v => site.locales.includes(v))) {
        setMessage('图片影响范围不完整，请重新检查。')
        return
      }
      setImpacts(imageImpacts)
      setAffected(affectedLocales)
    }
    if (reply.body.canPublish !== true || found.some(i => i.severity === 'error')) {
      setMessage('检查未通过。草稿仍保留，修正后请重新检查。')
      return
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
    setChecked(revisions as Record<string, number>)
  }
  async function publish() {
    if (busy || lock.current || dirty || receipt || recovery || !checked || needsConfirmation ||
        (scope === 'navigation' && !navigation) || !dialog) return
    const controller = new AbortController()
    lock.current = controller
    setSending(true)
    const entry = retry ?? pendingRelease(site, scope, targets, requestKey(),
      Object.keys(checked).find(key => key.startsWith('photo/')),Object.keys(checked).find(key => key.startsWith('render/')),
      Object.keys(checked).find(key => key.startsWith('navigation/')),Object.keys(checked).find(key => key.startsWith('route/')))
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
        body: { ...data, locales:affected, requestId: entry.requestId, revisionSet: checked } }, false, 30_000)
      if (!reply || controller.signal.aborted) return
      setDialog(false); setChecked(undefined); setConfirmed(false); setMessage(''); setIssues([]); setNavigation(undefined)
      const result = publicationReceipt(reply, site.slug, data.targets, checked, scope === 'page' ? targets[0].slug : undefined)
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
  const panel = <div className={s.panel + (navigation ? ' ' + n.scope : '')}>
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
        <p>{scope === 'first' ? '完成全部页面与导航发布后，网站才会对访客开放。' : scope === 'navigation'
          ? '仅更新本站共用菜单和各语言文字。保留全站外观、联系方式、模块和页面草稿。'
          : scope === 'appearance'
          ? '只更新主题、品牌色与外壳。其他未发字段若不能保留，将阻止本次发布。'
          : '只发布下方页面。检查时会列出图位变化和实际受影响的语言。'}</p>
        <ul className={s.summaryRows}>
          {targets.map(t => <li key={targetKey(t)}>
            <strong>{t.name} · v{t.revision}</strong>
            <span>{t.changes.join('、') || '无额外差异说明'}</span>
          </li>)}
        </ul>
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
        {checked && active && selectedPage && <section aria-label="页面版本对照">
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
        {checked && <Notice tone="success">已核对目标与基础版本。确认提交后，服务器将再次检查。</Notice>}
        {checked && navigation && <div className={n.checklist}><h3>发布前核对</h3>
          {affected.map(lang => <div key={lang}><span>{language(lang)}菜单</span>
            <strong>{confirmedLocales.includes(lang) ? '已核对' : '请在对比中核对'}</strong></div>)}
        </div>}
        {checked && warnings && <label className={s.check}><input type="checkbox" checked={confirmed}
          disabled={busy} onChange={e => setConfirmed(e.target.checked)} />我已查看并接受以上提示</label>}
        <div className={s.row}>
          <button type="button" disabled={busy} onClick={onClose}>返回编辑</button>
          <button type="button" disabled={busy || dirty} className={!checked ? s.primary : ''}
            onClick={() => void check()}><ShieldCheck size={16} />{busy ? '检查中…' : checked ? '重新检查' : '发布前检查'}</button>
          {checked && <button type="button" className={s.primary} disabled={busy || dirty || needsConfirmation}
            onClick={() => setDialog(true)}>{retry ? '续办原请求' : '核对并发布'}</button>}
        </div>
      </>}
      {dialog && <Dialog title={'确认' + names[scope] + '？'} close={() => setDialog(false)} busy={busy}>
        <p>{site.name} · {affected.map(language).join('、')} · 共 {targets.length} 个目标</p>
        {navigation && <p>仅发布导航，共 {navigation.navigationChanges.length} 处改动。
          {navigation.navigation.draft.length ? '访客将看到本次确认的菜单。' : '访客菜单将清空。'}
          外观、联系方式、模块和页面草稿保持不变。</p>}
        {!!impacts.length && <p>包含 {impacts.length} 处图位变更，其他位置保留当前版本。</p>}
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
  return <section className={s.studio} aria-label="发布中心">
    {navigation ? <div className={n.release}>
      <NavigationComparison site={site} checked={navigation} revisions={checked} confirmed={confirmedLocales}
        busy={busy} confirm={(locale,accepted) => setConfirmedLocales(list =>
          [...list.filter(item => item !== locale),...(accepted ? [locale] : [])])} />
      {panel}
    </div> : panel}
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
  if (!site.permissions.history || (version.scope === 'appearance' && !site.permissions.restoreAppearance) ||
    (version.scope === 'navigation' && (!canRestoreNavigation(site) || version.baseRevision !== site.revision)) ||
    version.siteId !== site.id || !numericId(site.id) || !numericId(version.objectId) ||
    !isRevision(version.baseRevision) || (version.scope !== 'page' && version.objectId !== site.id)) return <NoAccess />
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
  const pictures = version.scope === 'page' && version.restoreImages === true
  const blocked = dirty || !!version.unavailable.length || !version.fields.length ||
    (bilingualPage && !chineseOnly && !pictures)
  const scopeMessage = version.scope === 'navigation'
    ? '只恢复本站共享菜单、目标及各语言文字到新草稿。公开导航、外观和其他草稿保持不变。'
    : version.scope === 'appearance'
    ? '只恢复外观到草稿。导航、联系方式和业务内容不变。'
    : pictures ? '按记录恢复所列区段的图片、说明和取景到新草稿。包含共用或独立语言图位。失效图片需要另行修复。'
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
  return <section className={version.scope === 'navigation' ? s.studio + ' ' + n.restore : s.studio} aria-label="恢复历史版本">
    <div className={s.panel}>
      <h2>{version.scope === 'navigation' ? '从版本 ' + version.versionId + ' 恢复' : version.scope === 'appearance' ? '恢复外观' : '恢复页面'} · {version.title}</h2>
      <p>{site.name} · {site.locales.map(language).join('、')} · 当前 v{version.baseRevision}</p>
      <p>历史版本 {version.versionId} · {version.createdAt} · {version.author}</p>
      <ul className={version.scope === 'navigation' ? n.diff : s.summaryRows}>
        {version.fields.map((field, index) => <li key={index}>
          <strong>{field.label}</strong><span>当前草稿：{field.current}</span><span>历史值：{field.historical}</span>
        </li>)}
      </ul>
      {version.unavailable.map((item, i) => <Notice key={i} tone="danger">{item}</Notice>)}
      {dirty && <Notice tone="warning">请先处理未保存的编辑。</Notice>}
      {!version.fields.length && !version.unavailable.length && <p>没有可提交的恢复项。</p>}
      {!version.unavailable.length && version.fields.length > 0 &&
        (bilingualPage && !chineseOnly && !pictures ? <Notice tone="warning">此版本没有可单独恢复的中文范围。</Notice> :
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
