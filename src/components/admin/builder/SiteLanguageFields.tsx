'use client'

import React, { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import { MasterDetail } from '../ui/MasterDetail'
import { RecoveryBanner } from '../ui/RecoveryBanner'
import { StatusBadge } from '../ui/StatusBadge'
import { CompareText, navigationKeys, NavigationHeader, NavigationTree, NavigationConflict } from './NavigationReview'
import { retryKind } from './navigation-reconcile'
import { useStudioLeave } from './StudioHeader'
import n from './navigation.module.css'
import type { BuilderAccess, BuilderRequest, Issue, Locale, SiteContext } from './contracts'
import { AccessChanged, readSiteLanguages, siteBookFrom } from './reader'
import {
  changed, initialInputs, invalidInput, matchesEnglishReadback, reconcileLanguages, translationChanges, visibleText,
  type Reconciliation, type SiteLanguages, type TextRow,
} from './site-translation'
import { api, failure, isObject, issuesOf, requestKey, savedRevision } from './transport'
import { Dialog, IssueList, NoAccess, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'

type Props = BuilderAccess & {
  site: SiteContext
  languages: SiteLanguages
  initialLocale: Locale
  focusPath?: string
  onBack: () => void
  onNavigation?: (path?: string) => void
  onPreviewNavigation?: () => void
}
type Attempt = { key: string; command: BuilderRequest }
type Modal = 'save' | 'leave' | 'reload'

function languageHint(path: string, rows: TextRow[]) {
  switch (path) {
    case '/baseRevision': return '站点草稿版本'
    case '/requestId': return '原保存请求'
    case '/locale': return '站点语言'
    case '/locale/public': return '站点公开版'
  }
  const entry = /^(\/site\/navigation\/\d+(?:\/children\/\d+)?)(?:\/([^/]+))?$/.exec(path)
  if (entry) {
    const label = rows.find(row => row.path === entry[1] + '/label')?.label ?? '导航入口'
    const field = entry[2] === 'badge' ? '角标' : entry[2] === 'description' ? '说明' :
      entry[2] === 'children' ? '下级入口' : entry[2] === 'label' ? '名称' : '位置与去向'
    return label + ' · ' + field
  }
  return path === '/site/navigation' ? '导航文字' : '站名与导航'
}

/** The existing navigation editor's bilingual mode. Chinese is a read-only
 * source, never the initial value of a missing English field. */
export function SiteLanguageFields(props: Props) {
  const { site } = props
  if (!site.permissions.configure || !site.locales.includes('en') ||
      props.languages.siteId !== site.id || props.languages.revision !== site.revision) return <NoAccess />
  return <LanguageEditor {...props} />
}

function LanguageEditor(props: Props) {
  const { site, session, initialLocale, onBack } = props
  const form = useRef<HTMLElement>(null)
  const reading = useRef<AbortController | undefined>(undefined)
  const [locale, setLocale] = useState(initialLocale)
  const [focus, setFocus] = useState(props.focusPath)
  const [base, setBase] = useState(props.languages)
  const [values, setValues] = useState(() => initialInputs(props.languages))
  const [pending, setPending] = useState<Attempt>()
  const [retry, setRetry] = useState<ReturnType<typeof retryKind>>()
  const [receipt, setReceipt] = useState<SiteLanguages>()
  const [notice, setNotice] = useState<{ text: string; success?: boolean }>()
  const [issues, setIssues] = useState<Issue[]>([])
  const [modal, setModal] = useState<Modal>()
  const [stale, setStale] = useState(false)
  const [loading, setLoading] = useState(false)
  const [comparison, setComparison] = useState<Reconciliation>()
  const exit = useRef(onBack)
  const { busy: posting, denied, run } = useOperation(props)
  const busy = posting || loading
  const locked = busy || stale || !!pending || !!receipt
  const editing = locale === 'en'
  const edits = base.rows.filter(row => changed(row, values[row.path]))
  const dirty = edits.length > 0
  const invalid = edits.filter(row => invalidInput(row, values[row.path]))
  const missing = base.rows.filter(row => !visibleText(values[row.path]))
  const siteName = base.rows[0].zh || '/sites/' + site.slug
  const canSave = editing && !locked && dirty && !invalid.length
  const unpublished = site.state === 'staging' && !site.published
  const leave = useCallback((next: () => void) => {
    if (busy) return
    if (!dirty && !pending && !receipt && !stale) return next()
    exit.current = next
    setModal('leave')
  }, [busy, dirty, pending, receipt, stale])
  useStudioLeave(denied || busy || modal ? false : leave)
  useLeaveWarning(!denied && (dirty || !!pending || posting))
  useLayoutEffect(() => () => {
    reading.current?.abort()
    reading.current = undefined
  }, [])
  useLayoutEffect(() => {
    if (!focus || !form.current) return
    const controls = form.current.querySelectorAll<HTMLElement>('[data-translation-field]')
    const control = Array.from(controls).find(input => input.dataset.translationField === focus)
    control?.focus()
    setFocus(undefined)
  }, [focus, locale, base, modal])

  function locate(path: string) {
    setLocale('en'); setFocus(path)
  }
  function update(row: TextRow, text: string) {
    if (locked || !editing) return
    setNotice(undefined); setIssues([])
    setValues(current => ({ ...current, [row.path]: text }))
  }
  function reset(snapshot: SiteLanguages, draft = initialInputs(snapshot)) {
    setBase(snapshot); setValues(draft)
    setStale(false); setPending(undefined); setReceipt(undefined); setComparison(undefined); setRetry(undefined)
    setModal(undefined); setNotice(undefined); setIssues([])
  }

  async function readBack(expected: SiteLanguages) {
    const reply = await run({ method: 'GET', path: api + '/sites/' + site.id + '/pages/en' }, false, 15_000)
    if (!reply) return
    if (reply.status === 200) {
      try {
        const book = siteBookFrom(reply.body, site.id, 'en')
        if (!book.site.permissions.configure) return session.onAccessLost()
        if (book.site.revision > expected.revision) {
          reset(expected)
          setStale(true)
          setNotice({ text: '已收到 v' + expected.revision + ' 保存回执，但站点又有新修改。请比较最新版本，不要重复保存。' })
          return
        }
        if (matchesEnglishReadback(expected, book.site, book.translation)) {
          reset(expected)
          setNotice({ text: '已核实英文草稿 v' + expected.revision + '，尚未发布。' +
            (unpublished ? '请返回发布中心重新检查。' : '单页或外观发布不会带出站点文字。'), success: true })
          return
        }
      } catch (error) {
        if (error instanceof AccessChanged) return session.onAccessLost()
      }
    }
    setNotice({ text: '已收到 v' + expected.revision + ' 回执，但未核实英文内容。请仅重新读取，不要再次提交。' })
  }

  async function save() {
    if (busy || stale || receipt || modal !== 'save' || (pending ? !retry : !canSave)) return
    const changes = translationChanges(base, values)
    if (!changes && !pending) return
    const key = pending?.key ?? requestKey()
    const attempt: Attempt = pending ?? {
      key,
      command: { method: 'PATCH', path: api + '/sites/' + site.id + '/draft',
        body: { requestId: key, baseRevision: base.revision, locale: 'en', changes } },
    }
    setPending(attempt); setNotice(undefined); setIssues([]); setRetry(undefined)
    const reply = await run(attempt.command, false, 20_000)
    if (!reply) return
    setModal(undefined)
    const revision = savedRevision(reply, base.revision)
    const issues = issuesOf(reply.body) ?? []
    if (revision && revision === base.revision + 1) {
      const rows = base.rows.map(row => changed(row, values[row.path]) ? { ...row, en: values[row.path].trim() } : row)
      const expected = { ...base, revision, rows }
      setPending(undefined)
      setReceipt(expected)
      await readBack(expected)
      return
    }
    setIssues(issues)
    if (reply.status === 409) {
      setPending(undefined)
      setStale(true)
      return
    }
    const reason = retryKind(reply.status)
    if (reason) setRetry(reason)
    else if ([400, 422].includes(reply.status) && isObject(reply.body) && typeof reply.body.code === 'string') {
      setPending(undefined)
      setNotice({ text: '英文草稿未保存，请按提示修改。你的输入仍保留在本页。' })
    } else setNotice({ text: failure(reply) + ' 请先核对原请求的处理结果。' })
  }

  async function compare(discard = false) {
    if (!stale || busy || reading.current) return
    const controller = new AbortController()
    reading.current = controller
    setLoading(true)
    const timer = setTimeout(() => controller.abort(), 20_000)
    try {
      const latest = await readSiteLanguages(props.request, site.id, controller.signal)
      if (reading.current !== controller) return
      if (discard && latest && !controller.signal.aborted && latest.revision >= base.revision) {
        reset(latest)
        setLocale('en')
        return
      }
      if (latest && !controller.signal.aborted && latest.revision === base.revision &&
          JSON.stringify(latest) === JSON.stringify(base)) {
        setStale(false)
        setNotice({ text: '服务器核对后仍是原版本。上次保存未通过，输入已保留，请核对文字和上方提示。' })
        return
      }
      if (!latest || controller.signal.aborted || latest.revision <= base.revision) {
        setNotice({ text: '尚未读到同一站点、同一版本的最新中英文。原输入已保留，请稍后重试。' })
        return
      }
      const plan = reconcileLanguages(base, latest, values)
      setComparison(plan)
      if (plan) setNotice(undefined)
      else {
        setNotice({ text: '导航位置、目标或结构已变，不能按旧顺序套用。请先复制需要保留的输入，再重新载入。' })
      }
    } catch (err) {
      if (reading.current !== controller) return
      if (err instanceof AccessChanged) session.onAccessLost()
      else setNotice({ text: '无法读取最新中英文。原输入已保留，请稍后重试。' })
    } finally {
      clearTimeout(timer)
      if (reading.current === controller) { reading.current = undefined; setLoading(false) }
    }
  }

  if (denied) return <NoAccess />
  const field = (row: TextRow) => <TranslationField key={row.path} row={row} editing={editing} locked={locked}
    value={values[row.path]} update={value => update(row, value)} />
  const submit = canSave ? () => setModal('save') : undefined
  const discard = () => setModal('reload')
  const menu = base.rows.filter(row => row.level > 0)
  const conflicts = comparison?.changes.filter(change => change.conflict) ?? []
  const first = conflicts.find(row => row.original.level > 0)
  const go = (path?: string) => leave(() => props.onNavigation?.(path))
  return <>
    <main ref={form} className={n.editor} aria-label="站名与导航" inert={!!modal}
      onKeyDown={event => navigationKeys(event, () => submit?.(), () => leave(onBack))}>
      <NavigationHeader active={comparison ? 'menu' : 'translation'}
        menu={() => { if (!comparison) go('/site/navigation') }} pages={() => go()}
        translation={() => setComparison(undefined)} save={submit}
        preview={dirty || locked ? undefined : props.onPreviewNavigation} />
      {stale && <NavigationConflict busy={busy} compare={() => void compare()} discard={discard} />}
      {pending && retry && !posting && <div className={n.recovery}>
        <RecoveryBanner kind={retry} requestId={pending.key} retry={id => { if (id === pending.key) setModal('save') }} />
      </div>}
      {notice && <p role="status" className={notice.success ? n.success : n.warning}>{notice.text}</p>}
      {receipt && <div className={n.warning}>已收到英文草稿 v{receipt.revision} 回执。重新读取不会写入。
        <button type="button" disabled={busy} onClick={() => void readBack(receipt)}>
          {busy ? '正在核对英文…' : '重新读取英文'}
        </button>
      </div>}
      {pending && !posting && <small>结果未确认，暂时锁定输入。原请求编号 <code>{pending.key}</code>
        {!editing && <button type="button" onClick={() => setLocale('en')}>查看英文原请求</button>}
      </small>}
      {!comparison && <IssueList issues={issues} describe={issue => {
        const path = issue.path.replace(/^\/(?:changes\/)?(?=navigation(?:\/|$)|name$|shortName$)/, '/site/')
        const row = base.rows.find(field => field.path === path)
        return row ? { hint: row.label, action: '核对英文', open: () => locate(path) } :
          { hint: languageHint(path, base.rows) }
      }} />}
      {!!invalid.length && <div role="alert" className={n.warning}>{invalid.length} 项暂不能保存。
        <button type="button" onClick={() => locate(invalid[0].path)}>核对首项</button></div>}
      {comparison ? <MasterDetail balanced>
        <NavigationTree locked entries={menu.map(row => {
          const conflict = conflicts.some(change => change.original.path === row.path)
          const [, , , index, , child] = row.path.split('/')
          const position = String(Number(index) + 1) + (row.level === 2 ? '.' + (Number(child) + 1) : '')
          return {
            key: row.path, parent: row.level === 2 ? row.path.split('/children/')[0] + '/label' : undefined,
            position, name: row.zh, href: row.target ?? '', conflict, active: row.path === first?.original.path,
            select: conflict ? () => {
              const cards = form.current?.querySelectorAll<HTMLElement>('[data-conflict-path]')
              Array.from(cards ?? []).find(card => card.dataset.conflictPath === row.path)?.focus()
            } : undefined,
          }
        })}>
          {!base.navigation && <p className={n.empty}>当前仅能核对站名与简称。</p>}
        </NavigationTree>
        <CompareText key={comparison.latest.revision} revision={base.revision} comparison={comparison}
          busy={busy} discard={discard} accept={draft => {
            reset(comparison.latest, draft)
            setLocale('en')
            setNotice({ text: '已按最新版本整理本地输入，尚未保存。请核对改动。', success: true })
          }} />
      </MasterDetail> : <>
        <div className={n.languageBar}>
          <div role="group" aria-label="站点文字语言">
            <button type="button" aria-pressed={!editing} disabled={busy} onClick={() => setLocale('zh')}>中文</button>
            <button type="button" aria-pressed={editing} disabled={busy} onClick={() => setLocale('en')}>英文</button>
          </div>
          <small>v{base.revision} · {dirty && '未保存 ' + edits.length + ' 项 · '}已读取 {base.rows.length} 项</small>
          {missing.length > 0 && <button type="button" disabled={busy} onClick={() => locate(missing[0].path)}>
            <StatusBadge tone="warning">英文待补 {missing.length} 项</StatusBadge> 去补英文</button>}
        </div>
        <MasterDetail balanced>
          <section className={n.panel}>
            <div className={n.heading}><h2>站点名称</h2></div>
            {base.rows.slice(0, 2).map(field)}
            <small className={n.empty}>{editing ? '只保存英文草稿，中文原文和公开站点保持不变。' :
              '中文仅供核对。切到英文填写，本页已有输入会保留。'}
              {unpublished ? '首次发布前请补齐必填译文。' : '单页和外观发布均不包含站名或导航文字。'}</small>
          </section>
          <section className={n.panel}>
            <div className={n.heading}><h2>导航文字</h2></div>
            {!base.navigation ? <p className={n.empty}>此处只保存站名与简称。请在「导航菜单树」核对完整菜单、双语标签和去向。</p> :
              !menu.length ? <p className={n.empty}>此站尚未设置导航入口。</p> : menu.map(field)}
          </section>
        </MasterDetail>
        <footer className={n.bottom}>
          <button type="button" disabled={busy} onClick={() => leave(onBack)}>返回编辑</button>
          <small>菜单顺序、层级和去向在「导航菜单树」中维护。</small>
        </footer>
      </>}
    </main>
    {modal && <div className={s.studio + ' ' + n.dialogs}>
    {modal === 'save' && <Dialog title={pending && !posting ? '使用原编号核对英文草稿？' : '保存英文草稿？'}
      busy={posting} close={() => setModal(undefined)}>
      <p>{siteName} · v{base.revision} · 英文 · {edits.length} 项改动</p>
      <ul className={s.summaryRows}>{edits.map(row => <li key={row.path}>
        <strong>{row.label}</strong><span>{row.en || '未填写'} → {values[row.path].trim()}</span>
      </li>)}</ul>
      <p>不会修改菜单结构和链接，不会自动发布。</p>
      <div className={s.row}>
        <button type="button" disabled={posting} onClick={() => setModal(undefined)}>返回核对</button>
        <button type="button" disabled={posting} className={s.primary} onClick={() => void save()}>
          {posting ? '正在提交…' : pending ? '使用原编号重试' : '确认保存英文草稿'}
        </button>
      </div>
    </Dialog>}
    {(modal === 'leave' || modal === 'reload') && <Dialog title={modal === 'leave' ? '离开文字编辑？' : '放弃本地输入并重新载入？'}
      close={() => setModal(undefined)}>
      <p>{receipt ? '服务器已返回修订号，但尚未核对英文。离开后请重新进入核对，不要重复提交。' :
        pending ? '仍未确认原请求的结果。离开后无法在此使用原编号重试；这不会取消服务器上的操作。' :
        '未保存的英文改动会丢失，其他人的修改不会受到影响。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => setModal(undefined)}>继续核对</button>
        <button type="button" className={s.danger} onClick={() => {
          if (modal === 'leave') return exit.current()
          setModal(undefined)
          void compare(true)
        }}>
          {modal === 'reload' ? '放弃并重新载入' : '确认离开'}
        </button>
      </div>
    </Dialog>}
    </div>}
  </>
}

function TranslationField({ row, value, editing, locked, update }: {
  row: TextRow; value: string; editing: boolean; locked: boolean; update: (text: string) => void
}) {
  const hintId = useId()
  const error = invalidInput(row, value)
  const missingSource = !visibleText(row.zh)
  return <div className={n.translationRow} data-level={row.level} data-editing={editing}>
    <div>
      <small>{row.label}{row.target && ' · ' + row.target}</small>
      <strong tabIndex={editing ? undefined : -1} data-translation-field={!editing ? row.path : undefined}>
        {row.zh || '中文未填写'}
      </strong>
      {editing && row.suggestion && row.suggestion !== value && <button type="button" className={n.term} disabled={locked}
        onClick={() => update(row.suggestion!)}>采用本站术语 · {row.suggestion}</button>}
    </div>
    {editing ? <label>
      <span>{row.label} · 英文</span>
      <input type="text" lang="en" dir="ltr" value={value} readOnly={locked || missingSource} autoComplete="off" spellCheck={false}
        data-translation-field={row.path} aria-describedby={hintId} aria-invalid={!!error}
        onChange={e => update(e.target.value)} />
      <small id={hintId} className={error ? n.translationError : ''}>
        {error || (missingSource ? '中文原文缺失，暂不能补译' : !visibleText(value) ? '待补英文' :
          changed(row, value) ? '未保存' : '已填写')} · {Array.from(value.trim()).length} / {row.limit}
      </small>
    </label> : <small>{visibleText(value) ? '已有英文' : '英文待补'}{changed(row, value) && ' · 未保存'}</small>}
  </div>
}
