'use client'

import React, { useRef, useState, useSyncExternalStore } from 'react'
import { maxApplicationBytes } from '@/lib/intake/contract'
import type { PublicProtected, ProtectedQueue } from '@/lib/intake/protected-contract'
import s from './ProtectedChannels.module.css'

type Props = { siteId: number; siteSlug: string; channel: PublicProtected }
type Original = { body: string; key: string }
type Phase = 'ready' | 'sending' | 'file' | 'invalid' | 'limited' | 'expired' | 'closed' | 'uncertain'
type Progress = { state: 'new' | 'working' | 'resolved'; reply?: string }
const progress = {
  new: ['已收到', 'Received'], working: ['办理中', 'In progress'], resolved: ['已办结', 'Resolved'],
}
const messages = {
  file: ['请选择一份可读取且不超过 2 MiB 的 PDF 文件。', 'Choose a readable PDF up to 2 MiB.'],
  invalid: ['请核对必填内容、联系电话和附件格式。', 'Check the required information, phone number and file format.'],
  limited: ['提交过于频繁，请稍后重试。', 'Please wait before trying again.'],
  expired: ['受理规则或原请求已变更，请刷新页面并重新核对告知。', 'The terms or request changed. Reload and review the notice.'],
  closed: ['此渠道已停收，请刷新查看最新指引。', 'This channel is closed. Reload for current guidance.'],
  uncertain: ['正在确认是否收到。请核对原请求，无需重新填写。', 'Receipt is unconfirmed. Check the original request without starting another submission.'],
}

function subscribe(callback: () => void) {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}

function receiptFor(queue: ProtectedQueue, value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(queue === 'report' ? 'JB-' : 'CS-') &&
    /^(CS|JB)-\d{8}-[A-F0-9]{32}\.[A-F0-9]{32}$/.test(value)
}

async function post(queue: ProtectedQueue, body: string, key?: string) {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 30000)
  try {
    const response = await fetch('/api/protected/' + queue, {
      method: 'POST', cache: 'no-store', redirect: 'error', signal: controller.signal,
      headers: { 'Content-Type':'application/json', ...(key && { 'Idempotency-Key':key }) },
      body,
    })
    return { status:response.status, data:response.ok ? await response.json() : null }
  } finally {
    window.clearTimeout(timeout)
  }
}

function pdf(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (!file.size || file.size > maxApplicationBytes) return reject()
    const reader = new FileReader()
    reader.onloadend = () => {
      const data = reader.result
      const encoded = typeof data === 'string' ? data.slice(data.lastIndexOf(',') + 1) : ''
      if (!encoded || !atob(encoded.slice(0,8)).startsWith('%PDF-') ||
          !atob(encoded.slice(-1368)).slice(-1024).includes('%%EOF')) reject()
      else resolve(encoded)
    }
    reader.readAsDataURL(file)
  })
}

export function ProtectedForm({ channel, siteId, siteSlug }: Props) {
  const { locale, queue, version, notice, noticeVersion, retentionDays, purpose } = channel
  const en = locale === 'en'
  const report = queue === 'report'
  const canAnonymise = channel.anonymous
  const visible = useSyncExternalStore(subscribe, () => window.location.hash === '#' + queue, () => false)
  const [anonymous, setAnonymous] = useState(false)
  const [phase, setPhase] = useState<Phase>('ready')
  const [receipt, setReceipt] = useState<{receiptNo:string; query:boolean} | null>(null)
  const original = useRef<Original | null>(null)
  const busy = useRef(false)
  const retry = phase === 'uncertain'
  const refresh = phase === 'closed' || phase === 'expired'
  const locked = phase === 'sending' || retry || refresh
  if (!visible || !channel.open) return null

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || receipt || refresh) return
    const form = event.currentTarget
    busy.current = true
    setPhase('sending')
    try {
      if (!retry) {
        const fields = new FormData(form)
        if (!fields.has('consent')) { setPhase('invalid'); return }
        const file = channel.attachment && fields.get('attachment')
        let attachment: string | undefined
        if (file instanceof File && file.name) {
          try { attachment = await pdf(file) }
          catch { setPhase('file'); return }
        }
        if (!form.isConnected || window.location.hash !== '#' + queue) { setPhase('ready'); return }
        const hideName = canAnonymise && anonymous
        const body = JSON.stringify({
          action:'submit', siteId, siteSlug, locale, version, consent:true, anonymous:hideName,
          ...(!hideName && {contactName:fields.get('contactName'), phone:fields.get('phone')}),
          message:fields.get('message'), attachment,
        })
        original.current = { body, key:crypto.randomUUID() }
      }
      // Keep the exact request in memory until the server confirms its fate.
      // A timeout must never create a second case or submit to another queue.
      const sent = original.current
      if (!sent) { setPhase('invalid'); return }
      const {status,data} = await post(queue,sent.body,sent.key)
      if (status === 403 || status === 404 || status === 409) {
        original.current = null
        setPhase(status === 409 ? 'expired' : 'closed')
        return
      }
      if (!retry && [400,413,422,429].includes(status)) {
        original.current = null
        setPhase(status === 429 ? 'limited' : 'invalid')
        return
      }
      if (data?.ok !== true || !receiptFor(queue,data.receiptNo)) { setPhase('uncertain'); return }
      original.current = null
      setReceipt({ receiptNo:data.receiptNo, query:channel.query && data.query === true })
      setPhase('ready')
    } catch {
      setPhase(original.current ? 'uncertain' : 'invalid')
    } finally {
      busy.current = false
    }
  }

  return <section className={s.split}>
    <h2>{report ? (en ? 'Report misconduct' : '提交违规举报') : (en ? 'Send feedback' : '提交投诉建议')}</h2>
    <div className={s.controls}>
      {receipt ? <div className={s.form} role="status">
        <h3>{en ? 'Submission received' : '已收到您的提交'}</h3>
        <p>{en ? 'Keep this full receipt private.' : '请妥善保管完整回执，勿转发他人。'}</p>
        <p className={s.receipt}>{receipt.receiptNo}</p>
        <p>{receipt.query ? (en ? 'Use the form below to check progress.' : '可在本页下方凭回执查询进度。')
          : (en ? 'Online tracking is unavailable for this receipt.' : '此回执不支持在线查询。')}</p>
        <button type="button" className={s.plain} onClick={() => { setAnonymous(false); setReceipt(null) }}>
          {en ? 'Clear receipt' : '清除本页回执'}
        </button>
      </div> : <form method="post" autoComplete="off" onSubmit={submit}>
        <fieldset className={s.form} disabled={locked}>
          {canAnonymise && <label className={s.check}>
            <input type="checkbox" checked={anonymous} onChange={event => setAnonymous(event.target.checked)} />
            {en ? 'Submit anonymously' : '匿名提交'}
          </label>}
          {canAnonymise && anonymous ? <p>{en
            ? 'Check that your description and any attachment do not identify you.'
            : '请检查说明和附件是否包含可识别您身份的信息。'}</p> : <div className={s.pair}>
            <label>{en ? 'Name *' : '姓名 *'}<input name="contactName" required maxLength={120} /></label>
            <label>{en ? 'Phone *' : '联系电话 *'}<input name="phone" required type="tel" maxLength={40} /></label>
          </div>}
          <label>{report ? (en ? 'Facts and circumstances *' : '事实经过 *') : (en ? 'Description *' : '问题或建议 *')}
            <textarea name="message" required rows={6} maxLength={8000} spellCheck={false} />
          </label>
          {channel.attachment && <label>{en ? 'Attachment (optional, one PDF up to 2 MiB)' : '附件（选填，限一份 PDF，不超过 2 MiB）'}
            <input type="file" name="attachment" accept=".pdf,application/pdf" />
          </label>}
          <div className={s.disclosure}>
            <p>{en ? 'Purpose' : '办理用途'} · {purpose}</p>
            <p className={s.prose}>{en ? 'Why we need these details' : '必填理由'} · {channel.reason}</p>
            <p className={s.prose}>{notice}</p>
            <p>{en ? 'Retention period' : '保留期限'} · {retentionDays}{en ? ' days' : ' 天'}</p>
            <p>{channel.query ? (en ? 'Check progress here with your full receipt. Named submissions also require the last four phone digits.'
              : '可在本页凭完整回执查询进度。实名提交还需核验联系电话后四位。')
              : (en ? 'Online tracking is unavailable for this receipt.' : '本次回执不支持在线查询。')}</p>
          </div>
          <label className={s.check}><input type="checkbox" name="consent" required />
            {en ? 'I have read and agree to the notice' : '我已阅读并同意以上告知'}（{noticeVersion}）
          </label>
        </fieldset>
        {phase !== 'ready' && phase !== 'sending' && <p role="alert">{messages[phase][en ? 1 : 0]}</p>}
        {refresh ? <button type="button" className={s.action} onClick={() => window.location.reload()}>
          {en ? 'Reload' : '刷新页面'}
        </button> : <button type="submit" className={s.action} disabled={phase === 'sending'}>
          {retry ? (en ? 'Check original request' : '核对原请求') : phase === 'sending' ? (en ? 'Submitting…' : '正在提交…') :
            report ? (en ? 'Submit report' : '提交举报') : (en ? 'Send feedback' : '提交投诉建议')}
        </button>}
      </form>}
      {channel.query && !refresh && <Tracking siteId={siteId} siteSlug={siteSlug} channel={channel} />}
    </div>
  </section>
}

function Tracking(props: Props) {
  const [expanded, setExpanded] = useState(false)
  return <details className={s.tracking} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>{props.channel.locale === 'en' ? 'Check receipt status' : '凭回执查询进度'}</summary>
    {expanded && <ReceiptQuery {...props} />}
  </details>
}

function ReceiptQuery({ channel, siteId, siteSlug }: Props) {
  const { queue, locale } = channel
  const en = locale === 'en'
  const allowAnonymous = channel.anonymous
  const [result, setResult] = useState<Progress | null>(null)
  const [phase, setPhase] = useState<'ready'|'sending'|'denied'|'limited'|'failed'>('ready')
  const busy = useRef(false)
  function clear() { setResult(null); setPhase('ready') }
  async function track(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || !channel.query) return
    clear()
    const fields = new FormData(event.currentTarget)
    const receiptNo = String(fields.get('receiptNo')).trim().toUpperCase()
    if (!receiptFor(queue,receiptNo)) { setPhase('denied'); return }
    const phoneLast4 = String(fields.get('phoneLast4') || '').trim()
    busy.current = true
    setPhase('sending')
    try {
      const { status,data } = await post(queue,JSON.stringify({
        action:'query', siteId, siteSlug, locale, receiptNo, ...(phoneLast4 && {phoneLast4}),
      }))
      if (status === 429) { setPhase('limited'); return }
      if (status >= 500) { setPhase('failed'); return }
      const state: unknown = data?.state
      if (data?.ok !== true || (state !== 'new' && state !== 'working' && state !== 'resolved')) {
        setPhase('denied')
        return
      }
      setResult({state, ...(queue === 'complaint' && state === 'resolved' &&
        typeof data.reply === 'string' && {reply:data.reply})})
      setPhase('ready')
    } catch { setPhase('failed') }
    finally { busy.current = false }
  }
  return <>
    <form method="post" onSubmit={track} onChange={clear} autoComplete="off">
      <fieldset className={s.form} disabled={phase === 'sending'}>
        <label>{en ? 'Full receipt *' : '完整回执编号 *'}
          <input name="receiptNo" required maxLength={100} spellCheck={false} />
        </label>
        <label>{en ? 'Last four phone digits' : '联系电话后四位'}
          {allowAnonymous ? (en ? ' (leave blank for anonymous submissions)' : '（匿名提交请留空）') : ' *'}
          <input name="phoneLast4" required={!allowAnonymous} pattern="[0-9]{4}" maxLength={4} inputMode="numeric" />
        </label>
        <button className={s.action} type="submit">{phase === 'sending' ? (en ? 'Checking…' : '正在查询…')
          : (en ? 'Check status' : '查询进度')}</button>
      </fieldset>
    </form>
    {phase === 'denied' && <p role="alert">{en ? 'Check the channel, receipt and phone digits.' : '未能核验，请检查渠道、回执和电话后四位。'}</p>}
    {(phase === 'limited' || phase === 'failed') && <p role="alert">{en ? 'Try again later.' : '暂时无法查询，请稍后再试。'}</p>}
    {result && <div role="status">
      <p>{progress[result.state][en ? 1 : 0]}</p>
      {result.reply && <p className={s.prose}>{result.reply}</p>}
    </div>}
  </>
}
