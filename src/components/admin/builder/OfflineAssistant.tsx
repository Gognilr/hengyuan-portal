import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, FileText } from 'lucide-react'
import { localRules } from '../../../lib/builder/offline/policy'
import type {
  BlockRenderer, BuilderAccess, BuilderReply, CreationReceipt, Issue, PlanRenderer,
} from './contracts'
import { canEdit, language, themeNames } from './contracts'
import { api, creationReceipt, failure, isObject, issuesOf, requestKey, savedRevision } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import { adoption, buildPrompt, emptyForm, manualSeed, readCandidates, type Candidate, type Form, type Goal, type Prompt, type UndoRecord } from './assistant-contract'
import { BriefFields, ProposalView, readableDate, ScopeSummary } from './AssistantViews'
import type { Intent } from './starter'
import s from './studio.module.css'

export type AssistantProps = BuilderAccess & {
  goal: Goal
  renderPlan: PlanRenderer
  renderBlock: BlockRenderer
  manual: (seed?: Intent) => void
  created: (receipt: CreationReceipt) => void
  openPage?: (undo?: UndoRecord) => void
  undo?: (record: UndoRecord) => void
  dashboard: () => void
  back: () => void
}
type Offer = { prompt: Prompt; options: Candidate[] }
type Applied =
  | { kind: 'new'; receipt: CreationReceipt }
  | { kind: 'page'; revision: number; reverse?: UndoRecord }
type Feedback = { text: string; issues?: Issue[]; expected?: boolean }
const nameOf = (goal: Goal) => goal.kind === 'page'
  ? goal.snapshot.locale === 'en' ? '英文标题建议' : '局部改版'
  : goal.mode === 'reference' ? '授权参考' : '一句话建站'

function explain(reply: BuilderReply, writing: boolean): Feedback {
  const code = isObject(reply.body) ? reply.body.code : undefined
  const issues = issuesOf(reply.body) ?? []
  const text = code === 'ASSIST_DISABLED' ? '离线助手已关闭，输入仍保留。' :
    code === 'CANDIDATE_EXPIRED' ? '候选已到期。请重新生成并核对。' :
    code === 'STALE' ? '网站或页面已有更新。请回到编辑器核对最新内容，再生成建议。' :
    code === 'SCOPE_VIOLATION' ? '未通过使用范围核对。请查看原因，或改用手工编辑。' :
    code === 'PATH_TAKEN' ? '网站路径已占用，请修改路径再生成。' :
    writing ? failure(reply.status ? reply : undefined) :
    code === 'TIMEOUT' ? '生成超时，已保留输入。可以重试或手工继续。' :
    '本次未获得符合要求的候选。请核对输入或继续手工编辑。'
  return { text, issues }
}

export function OfflineAssistant(props: AssistantProps) {
  const { session, goal } = props
  if (goal.kind === 'new' ? session.role !== 'super_admin' : !canEdit(session.role) ||
    !props.openPage || !props.undo || !goal.site.permissions.edit || goal.current.siteId !== goal.site.id || goal.current.id !== goal.snapshot.id) return <NoAccess />
  return <Assistant key={JSON.stringify([session.scopeKey, goal.kind === 'new' ? goal.mode :
    [goal.site.id, goal.snapshot.id, goal.snapshot.locale, goal.snapshot.revision, goal.blockKey]])} {...props} />
}

function Assistant(props: AssistantProps) {
  const { session, goal, back, manual, created, openPage, undo } = props
  const { busy, denied, run, cancel } = useOperation(props)
  const [form, setForm] = useState<Form>(emptyForm)
  const [offer, setOffer] = useState<Offer>()
  const [selection, setSelection] = useState(0)
  const [review, setReview] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [dialog, setDialog] = useState<'adopt' | 'leave' | 'abandon'>()
  const [feedback, setFeedback] = useState<Feedback>()
  const [pending, setPending] = useState<string>()
  const [applied, setApplied] = useState<Applied>()
  const [expired, setExpired] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const [generating, setGenerating] = useState(false)
  const proposal = useRef<HTMLHeadingElement>(null)
  const formTitle = useRef<HTMLHeadingElement>(null)
  const acknowledgement = useRef<HTMLHeadingElement>(null)
  const prompt = offer?.prompt ?? buildPrompt(goal, form)
  const chosen = offer?.options[selection]
  const newSite = goal.kind === 'new'
  const dirty = !!pending || !applied && !!(offer || newSite && (form.name || form.brief || form.key))
  const storageKey = 'builder:create:' + (session.requestNamespace ?? session.scopeKey)
  const label = nameOf(goal)
  useLeaveWarning(!denied && dirty)
  useLayoutEffect(() => {
    if (applied) acknowledgement.current?.focus()
    else if (offer && !dialog) proposal.current?.focus()
  }, [applied, offer, review, dialog])

  useEffect(() => {
    if (!chosen || applied) return
    const expires = chosen.expires
    const invalidate = () => {
      if (Date.now() >= expires) {
        setExpired(true)
        setAccepted(false)
        setDialog(previous => previous === 'adopt' ? undefined : previous)
      }
    }
    const timer = setTimeout(invalidate, Math.max(0, expires - Date.now()))
    document.addEventListener('visibilitychange', invalidate)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', invalidate)
    }
  }, [chosen, applied])

  function discard() {
    if (pending || busy) return
    setOffer(undefined); setSelection(0); setAccepted(false); setReview(false); setExpired(false); setFeedback(undefined)
    formTitle.current?.focus()
  }
  function change(next: Partial<Form>) {
    if (busy || pending || offer) return
    setFeedback(undefined)
    setForm(old => ({ ...old, ...next }))
  }
  async function generate() {
    if (busy || offer || pending || applied) return
    if (typeof prompt === 'string') { setFeedback({ text: prompt }); return }
    setGenerating(true); setFeedback(undefined)
    const reply = await run(prompt.command, false, localRules.timeoutMs)
    if (!reply) return
    setGenerating(false)
    try {
      const options = readCandidates(reply, prompt, Date.now())
      if (!options) { setFeedback(explain(reply, false)); return }
      setOffer({ prompt, options }); setSelection(0); setAccepted(false); setExpired(false); setReview(false)
    } catch {
      setFeedback({ text: '候选内容无法核对，已停止采用。原输入不变。' })
    }
  }
  function remember(id: string) {
    if (!newSite) return true
    try {
      const prior = sessionStorage.getItem(storageKey)
      if (prior && prior !== id) return false
      // No candidate, authorization evidence, request body or account token.
      sessionStorage.setItem(storageKey, id)
    } catch { setStorageError(true) }
    return true
  }
  function release(id: string) {
    setPending(undefined)
    if (!newSite) return
    try { if (sessionStorage.getItem(storageKey) === id) sessionStorage.removeItem(storageKey) }
    catch { setStorageError(true) }
  }
  async function commit(lookup = false) {
    if (!offer || !chosen || busy || applied) return
    if (lookup ? !pending : dialog !== 'adopt' || !review || !accepted || expired ||
        chosen.issues.some(i => i.severity === 'error') || Date.now() >= chosen.expires) return
    const id = pending ?? requestKey()
    if (!lookup && !remember(id)) {
      setFeedback({ text: '另有一笔建站请求未核实。请返回新建向导，先查询原任务。' })
      setDialog(undefined); return
    }
    setPending(id); setFeedback(undefined)
    const reply = await run(lookup ? { method: 'GET', path: api + '/requests/' + id }
      : adoption(chosen, offer.prompt, id), lookup, localRules.timeoutMs)
    if (!reply) return
    setDialog(undefined)
    if (!lookup || isObject(reply.body) && reply.body.state === 'ready') {
      if (goal.kind === 'new' && chosen.plan) {
        const receipt = creationReceipt(reply, chosen.plan.pages.map(page => page.key))
        if (receipt) {
          release(id); setApplied({ kind: 'new', receipt }); setOffer(undefined); return
        }
      } else if (goal.kind === 'page') {
        const revision = savedRevision(reply, offer.prompt.base)
        if (revision === offer.prompt.base + 1) {
          const lock = offer.prompt.lock
          const reverse = lock.kind === 'layout' && lock.after === 'gallery'
            ? { requestId: id, siteId: goal.site.id, pageId: goal.current.id, revision } : undefined
          release(id); setApplied({ kind: 'page', revision, reverse })
          setOffer(undefined)
          const issues = issuesOf(reply.body) ?? []
          if (issues.length) setFeedback({ text: '以下内容仍需在发布前处理。', issues, expected: true })
          return
        }
      }
    }
    if (!pending && !lookup && reply.status >= 400 && reply.status < 500) {
      release(id); setOffer(undefined); setReview(false); setAccepted(false); setExpired(false)
      setFeedback(explain(reply, true))
      return
    }
    const notFound = lookup && reply.status === 404
    const failed = lookup && isObject(reply.body) && reply.body.state === 'failed'
    setFeedback({
      text: notFound ? '未查到原请求。不能据此认定写入失败，请先核对原站点或草稿。' :
        failed ? '原任务未完成，请使用原编号重试，或返回核对。' :
        '尚不能确认草稿是否已保存。请查询原请求，不要重新生成或发起新操作。',
      expected: true,
    })
  }

  if (denied) return <NoAccess />
  const locked = busy || !!pending
  const subject = goal.kind === 'page'
    ? goal.site.name + ' / ' + (goal.sourceTitle || goal.current.title || '/' + goal.current.slug) +
      ' · ' + language(goal.snapshot.locale) + ' · v' + goal.snapshot.revision
    : (chosen?.plan?.site.name || (form.sample ? '虚构演练' : form.name) || '新站') + ' · 中文'
  const saveLabel = pending ? '使用原编号重试' : '采用所选并保存草稿'
  const notice = feedback && <div className={s.stack}>
    <Notice tone={feedback.expected ? 'warning' : 'danger'}>{feedback.text}</Notice>
    <IssueList issues={feedback.issues ?? []} />
  </div>
  return <section className={s.studio} aria-label={label}>
    <div className={s.topbar}>
      <button type="button" disabled={busy}
        onClick={() => applied ? props.dashboard() : pending ? setDialog('abandon') : dirty ? setDialog('leave') : back()}>
        <ArrowLeft size={16} />{applied ? '返回工作台' : '返回'}
      </button>
      <strong className={s.grow}>{subject}</strong>
      <span>离线规则 · {applied ? '草稿已保存' : pending ? '结果待核对' : '未写入'} · {session.account}</span>
    </div>
    <div className={s.content}>
      {applied ? <section className={s.panel}>
        <h1 ref={acknowledgement} tabIndex={-1}>草稿已保存</h1>
        {applied.kind === 'new' ? <>
          <Notice tone="success">新站已创建，共 {Object.keys(applied.receipt.pageIds).length} 页。未发布，未加入公开目录。</Notice>
          <button type="button" className={s.primary} onClick={() => created(applied.receipt)}>进入工作室</button>
        </> : <>
          <Notice tone="success">新草稿 v{applied.revision}。公开版本未改变。</Notice>
          {goal.kind === 'page' && goal.snapshot.locale === 'en' &&
            <Notice tone="warning">英文标题尚未人工复核。请在编辑器检查并确认保存，随后才能发布。</Notice>}
          {notice}
          <div className={s.row}>
            <button type="button" className={s.primary} onClick={() => openPage?.(applied.reverse)}>
              {goal.kind === 'page' && goal.snapshot.locale === 'en' ? '核对英文标题' : '查看新草稿'}
            </button>
            {applied.reverse && <button type="button" onClick={() => undo?.(applied.reverse!)}>核对并撤销本次改版</button>}
          </div>
        </>}
      </section> : <>
        <div className={s.split}><h1>{label}</h1>
          <button type="button" disabled={locked}
            onClick={() => manual(newSite ? manualSeed(form, chosen?.plan) : undefined)}>
            <FileText size={16} />继续手工编辑
          </button>
        </div>
        <Notice>仅使用当前平台的离线规则。预估费用 0，不上传原图，不外发给模型。候选最多保留 15 分钟。</Notice>
        <div className={newSite ? s.assistGrid : s.stack}>
          <section className={s.panel}>
            <h2 ref={formTitle} tabIndex={-1}>{newSite ? '建站要求' : '核对操作范围'}</h2>
            {goal.kind === 'new' && <fieldset className={s.stack} disabled={locked || !!offer}>
              <BriefFields mode={goal.mode} form={form} change={change} />
            </fieldset>}
            {goal.kind === 'page' && typeof prompt === 'string' ? <Notice tone="warning">{prompt}</Notice> :
              <ScopeSummary goal={goal} prompt={prompt} />}
            {offer ? <button type="button" disabled={locked} onClick={discard}>丢弃候选，重新选择</button> :
              <button type="button" className={s.primary}
                disabled={busy || typeof prompt === 'string' && goal.kind === 'page'} onClick={() => void generate()}>
                {generating ? '正在生成…' : '生成候选'}
              </button>}
            {generating && <button type="button" onClick={() => {
              cancel(); setGenerating(false); setFeedback({ text: '已取消生成，原稿不变。', expected: true })
            }}>取消生成</button>}
            {!offer && notice}
          </section>
          <section className={s.panel} aria-busy={busy}>
            <h2 ref={proposal} tabIndex={-1}>候选与差异</h2>
            {offer && chosen ? <>
              {storageError && <Notice tone="warning">本次无法留存请求编号。请保留此窗口直至确认结果。</Notice>}
              {notice}
              {expired ? <Notice tone="warning">候选或参考授权已到期。请先核实已提交的请求，再重新生成。</Notice> : <>
                <p>共 {offer.options.length} 份方案 · 有效至 {readableDate(chosen.expires)}</p>
                {!review ? <>
                  <p>{chosen.plan ? chosen.plan.pages.length + ' 个页面，采用前需核对 ' + chosen.unverified.length + ' 处内容。'
                    : '仅 1 处变更：' + (offer.prompt.lock.kind === 'translation' ? '英文标题' : '项目索引版式')}</p>
                  <button type="button" className={s.primary} onClick={() => setReview(true)}>查看差异</button>
                </> : <>
                  <ProposalView options={offer.options} prompt={offer.prompt} goal={goal} index={selection}
                    disabled={locked} renderPlan={props.renderPlan} renderBlock={props.renderBlock}
                    choose={index => { if (!locked) { setSelection(index); setAccepted(false) } }} />
                  <IssueList issues={chosen.issues} />
                  <label className={s.check}>
                    <input type="checkbox" disabled={locked} checked={accepted} onChange={e => setAccepted(e.target.checked)} />
                    已核对范围、差异及待核内容，只采用所选方案
                  </label>
                  <button type="button" className={s.primary} disabled={!accepted || busy || chosen.issues.some(i => i.severity === 'error')}
                    onClick={() => setDialog('adopt')}>{saveLabel}</button>
                </>}
              </>}
              {pending && <div className={s.stack}>
                <p>请求编号：<code>{pending}</code></p>
                <button type="button" disabled={busy} onClick={() => void commit(true)}>查询原请求</button>
              </div>}
            </> : <p role="status" className={s.muted}>{generating ? '正在计算离线建议…' :
              '尚无候选。生成后先核对差异，再决定是否采用。'}</p>}
          </section>
        </div>
      </>}
    </div>
    {dialog === 'adopt' && chosen && <Dialog title="仅保存这份草稿？" busy={busy} close={() => setDialog(undefined)}>
      <p>{subject}</p>
      {chosen.plan && <p>/sites/{chosen.plan.site.slug} · {themeNames[chosen.plan.site.theme]} · {chosen.plan.pages.length} 个页面</p>}
      <ScopeSummary goal={goal} prompt={prompt} />
      <p>{pending ? '只重试上次操作，不重新生成候选。' : '确认后才写入草稿。发布需要另行检查。'}</p>
      <div className={s.row}>
        <button type="button" disabled={busy} onClick={() => setDialog(undefined)}>继续核对</button>
        <button type="button" className={s.primary} disabled={busy || expired} onClick={() => void commit()}>
          <Check size={16} />{busy ? '正在确认…' : saveLabel}
        </button>
      </div>
    </Dialog>}
    {(dialog === 'leave' || dialog === 'abandon') && <Dialog title="离开离线助手？" close={() => setDialog(undefined)}>
      {pending ? <Notice tone="warning">请求 {pending} 的结果仍未确认。退出不能取消写入。请先核对站点与服务器版本。</Notice> :
        <p>当前输入和未采用的候选将从此页清除，不会更改草稿或公开页面。</p>}
      <div className={s.row}>
        <button type="button" onClick={() => setDialog(undefined)}>留在此页</button>
        <button type="button" className={s.danger} onClick={back}>离开并核对</button>
      </div>
    </Dialog>}
  </section>
}
