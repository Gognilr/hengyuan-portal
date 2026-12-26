'use client'

import React, { useRef, useState } from 'react'
import { CheckCircle2, Copy, Send } from 'lucide-react'
import type { PublicIntake } from '@/lib/intake/contract'
import { useIntakeRequest } from '@/lib/useIntakeFetch'

type Receipt = {
  receiptNo: string
  withdrawn?: boolean
  query: boolean
  notification: 'sent' | 'failed' | 'pending'
}

type Phase = 'ready' | 'sending' | 'uncertain' | 'expired' | 'closed' | 'invalid' | 'limited'
type Disclosure = Omit<PublicIntake, 'form'>

/** A lost response must be reconciled with the original bytes and key, even
 * when a product prefill or a configuration update occurred in the meantime. */
export function usePublicSubmission(intake: Disclosure, url: string, onReceived: () => void) {
  const request = useIntakeRequest()
  const original = useRef<string | null>(null)
  const busy = useRef(false)
  const received = useRef(false)
  const [consent, setConsent] = useState(false)
  const [phase, setPhase] = useState<Phase>('ready')
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const locked = phase === 'sending' || phase === 'uncertain' || phase === 'expired' || phase === 'closed'

  async function send(body?: object) {
    if (busy.current || received.current || !consent || !intake.open) return
    if (body && !locked) {
      const { placement, locale, version } = intake
      original.current = JSON.stringify({ ...body, intake: { placement, locale, version, consent: true } })
    } else if (body || phase !== 'uncertain') return
    if (!original.current) return
    busy.current = true
    setPhase('sending')
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 30000)
    try {
      const response = await request.send(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: original.current,
        signal: controller.signal, cache: 'no-store', redirect: 'error',
      })
      if (response.status === 409) { setPhase('expired'); return }
      if (response.status === 403 || response.status === 404) { setPhase('closed'); return }
      if (response.status === 429) { setPhase(body ? 'limited' : 'uncertain'); return }
      if (response.status === 400 || response.status === 422) { setPhase('invalid'); return }
      const data = response.ok && await response.json()
      if (data?.ok !== true || typeof data.receiptNo !== 'string' || !data.receiptNo.trim()) {
        setPhase('uncertain')
        return
      }
      received.current = true
      original.current = null
      request.clear()
      setReceipt({
        receiptNo: data.receiptNo,
        ...(intake.kind === 'supplier' && data.status === 'withdrawn' && {withdrawn:true}),
        query: data.query === true && intake.query,
        notification: data.notification === 'sent' || data.notification === 'failed' ? data.notification : 'pending',
      })
      setConsent(false)
      setPhase('ready')
      onReceived()
    } catch {
      setPhase('uncertain')
    } finally {
      window.clearTimeout(timer)
      busy.current = false
    }
  }

  function next() {
    received.current = false
    setReceipt(null)
    setPhase('ready')
  }

  return { consent, setConsent, phase, receipt, locked, send, next }
}

type Submission = ReturnType<typeof usePublicSubmission>

export function IntakeClosed({ intake }: { intake: Disclosure }) {
  const en = intake.locale === 'en'
  return <div role="status" className="space-y-2">
    <h3 className="font-bold">{intake.mode === 'paused'
      ? (en ? 'Online submissions are paused.' : '当前暂停在线受理。')
      : (en ? 'Online submissions are unavailable.' : '当前未开放在线受理。')}</h3>
    {intake.kind === 'form' && intake.purpose && <p>{intake.purpose}</p>}
    {intake.mode === 'info' && intake.notice && <p className="whitespace-pre-line">{intake.notice}</p>}
    {intake.mode === 'paused' && intake.paused && <p>{intake.paused}</p>}
    {intake.alternative && <p>{intake.alternative}</p>}
  </div>
}

export function IntakeConsent({ intake, submission }: { intake: Disclosure; submission: Submission }) {
  const en = intake.locale === 'en'
  return <div className="space-y-2 text-sm leading-relaxed break-words">
    <p>{en ? 'Purpose' : '办理用途'} · {intake.purpose}</p>
    <p>{en ? 'Why these fields are required' : '必填原因'} · {intake.reason}</p>
    <p className="whitespace-pre-line">{intake.notice}</p>
    <p>{en ? 'Retention period' : '保留期限'} · {intake.retentionDays}{en ? ' days' : ' 天'}</p>
    <p>{intake.query ? (en ? 'This receipt supports online tracking.' : '接收后可凭回执在线查询。')
      : (en ? 'Online tracking is unavailable for this receipt.' : '本次回执不支持在线查询。')}</p>
    <label className="flex items-start gap-2 min-h-11 py-2">
      <input className="mt-1 shrink-0" type="checkbox" required checked={submission.consent}
        style={{ minWidth: 20, minHeight: 20 }} onChange={event => submission.setConsent(event.target.checked)} />
      <span>{en ? 'I have read and agree to this notice' : '我已阅读并同意以上告知'}（{intake.noticeVersion}）</span>
    </label>
  </div>
}

const messages = {
  invalid: ['请核对必填项和填写格式后再提交。', 'Review the required fields and their format before submitting.'],
  limited: ['提交过于频繁，请稍后重试。', 'Please wait before trying again.'],
  expired: ['表单版本或原请求已变更，请刷新并重新核对告知与内容。', 'The form or original request has changed. Reload and review the notice and your entry.'],
  closed: ['当前渠道已停收，请刷新查看最新联系说明。', 'This channel is closed. Reload for current contact information.'],
  uncertain: ['正在确认是否收到。请使用原请求核对结果，无需重新填写。', 'Receipt is unconfirmed. Check the original request without starting a new entry.'],
}

export function IntakeSubmit({ intake, submission, primary, foreground, label }: {
  intake: Disclosure; submission: Submission; primary: string; foreground?: string; label?: string | null
}) {
  const en = intake.locale === 'en'
  const { phase } = submission
  const refresh = phase === 'expired' || phase === 'closed'
  const retry = phase === 'uncertain'
  return <>
    {phase !== 'ready' && phase !== 'sending' && <p role="alert" className="text-sm leading-relaxed">
      {messages[phase][en ? 1 : 0]}
    </p>}
    <div className="flex justify-end pt-2">
      <button type={refresh || retry ? 'button' : 'submit'}
        onClick={refresh ? () => window.location.reload() : retry ? () => void submission.send() : undefined}
        disabled={phase === 'sending' || (!refresh && !submission.consent)}
        className="inline-flex min-h-11 items-center justify-center gap-2 px-7 py-3.5 text-[14px] font-semibold transition-colors hover:brightness-110 disabled:opacity-50"
        style={{ backgroundColor: primary, color: foreground ?? '#fff' }}>
        {!refresh && !retry && <Send className="h-4 w-4" aria-hidden="true" />}
        {refresh ? (en ? 'Reload' : '刷新页面') : retry ? (en ? 'Check original request' : '核对原请求')
          : phase === 'sending' ? (en ? 'Submitting…' : '正在提交…')
            : label || (en ? 'Submit and get receipt' : '提交并获取回执编号')}
      </button>
    </div>
  </>
}

export function IntakeReceipt({ intake, submission, siteSlug, message }: {
  intake: Disclosure; submission: Submission; siteSlug: string; message?: string | null
}) {
  const en = intake.locale === 'en'
  const [copied, setCopied] = useState<boolean | null>(null)
  const { receipt } = submission
  if (!receipt) return null
  const { receiptNo, notification, query } = receipt
  const copy = async () => {
    try { await navigator.clipboard.writeText(receiptNo); setCopied(true) }
    catch { setCopied(false) }
  }
  return <div role="status" className="space-y-4 py-6">
    <h3 className="flex items-center gap-2 font-bold text-lg">
      <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden="true" />
      {en ? 'Submission received' : '提交已接收'}
    </h3>
    {notification === 'sent' && message && <p>{message}</p>}
    {notification !== 'sent' && <p>{notification === 'failed'
      ? (en ? 'The notification failed. Your entry was received. Do not submit again.' : '接收成功，通知发送失败。请保留回执，无需重复提交。')
      : (en ? 'Notification is pending. Do not submit again.' : '通知待发送，无需重复提交。')}</p>}
    <div className="space-y-2 border px-4 py-3">
      <p className="text-sm">{en ? 'Keep your receipt private.' : '请妥善保管完整回执，勿转发他人。'}</p>
      <p className="font-mono text-lg font-semibold break-all select-all">{receiptNo}</p>
      <button type="button" className="inline-flex items-center gap-2 min-h-11 underline" onClick={copy}>
        <Copy className="h-4 w-4" aria-hidden="true" />
        {copied ? (en ? 'Copied' : '已复制') : (en ? 'Copy receipt' : '复制回执')}
      </button>
      {copied === false && <p>{en ? 'Select the receipt and copy it manually.' : '请选中回执手动复制。'}</p>}
    </div>
    {query ? <p>
      <a className="underline" href={'/sites/' + siteSlug + '/support' + (en ? '?lang=en' : '') + '#track'}>
        {en ? 'Check progress' : '查询进度'}
      </a>
      {en ? ' with this receipt and the last four digits of the phone number, if provided.'
        : '时请使用完整回执，留有电话的还需核验号码后四位。'}
    </p> : <p>{en ? 'Online tracking is unavailable for this receipt.' : '此回执不支持在线查询。'}</p>}
    <button type="button" className="min-h-11 underline" onClick={submission.next}>
      {en ? 'Start a new entry' : '继续填写新登记'}
    </button>
  </div>
}
