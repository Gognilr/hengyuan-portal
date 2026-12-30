'use client'

import React, { useEffect, useState } from 'react'
import { Mail, MapPin, Phone } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import type { ModulePresentation } from '@/lib/design/module-presentation'
import type { LocaleCode } from '@/lib/format'
import type { inquirySite, VisitorIntake } from '@/lib/site/intake'
import type { MaterialSelection } from './pilot/materials'
import { IntakeClosed, IntakeConsent, IntakeReceipt, IntakeSubmit, usePublicSubmission } from './IntakeFeedback'
import intakeStyles from './InquirySection.module.css'

interface InquirySectionProps {
  site: ReturnType<typeof inquirySite>
  intake: VisitorIntake
  lang: LocaleCode
  presentation?: ModulePresentation
  messageMode?:boolean
  defaultProductInterest?: string
  selection?: MaterialSelection & { formKey?: string }
  sourcePage: string
}

const fields = [
  ['contactName', '联系人姓名', 'Contact name', 'text', 120, true],
  ['companyName', '所属企业 / 单位名称', 'Company / organization', 'text', 200, false],
  ['phone', '联系电话', 'Phone / mobile', 'tel', 40, true],
  ['email', '电子邮箱', 'Business email', 'email', 160, false],
  ['companyAddress', '公司地址', 'Company address', 'text', 240, false],
  ['productInterest', '意向产品与牌号', 'Product and grade of interest', 'text', 240, false],
  ['quantityOrBudget', '预计采购量 / 交付要求', 'Estimated volume / delivery', 'text', 160, false],
  ['message', '具体技术指标需求或询价说明', 'Technical requirements or inquiry details', 'textarea', 8000, true],
] as const

export function InquirySection(props: InquirySectionProps) {
  const { intake, lang, selection, site } = props
  if (intake?.kind !== 'inquiry' || intake.locale !== lang) return null
  return <BusinessInquiry key={JSON.stringify([site.id, intake.placement, lang, intake.version, selection, props.defaultProductInterest])}
    {...props} />
}

function BusinessInquiry({
  site, lang, intake, presentation, messageMode, defaultProductInterest = '', sourcePage, selection,
}: InquirySectionProps) {
  const en = lang === 'en'
  const tokens = presentation ?? getThemeTokens(site.theme)
  const borderColor = tokens.isDarkBase ? tokens.borderDark : tokens.borderLight
  const mutedText = tokens.isDarkBase ? tokens.mutedOnDark : tokens.mutedOnLight
  const eligible = fields.filter(([key, , , , , required]) =>
    required || (intake.optional.includes(key) && !(selection && key === 'productInterest')))
  const prefill = !selection && intake.optional.includes('productInterest')
  const initial = { productInterest: prefill ? defaultProductInterest : '' }
  const [values, setValues] = useState<Record<string, string>>(initial)
  const submission = usePublicSubmission(intake, '/api/inquiries', () => setValues(initial))

  useEffect(() => {
    if (!intake.open || !prefill || submission.locked || submission.receipt) return
    const handler = (event: Event) => {
      const interest = (event as CustomEvent).detail?.productInterest
      if (typeof interest === 'string' && interest.trim()) {
        setValues(current => ({ ...current, productInterest: interest }))
      }
    }
    window.addEventListener('hy-prefill-inquiry', handler)
    return () => window.removeEventListener('hy-prefill-inquiry', handler)
  }, [intake.open, prefill, submission.locked, submission.receipt])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const entries = eligible.map(([name]) => [name, values[name]?.trim()]).filter(([, value]) => value)
    void submission.send({
      siteSlug: site.slug, siteId: site.id, category: 'inquiry', sourcePage,
      ...(selection && { selection }), ...Object.fromEntries(entries),
    })
  }

  const contact = site.contact
  return <section id="inquiry" className="w-full scroll-mt-28 py-24 lg:py-28 border-t"
    style={{ backgroundColor: tokens.isDarkBase ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
      borderColor, color: tokens.pageText }}>
    <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
        <div className="lg:col-span-5 flex flex-col justify-between space-y-10">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
              <span className="text-[12px] font-semibold uppercase tracking-[0.2em]" style={{ color: mutedText }}>
                {en ? 'Business enquiries' : '商务咨询'}
              </span>
            </div>
            <h2 className="text-[32px] lg:text-[40px] font-bold leading-[1.2] tracking-tight">
              {en ? 'Contact ' + site.shortName : '联系' + site.shortName}
            </h2>
            {intake.purpose && <p className="mt-5 text-[15px] leading-[1.8]" style={{ color: mutedText }}>
              {intake.purpose}
            </p>}
          </div>
          {(contact.phone || contact.email || contact.address) && <div
            className="border-t pt-8 space-y-5 text-[14px] break-words" style={{ borderColor }}>
            {contact.phone && <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center"
                style={{ backgroundColor: tokens.primary, color: presentation?.onAction ?? '#fff' }}>
                <Phone className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <div className="text-[12px] uppercase tracking-wider" style={{ color: mutedText }}>{en ? 'Phone' : '联系电话'}</div>
                <div className="mt-1 text-[16px] font-semibold tabular-nums">{contact.phone}</div>
                {contact.workHours && <div className="text-[12px] mt-0.5">{contact.workHours}</div>}
              </div>
            </div>}
            {contact.email && <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center border" style={{ borderColor }}>
                <Mail className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-[12px] uppercase tracking-wider" style={{ color: mutedText }}>{en ? 'Email' : '电子邮箱'}</div>
                <div className="mt-1 text-[15px] font-semibold break-all">{contact.email}</div>
              </div>
            </div>}
            {contact.address && <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center border" style={{ borderColor }}>
                <MapPin className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <div className="text-[12px] uppercase tracking-wider" style={{ color: mutedText }}>{en ? 'Address' : '联系地址'}</div>
                <div className="mt-1 text-[14px] leading-relaxed">{contact.address}</div>
              </div>
            </div>}
          </div>}
        </div>

        <div className="lg:col-span-7 min-w-0">
          <div className="border p-7 sm:p-10" style={{ backgroundColor: tokens.pageBg, borderColor }}>
            {!intake.open ? <IntakeClosed intake={intake} /> : submission.receipt
              ? <IntakeReceipt intake={intake} submission={submission} siteSlug={site.slug} />
              : <form onSubmit={submit} className="space-y-5">
                <fieldset className="min-w-0 space-y-5" disabled={submission.locked}>
                  <legend className={intakeStyles.category + ' border-b mb-6 font-semibold'} style={{ borderColor }}>
                    {messageMode?(en?'Leave a message':'合作留言'):en ? 'Commercial inquiry' : '商务询价 / 申样'}
                  </legend>
                  {selection && <p>{en ? 'Current selection' : '当前选材'} · {defaultProductInterest}</p>}
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    {eligible.map(([name, zh, english, type, maxLength, required]) => {
                      const id = 'hy-intake-' + name
                      const common = { id, maxLength, required, value: values[name] || '',
                        className: 'w-full border bg-transparent px-4 py-3 text-[14px] focus-visible:outline-offset-2',
                        style: { borderColor },
                        onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                          setValues({ ...values, [name]: event.target.value }),
                      }
                      return <div key={name} className={type === 'textarea' ? 'sm:col-span-2' : ''}>
                        <label htmlFor={id} className="block text-[12px] font-semibold uppercase tracking-wider mb-2"
                          style={{ color: mutedText }}>{messageMode&&name==='message'?(en?'Message':'留言'):en ? english : zh}{required && ' *'}</label>
                        {type === 'textarea' ? <textarea {...common} rows={4} /> : <input {...common} type={type} />}
                      </div>
                    })}
                  </div>
                  <IntakeConsent intake={intake} submission={submission} />
                </fieldset>
                <IntakeSubmit intake={intake} submission={submission} primary={tokens.primary}
                  foreground={presentation?.onAction} />
              </form>}
          </div>
        </div>
      </div>
    </div>
  </section>
}
