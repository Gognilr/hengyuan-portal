'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, FileText } from 'lucide-react'
import type { BlockRenderer, BuilderAccess, BuilderReply, CreationReceipt, Issue, PlanRenderer } from './contracts'
import { language } from './contracts'
import { api, failure, isObject, issuesOf, requestKey, savedRevision } from './transport'
import { Dialog, IssueList, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import {
  adoption, assistantTimeout, buildPrompt, emptyForm, readCandidates,
  type Candidate, type Goal, type PageGoal, type Prompt, type UndoRecord,
} from './assistant-contract'
import { PageComparison, readableDate, ScopeSummary, useCandidateExpiry } from './AssistantViews'
import { CreateSiteWizard } from './CreateSiteWizard'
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
type Offer = { prompt: Prompt; candidate: Candidate }
type Applied = { revision: number; reverse?: UndoRecord }
type Feedback = { text: string; issues?: Issue[]; expected?: boolean }

function explain(reply: BuilderReply): Feedback {
  const issues = issuesOf(reply.body) ?? []
  const code = isObject(reply.body) ? reply.body.code === 'INVALID_PLAN' ? issues[0]?.code : reply.body.code : undefined
  const text = code === 'ASSIST_DISABLED' ? '离线助手已关闭，可继续手工编辑。' :
    code === 'CANDIDATE_EXPIRED' ? '候选已到期。请重新生成并核对。' :
    code === 'STALE' ? '网站、页面或助手配置已有更新。请回到编辑器核对最新内容。' :
    code === 'SCOPE_VIOLATION' ? '未通过使用范围核对。请查看原因，或改用手工编辑。' :
    code === 'TIMEOUT' ? '生成超时，可以重试或手工继续。' :
    code === 'LIMIT' ? '已达到使用上限，可以手工继续。' :
    reply.status === 200 ? '候选内容无法核对，原稿不变。请重新生成或继续手工编辑。' : failure(reply)
  return { text, issues }
}

export function OfflineAssistant(props: AssistantProps) {
  const { session, goal } = props
  if (goal.kind === 'new') {
    if (session.role !== 'super_admin' || !session.platform?.create) return <NoAccess />
    return <CreateSiteWizard session={session} request={props.request} renderPlan={props.renderPlan}
      initialAssistant={goal.mode} assistEnabled onManual={props.manual} onCreated={props.created}
      enterpriseId={goal.enterpriseId} enterpriseName={goal.enterpriseName} onExit={props.back} />
  }
  if (!goal.current.permissions?.edit || !props.openPage || !props.undo || !goal.site.permissions.edit ||
    goal.current.siteId !== goal.site.id || goal.current.id !== goal.snapshot.id || goal.snapshot.siteId !== goal.site.id) return <NoAccess />
  return <PageAssistant key={JSON.stringify([session.scopeKey, goal.site.id, goal.snapshot.id, goal.snapshot.locale,
    goal.snapshot.revision, goal.blockKey, goal.undo?.requestId])} {...props} goal={goal} />
}

function PageAssistant(props: AssistantProps & { goal: PageGoal }) {
  const { session, goal, back, manual, openPage, undo } = props
  const { busy, denied, run, cancel } = useOperation(props)
  const [offer, setOffer] = useState<Offer>()
  const [accepted, setAccepted] = useState(false)
  const [dialog, setDialog] = useState<'adopt' | 'abandon'>()
  const [feedback, setFeedback] = useState<Feedback>()
  const [pending, setPending] = useState<string>()
  const [retryable, setRetryable] = useState(false)
  const [applied, setApplied] = useState<Applied>()
  const proposal = useRef<HTMLHeadingElement>(null)
  const acknowledgement = useRef<HTMLHeadingElement>(null)
  const prompt = offer?.prompt ?? buildPrompt(goal, emptyForm)
  const chosen = offer?.candidate
  const expired = useCandidateExpiry(chosen?.expires)
  const english = goal.snapshot.locale === 'en'
  const reverse = typeof prompt !== 'string' && (prompt.lock.kind === 'translation' ? !!prompt.lock.before :
    prompt.lock.kind === 'layout' && prompt.lock.after === 'rows')
  const label = english ? reverse ? '撤销英文标题' : '英文标题建议' : reverse ? '撤销项目版式' : '局部改版'
  useLeaveWarning(!denied && !applied && !!(pending || offer))
  useLayoutEffect(() => {
    if (applied) acknowledgement.current?.focus()
    else if (offer) proposal.current?.focus()
  }, [applied, offer])

  async function generate() {
    if (busy || offer || pending || applied || typeof prompt === 'string') return
    setFeedback(undefined); setAccepted(false)
    const reply = await run(prompt.command, false, assistantTimeout)
    if (!reply) return
    try {
      const candidate = readCandidates(reply, prompt, Date.now())?.[0]
      if (!candidate) { setFeedback(explain(reply)); return }
      setOffer({ prompt, candidate })
    } catch {
      setFeedback({ text: '候选内容无法核对，已停止采用。原稿不变。' })
    }
  }

  async function commit(lookup = false) {
    if (!offer || !chosen || busy || applied) return
    if (lookup ? !pending : dialog !== 'adopt' || !accepted || expired || (pending && !retryable) ||
        chosen.issues.some(i => i.severity === 'error') || Date.now() >= chosen.expires) return
    const id = pending ?? requestKey()
    setPending(id); setRetryable(false); setFeedback(undefined)
    const reply = await run(lookup ? { method: 'GET', path: api + '/requests/' + id }
      : adoption(chosen, offer.prompt, id), lookup, assistantTimeout)
    if (!reply) return
    setDialog(undefined)
    if (!lookup || isObject(reply.body) && reply.body.state === 'ready') {
      const revision = savedRevision(reply, offer.prompt.base)
      if (revision === offer.prompt.base + 1) {
        const record: UndoRecord | undefined = reverse ? undefined : {
          requestId: id, siteId: goal.site.id, pageId: goal.current.id, revision, mode: english ? 'translate' : 'revise',
        }
        setPending(undefined); setApplied({ revision, reverse: record }); setOffer(undefined)
        const issues = issuesOf(reply.body) ?? []
        if (issues.length) setFeedback({ text: '以下内容仍需在发布前处理。', issues, expected: true })
        return
      }
    }
    if (!pending && !lookup && reply.status >= 400 && reply.status < 500 &&
        !(isObject(reply.body) && reply.body.code === 'KEY_REUSED')) {
      setPending(undefined); setOffer(undefined); setAccepted(false); setFeedback(explain(reply))
      return
    }
    const notFound = lookup && reply.status === 404
    const failed = lookup && reply.status === 200 && isObject(reply.body) && reply.body.state === 'failed' && reply.body.retryable === true
    setRetryable(failed)
    setFeedback({
      text: notFound ? '未查到原请求。不能据此认定写入失败，请先核对原稿。' :
        failed ? '原任务未完成，请使用原编号重试，或返回核对。' :
        '尚不能确认草稿是否已保存。请查询原请求，不要重新发起新操作。',
      expected: true,
    })
  }

  if (denied) return <NoAccess />
  const locked = busy || !!pending
  const subject = goal.site.name + ' / ' + (goal.sourceTitle || goal.current.title || '/' + goal.current.slug) +
    ' · ' + language(goal.snapshot.locale) + ' · v' + goal.snapshot.revision
  const saveLabel = pending ? '使用原编号重试' : reverse ? '仅撤销此项并保存草稿' : '仅采用此项并保存草稿'
  const notice = feedback && <div className={s.stack}>
    <Notice tone={feedback.expected ? 'warning' : 'danger'}>{feedback.text}</Notice>
    <IssueList issues={feedback.issues ?? []} />
  </div>
  return <section className={s.studio} aria-label={label}>
    <div className={s.topbar}>
      <button type="button" disabled={busy}
        onClick={() => applied ? props.dashboard() : pending ? setDialog('abandon') : back()}>
        <ArrowLeft size={16} />{applied ? '返回工作台' : '返回编辑器'}
      </button>
      <strong className={s.grow}>{subject}</strong>
      <span>离线规则 · {applied ? '草稿已保存' : pending ? '结果待核对' : '未写入'} · {session.account}</span>
    </div>
    <div className={s.content}>
      {applied ? <section className={s.panel}>
        <h1 ref={acknowledgement} tabIndex={-1}>草稿已保存</h1>
        <Notice tone="success">{reverse ? '已撤销所选项目。' : '已采用所选项目。'}新草稿 v{applied.revision}，公开版本未改变。</Notice>
        {english && <Notice tone="warning">{reverse ? '英文标题已恢复为空，请另行补充。' :
          '英文标题尚未人工复核。请在编辑器检查并确认保存，随后才能发布。'}</Notice>}
        {notice}
        <div className={s.row}>
          <button type="button" className={s.primary} onClick={() => openPage?.(applied.reverse)}>
            {english && !reverse ? '核对英文标题' : '查看新草稿'}
          </button>
          {applied.reverse && <button type="button" onClick={() => { if (applied.reverse) undo?.(applied.reverse) }}>
            {english ? '核对并撤销本次翻译' : '核对并撤销本次改版'}
          </button>}
        </div>
      </section> : <>
        <div className={s.split}><h1>{label}</h1>
          <button type="button" disabled={locked} onClick={() => manual()}><FileText size={16} />继续手工编辑</button>
        </div>
        <Notice>仅使用当前平台的离线规则。预估费用 0，不上传原图，不外发给模型。候选最多保留 15 分钟。</Notice>
        <div className={s.stack}>
          <section className={s.panel}>
            <h2>核对操作范围</h2>
            {typeof prompt === 'string' ? <Notice tone="warning">{prompt}</Notice> : <ScopeSummary goal={goal} prompt={prompt} />}
            {!offer && <button type="button" className={s.primary} disabled={busy || typeof prompt === 'string'}
              onClick={() => void generate()}>{busy ? '正在生成…' : reverse ? '生成撤销候选' : '生成候选'}</button>}
            {busy && !offer && <button type="button" onClick={() => {
              cancel(); setFeedback({ text: '已取消生成，原稿不变。', expected: true })
            }}>取消生成</button>}
            {!offer && notice}
          </section>
          {offer && chosen && <section className={s.panel} aria-busy={busy}>
            <h2 ref={proposal} tabIndex={-1}>候选与差异</h2>
            {notice}
            {expired ? <Notice tone="warning">候选已到期。{pending ? '请核实已提交的原请求。' : '请重新生成。'}</Notice> : <>
              <p>仅 1 处变更 · {english ? '英文标题' : '项目索引版式'} · 有效至 {readableDate(chosen.expires)}</p>
              <PageComparison prompt={offer.prompt} goal={goal} renderBlock={props.renderBlock} />
              <IssueList issues={chosen.issues} />
              <label className={s.check}>
                <input type="checkbox" disabled={locked} checked={accepted} onChange={e => setAccepted(e.target.checked)} />
                已核对版本和差异，只{reverse ? '撤销' : '采用'}这一项
              </label>
              <button type="button" className={s.primary} disabled={!accepted || busy || (!!pending && !retryable) || chosen.issues.some(i => i.severity === 'error')}
                onClick={() => setDialog('adopt')}>{saveLabel}</button>
            </>}
            {pending ? <div className={s.stack}>
              <p>请求编号　<code>{pending}</code></p>
              <button type="button" disabled={busy} onClick={() => void commit(true)}>查询原请求</button>
            </div> : <div className={s.row}>
              <button type="button" disabled={busy} onClick={back}>拒绝并返回原处</button>
              <button type="button" disabled={busy} onClick={() => {
                setOffer(undefined); setAccepted(false); setFeedback(undefined); setDialog(undefined)
              }}>丢弃候选，重新选择</button>
            </div>}
          </section>}
        </div>
      </>}
    </div>
    {dialog === 'adopt' && chosen && offer && <Dialog title={reverse ? '仅撤销这一项？' : '仅保存这份草稿？'}
      busy={busy} close={() => setDialog(undefined)}>
      <p>{subject}</p>
      <ScopeSummary goal={goal} prompt={offer.prompt} />
      {expired ? <Notice tone="warning">候选已过期，请返回核对。</Notice> :
        <p>{pending ? '只重试上次操作，不重新生成候选。' : '确认后才写入草稿。发布需要另行检查。'}</p>}
      <div className={s.row}>
        <button type="button" disabled={busy} onClick={() => setDialog(undefined)}>继续核对</button>
        <button type="button" className={s.primary} disabled={busy || expired} onClick={() => void commit()}>
          <Check size={16} />{busy ? '正在确认…' : saveLabel}
        </button>
      </div>
    </Dialog>}
    {dialog === 'abandon' && <Dialog title="离开离线助手？" close={() => setDialog(undefined)}>
      <Notice tone="warning">请求 {pending} 的结果仍未确认。退出不能取消写入。请先核对站点与服务器版本。</Notice>
      <div className={s.row}>
        <button type="button" onClick={() => setDialog(undefined)}>留在此页</button>
        <button type="button" className={s.danger} onClick={back}>离开并核对</button>
      </div>
    </Dialog>}
  </section>
}
