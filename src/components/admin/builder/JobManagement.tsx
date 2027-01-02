'use client'

import { useConfirmation } from './ui'

import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, Plus } from 'lucide-react'
import type { Job } from '../../../payload-types'
import { language, type BuilderAccess, type Locale } from './contracts'
import { api, failure, isObject, issuesOf, requestKey } from './transport'
import type { WorkbenchSite } from './workbench-view'
import studio from './studio.module.css'
import s from './job-management.module.css'

const states = { pending: '待核准', rehearsal: '演练专用', approved: '已核准公开', withdrawn: '已撤回' } as const
const kinds = { fulltime: '社会招聘 · 全职', campus: '校园招聘 · 管培生', expert: '高层次研发专家' }
const intake = { none: '仅展示岗位', career: '本站应聘投递' }
const statuses = { open: '正在招聘', closed: '已关闭' }
const blank = { title: '', department: '', location: '', responsibilities: '', requirements: '', jobCode: '',
  salaryRange: '', education: '', experience: '', employmentType: 'fulltime', status: 'open',
  applyChannelId: 'none', opensAt: '', deadline: '' }
type Values = typeof blank
type Row = Omit<Job, 'site' | 'createdAt'> & {
  actions: { edit: boolean; publish: boolean; withdraw: boolean; preview: boolean }
  complete: boolean
}
type Page = { rows: Row[]; pages: number; total: number; create: boolean }
type Editor = { row?: Row; values: Values; dirty: boolean }
type Mode = 'save' | 'publish' | 'withdraw'
type Pending = { requestId: string; action: Mode; jobId?: number; updatedAt?: string; values?: Partial<Values> }
type Props = BuilderAccess & { site: WorkbenchSite; onEditingChange?: (editing: boolean) => void }
const zone = { timeZone: 'Asia/Shanghai' }
const stamp = new Intl.DateTimeFormat('zh-CN', { ...zone, dateStyle: 'medium', timeStyle: 'short' })
const sharedKeys = new Set<keyof Values>(['jobCode', 'employmentType', 'status', 'applyChannelId', 'opensAt', 'deadline'])

function dateInput(value?: string | null) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isFinite(time) ? new Date(time + 8 * 60 * 60 * 1000).toISOString().slice(0, 19) : ''
}

function valuesOf(row?: Row): Values {
  if (!row) return { ...blank }
  const values = { ...blank }
  for (const key of Object.keys(blank) as (keyof Values)[]) {
    const value = row[key]
    if (typeof value === 'string') values[key] = value
  }
  return { ...values, opensAt: dateInput(row.opensAt), deadline: dateInput(row.deadline) }
}

function changedValues({ row, values }: Editor, locale: Locale): Partial<Values> {
  const prior = valuesOf(row)
  const changes: Partial<Values> = {}
  for (const field of Object.keys(values) as (keyof Values)[]) {
    if ((row && values[field] === prior[field]) || (locale === 'en' && sharedKeys.has(field))) continue
    const isDate = field === 'opensAt' || field === 'deadline'
    changes[field] = values[field] && isDate ? values[field] + '+08:00' : values[field]
  }
  return changes
}

const savedMessages = { save: '岗位已保存。', publish: '岗位已核准公开。', withdraw: '岗位已撤回。' }

export function JobManagement({ site, session, request, onEditingChange }: Props) {
  const [locale, setLocale] = useState<Locale>(site.readLocale ?? site.locales[0] ?? 'zh')
  const [page, setPage] = useState(1)
  const [version, reload] = useState(0)
  const [view, setView] = useState<Page>()
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [editor, setEditor] = useState<Editor>()
  const [pending, setPending] = useState<Pending>()
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | undefined>(undefined)
  const path = api + '/sites/' + site.id + '/jobs/' + locale
  const dirty = !!(editor?.dirty || pending || busy)

  useEffect(() => {
    onEditingChange?.(dirty)
    return () => onEditingChange?.(false)
  }, [dirty, onEditingChange])
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    setView(undefined)
    setLoadError('')
    request({ method: 'GET', path: path + '/' + page }, controller.signal).then(reply => {
      if (controller.signal.aborted) return
      if (reply.status === 401 || reply.status === 403 && !reply.body) return session.onAccessLost()
      if (reply.status !== 200 || !isObject(reply.body) || !Array.isArray(reply.body.rows)) {
        setLoadError('无法读取岗位列表。')
        return
      }
      const next = reply.body as Page
      if (page > next.pages && next.pages > 0) setPage(next.pages)
      else setView(next)
    }).catch(() => { if (!controller.signal.aborted) setLoadError('岗位列表读取失败。') })
    return () => controller.abort()
  }, [path, page, version, request, session])

  const { ask, confirmation } = useConfirmation()
  async function leave() {
    if (busy || (dirty && !await ask('离开岗位编辑，重新读取内容？'))) return false
    setEditor(undefined)
    setPending(undefined)
    setError('')
    return true
  }

  function open(row?: Row) {
    setFeedback('')
    setError('')
    setEditor({ row, values: valuesOf(row), dirty: false })
  }

  async function send(command: Pending) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setFeedback('')
    try {
      const reply = await request({ path, method: 'POST', body: command }, controller.signal)
      if (controller.signal.aborted) return
      if (reply.status === 401 || reply.status === 403 && !reply.body) return session.onAccessLost()
      if (reply.status === 200 || reply.status === 201) {
        setEditor(undefined)
        setPending(undefined)
        setFeedback(savedMessages[command.action])
        setPage(1)
        reload(current => current + 1)
      } else {
        setPending(reply.status >= 500 || reply.status === 202 ? command : undefined)
        setError(issuesOf(reply.body)?.[0]?.message ?? failure(reply))
      }
    } catch {
      if (!controller.signal.aborted) {
        setPending(command)
        setError(failure())
      }
    } finally {
      active.current = undefined
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  async function decide(action: 'publish' | 'withdraw', row: Row) {
    const question = action === 'publish' ? '核准岗位后，资料完整的语言版本会出现在招聘页。确认核准？' :
      '撤回后，岗位的所有公开语言版本都会下线。确认撤回？'
    if (await ask(question)) void send({ requestId: requestKey(), action, jobId: row.id, updatedAt: row.updatedAt })
  }

  const update = (key: keyof Values, text: string) =>
    setEditor(current => current && { ...current, dirty: true, values: { ...current.values, [key]: text } })
  const isEdit = editor && (!editor.row || editor.row.actions.edit)
  const changes = editor && changedValues(editor, locale)
  const hasChanges = !!changes && Object.keys(changes).length > 0 && !!editor?.dirty
  const title = editor?.row ? isEdit ? '编辑岗位' : '查看岗位' : '新增岗位'
  function input(label: string, key: keyof Values, required = false) {
    return <label>{label}<input maxLength={200} required={required} value={editor?.values[key] ?? ''}
      disabled={locale === 'en' && sharedKeys.has(key)}
      onChange={event => update(key, event.target.value)} /></label>
  }
  function select(label: string, key: keyof Values, options: Record<string, string>) {
    return <label>{label}<select value={editor?.values[key] ?? ''} disabled={locale === 'en' && sharedKeys.has(key)}
      onChange={event => update(key, event.target.value)}>
      {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select></label>
  }
  return <section className={studio.studio + ' ' + s.section} aria-label="招聘岗位">
    {confirmation}
    <header className={s.heading}>
      <div>
        {editor && <button type="button" className={s.back} onClick={leave} disabled={busy}>
          <ArrowLeft size={16} aria-hidden />返回岗位列表</button>}
        <h2>{editor ? title : '招聘岗位'}</h2>
      </div>
      <div className={s.tools}>
        {site.locales.length > 1 && <label>内容语言<select aria-label="岗位内容语言" value={locale} onChange={async event => {
          const nextLocale = event.target.value === 'en' ? 'en' : 'zh'
          if (!await leave()) return
          setFeedback('')
          setPage(1)
          setLocale(nextLocale)
        }}>{site.locales.map(value => <option key={value} value={value}>{language(value)}</option>)}</select></label>}
        {!editor && view?.create && <button type="button" className={s.primary} onClick={() => open()} disabled={busy || !!pending}>
          <Plus size={17} aria-hidden />新增岗位
        </button>}
      </div>
    </header>
    {feedback && <p className={s.note} role="status">{feedback}</p>}
    {(error || loadError) && <div className={s.error} role="alert">
      <span>{error || loadError}</span>
      {pending ? <button type="button" onClick={() => void send(pending)} disabled={busy}>重试原请求</button> :
        <button type="button" onClick={async () => { if (await leave()) reload(value => value + 1) }}>重新读取</button>}
    </div>}
    {editor ? <form className={s.editor} onSubmit={async event => {
      event.preventDefault()
      if (!isEdit || pending || !hasChanges) return
      const { row } = editor
      if (row?.publicationState === 'approved' && !await ask('保存后，修改会更新公开岗位。确认保存？')) return
      void send({ requestId: requestKey(), action: 'save', jobId: row?.id, updatedAt: row?.updatedAt, values: changes })
    }}>
      <fieldset disabled={!isEdit || busy || !!pending}>
        <div className={s.fields}>
          {input('岗位名称', 'title', true)}{input('岗位编号', 'jobCode')}
          {input('所属部门', 'department', true)}{input('工作地点', 'location', true)}
          {select('招聘类别', 'employmentType', kinds)}{select('招聘状态', 'status', statuses)}
          {input('参考薪资', 'salaryRange')}{input('学历要求', 'education')}
          {input('经验要求', 'experience')}{select('投递去向', 'applyChannelId', intake)}
          <label>开始投递时间（北京时间）<input type="datetime-local" step={1} value={editor.values.opensAt} disabled={locale === 'en'}
            onChange={event => update('opensAt', event.target.value)} /></label>
          <label>投递截止时间（北京时间）<input type="datetime-local" step={1} required value={editor.values.deadline} disabled={locale === 'en'}
            onChange={event => update('deadline', event.target.value)} /></label>
        </div>
        <label>岗位职责（每行一条）<textarea rows={5} required maxLength={8000} value={editor.values.responsibilities}
          onChange={event => update('responsibilities', event.target.value)} /></label>
        <label>任职资格（每行一条）<textarea rows={5} required maxLength={8000} value={editor.values.requirements}
          onChange={event => update('requirements', event.target.value)} /></label>
      </fieldset>
      {isEdit && <button type="submit" className={s.primary} disabled={busy || !hasChanges || !!pending}>
        {editor.row?.publicationState === 'approved' ? '保存公开变更' : '保存岗位'}
      </button>}
    </form> : !view ? !loadError && <p className={s.note} role="status">正在读取岗位…</p> : <>
      {view.rows.length === 0 && <p className={s.note}>该网站暂无岗位。</p>}
      {view.rows.map(row => <article className={s.row} key={row.id}>
        <div>
          <h3>{row.title || '当前语言尚无岗位名称'}</h3>
          <div className={s.meta}>
            <span>{states[row.publicationState ?? 'pending']}</span>
            {row.department && <span>{row.department}</span>}
            {row.location && <span>{row.location}</span>}
            {Number.isFinite(Date.parse(row.deadline)) && <span>截止 {stamp.format(new Date(row.deadline))}</span>}
          </div>
        </div>
        <div className={s.rowActions}>
          <button type="button" onClick={() => open(row)} disabled={busy || !!pending}>{row.actions.edit ? '编辑' : '查看'}</button>
          {row.actions.preview && row.complete && <a href={'/job-preview/' + site.id + '/' + row.id + '?lang=' + locale}
            target="_blank" rel="noreferrer">预览<ExternalLink size={15} aria-hidden /></a>}
          {row.actions.publish && row.complete && <button type="button" onClick={() => decide('publish', row)} disabled={busy || !!pending}>核准公开</button>}
          {row.actions.withdraw && <button type="button" onClick={() => decide('withdraw', row)} disabled={busy || !!pending}>撤回</button>}
        </div>
      </article>)}
      {view.pages > 1 && <nav className={s.pager} aria-label="岗位分页">
        <span>共 {view.total} 个岗位</span>
        <button type="button" onClick={() => setPage(page - 1)} disabled={page <= 1 || busy || !!pending} aria-label="上一页"><ChevronLeft size={17} /></button>
        <span>{page} / {view.pages}</span>
        <button type="button" onClick={() => setPage(page + 1)} disabled={page >= view.pages || busy || !!pending} aria-label="下一页"><ChevronRight size={17} /></button>
      </nav>}
    </>}
  </section>
}
