'use client'

import React, { useEffect, useRef, useState } from 'react'
import type { VisitorIntake } from '@/lib/site/intake'
import { maxApplicationBytes } from '@/lib/intake/contract'
import { IntakeConsent, IntakeSubmit, type usePublicSubmission } from './IntakeFeedback'

type Submission = ReturnType<typeof usePublicSubmission>
export type ApplicationSite = { id: number | string; slug: string; theme?: string | null }

type Props = {
  site: ApplicationSite
  intake: VisitorIntake
  submission: Submission
  job?: { id: number; updatedAt: string; deadline: string }
  closed?: boolean
  close?: () => void
  primary: string
  foreground?: string
  border: string
  children: React.ReactNode
}

// The owning application keeps the original request and receipt. Closing a
// dialog leaves that instance mounted, including its local file selection.
export function IntakeApplication({
  site, intake, submission, job, closed, close, primary, foreground, border, children,
}: Props) {
  const en = intake.locale === 'en'
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState(false)
  const reader = useRef<FileReader | null>(null)
  const [expired, setExpired] = useState(false)
  const stopped = closed || expired
  const original = submission.phase === 'uncertain' || submission.phase === 'sending'
  const allowFile = intake.optional.includes('attachment')

  useEffect(() => () => {
    const pending = reader.current
    reader.current = null
    pending?.abort()
  }, [])

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (reader.current || stopped || submission.locked || !submission.consent) return
    const fields = new FormData(event.currentTarget)
    const body = {
      siteId: site.id, siteSlug: site.slug,
      contactName: fields.get('contactName'), phone: fields.get('phone'),
      ...(intake.optional.includes('email') && { email: fields.get('email') }),
      ...(job ? {
        category: 'career', jobId: job.id, jobVersion: job.updatedAt, message: fields.get('message'),
        ...(intake.optional.includes('companyName') && { companyName: fields.get('companyName') }),
        ...(intake.optional.includes('attachmentNote') && { attachmentNote: fields.get('attachmentNote') }),
      } : {
        companyName: fields.get('companyName'), creditCode: fields.get('creditCode'),
        supplyCategory: fields.get('supplyCategory'), qualifications: fields.get('qualifications'),
      }),
    }
    function send(attachment?: string) {
      if (job && !(Date.parse(job.deadline) > Date.now())) {
        setExpired(true)
        return
      }
      void submission.send(attachment ? { ...body, attachment } : body)
    }
    setFileError(false)
    const file = allowFile && fields.get('attachment')
    if (!file || !(file instanceof File) || !file.name) return send()
    if (!file.size || file.size > maxApplicationBytes) return setFileError(true)

    const pending = new FileReader()
    reader.current = pending
    setReading(true)
    pending.onloadend = () => {
      if (reader.current !== pending) return
      reader.current = null
      setReading(false)
      const data = pending.result
      const encoded = typeof data === 'string' ? data.slice(data.lastIndexOf(',') + 1) : ''
      if (!encoded || !atob(encoded.slice(0, 8)).startsWith('%PDF-') ||
          !atob(encoded.slice(-1368)).slice(-1024).includes('%%EOF')) return setFileError(true)
      send(encoded)
    }
    pending.readAsDataURL(file)
  }

  return <form method="post" autoComplete="off" onSubmit={submit} className="space-y-4">
    <fieldset disabled={stopped || reading || submission.locked} className="min-w-0 space-y-4">
      {children}
      {allowFile && <label className="block text-[12px] font-semibold">
        {job ? (en ? 'Résumé' : '简历附件') : (en ? 'Qualification document' : '资质附件')}
        {en ? ' (optional, one PDF, up to 2 MiB)' : '（选填，限一份 PDF，不超过 2 MiB）'}
        <input type="file" name="attachment" accept=".pdf,application/pdf" onChange={() => setFileError(false)}
          className="mt-1.5 block w-full border bg-transparent px-3.5 py-2.5 text-[14px]"
          style={{ borderColor: border }} />
      </label>}
      {fileError && <p role="alert" className="text-sm">
        {en ? 'Select a readable PDF of up to 2 MiB.' : '请选择一份可读取且不超过 2 MiB 的 PDF 文件。'}
      </p>}
      <IntakeConsent intake={intake} submission={submission} />
    </fieldset>
    {stopped && !original && <p role="status">{en ? 'Applications have closed.' : '该岗位已停止接收新投递。'}</p>}
    <div className="flex flex-wrap items-end justify-end gap-3">
      {close && <button type="button" onClick={close} className="border px-5 py-2.5 text-[13px] font-semibold"
        style={{ borderColor: border }}>{en ? 'Cancel' : '取消'}</button>}
      {(!stopped || original) && <IntakeSubmit intake={intake} primary={primary} foreground={foreground}
        submission={reading ? { ...submission, phase: 'sending' } : submission}
        label={job ? (en ? 'Submit Application' : '确认投递')
          : (en ? 'Submit Supplier Registration' : '提交供方入库申请')} />}
    </div>
  </form>
}

export function ApplicationStatus({ receipt, site, intake }: {
  receipt: NonNullable<Submission['receipt']>; site: ApplicationSite; intake: VisitorIntake
}) {
  const en = intake.locale === 'en'
  return <div className="space-y-2 text-sm">
    {receipt.notification !== 'sent' && <p>{receipt.notification === 'failed'
      ? (en ? 'The notification failed. Your application was received. Do not submit again.' : '申请已接收，通知发送失败，无需重复提交。')
      : (en ? 'Notification is pending. Do not submit again.' : '通知待发送，无需重复提交。')}</p>}
    {receipt.query ? <p>
      <a className="underline" href={'/sites/' + site.slug + '/support' + (en ? '?lang=en' : '') + '#track'}>
        {en ? 'Check progress' : '查询进度'}
      </a>
      {en ? ' with the receipt and the last four digits of your phone number.' : '时请使用完整回执和电话后四位。'}
    </p> : <p>{en ? 'Online tracking is unavailable for this receipt.' : '此回执不支持在线查询。'}</p>}
  </div>
}
