'use client'

import React, { useState } from 'react'
import { getThemeTokens } from '@/lib/themes'
import type { ModulePresentation } from '@/lib/design/module-presentation'
import type { LocaleCode } from '@/lib/format'
import type { VisitorIntake } from '@/lib/site/intake'
import { IntakeClosed, IntakeConsent, IntakeReceipt, IntakeSubmit, usePublicSubmission } from './IntakeFeedback'

type Props = {
  intake: VisitorIntake
  siteSlug: string
  theme?: string | null
  lang: LocaleCode
  presentation?: ModulePresentation
  eyebrow?: string
  heading?: string
}

export function EmbeddedCustomForm(props: Props) {
  const { intake, siteSlug, lang } = props
  if (intake?.kind !== 'form' || intake.locale !== lang) return null
  if (!intake.open) return <div className="space-y-4">
    <h3 className="text-[24px] lg:text-[28px] font-bold">{props.heading || intake.form?.title}</h3>
    <IntakeClosed intake={intake} />
  </div>
  if (!intake.form?.fields.length) return null
  return <CustomEntry key={JSON.stringify([siteSlug, intake.placement, intake.form.id, lang, intake.version])}
    {...props} form={intake.form} />
}

function CustomEntry({ intake, form, siteSlug, theme, lang, presentation, eyebrow, heading }:
  Props & { form: NonNullable<VisitorIntake['form']> }) {
  const tokens = presentation ?? getThemeTokens(theme)
  const isDark = tokens.isDarkBase
  const borderColor = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const [values, setValues] = useState<Record<string, string>>({})
  const submission = usePublicSubmission(intake, '/api/custom-forms/' + encodeURIComponent(form.slug) + '/submit',
    () => setValues({}))

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const entries = form.fields.map(({ name }) => [name, values[name]?.trim()]).filter(([, value]) => value)
    void submission.send({ siteSlug, values: Object.fromEntries(entries) })
  }

  return <div className="border p-7 lg:p-10"
    style={{ backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLight, borderColor, color: tokens.pageText }}>
    <div className="mb-7">
      {eyebrow && <div className="flex items-center gap-3 mb-3">
        <span className="h-[2px] w-7" style={{ backgroundColor: tokens.accent }} />
        <span className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: mutedText }}>{eyebrow}</span>
      </div>}
      <h3 className="text-[24px] lg:text-[28px] font-bold">{heading || form.title}</h3>
      {form.description && <p className="mt-2 text-[14px] leading-relaxed" style={{ color: mutedText }}>
        {form.description}
      </p>}
    </div>
    {submission.receipt
      ? <IntakeReceipt intake={intake} submission={submission} siteSlug={siteSlug} message={form.successMessage} />
      : <form onSubmit={submit} className="space-y-5">
        <fieldset disabled={submission.locked} className="min-w-0 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {form.fields.map((field, index) => {
              const { name, fieldType, placeholder } = field
              const id = 'hy-custom-' + form.id + '-' + index
              const common = {
                id, required: Boolean(field.required), value: values[name] || '',
                onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
                  setValues({ ...values, [name]: event.target.value }),
                className: 'w-full border bg-transparent px-4 py-3 text-[14px] focus-visible:outline-offset-2',
                style: { borderColor },
              }
              return <div key={name} className={fieldType === 'textarea' ? 'md:col-span-2' : ''}>
                <label htmlFor={id} className="block text-[12px] font-semibold uppercase tracking-wider mb-2"
                  style={{ color: mutedText }}>{field.label}{field.required && ' *'}</label>
                {fieldType === 'textarea'
                  ? <textarea {...common} rows={3} maxLength={4000} placeholder={placeholder || ''} />
                  : fieldType === 'select'
                    ? <select {...common} style={{ backgroundColor: tokens.pageBg, color: tokens.pageText, borderColor }}>
                      <option value="">{lang === 'en' ? 'Please select…' : '请选择…'}</option>
                      {Array.from(new Set((field.optionsText || '').split(/[,，]/).map(s => s.trim()).filter(Boolean)))
                        .map(option => <option key={option} value={option}>{option}</option>)}
                    </select>
                    : <input {...common} type={fieldType} maxLength={4000} placeholder={placeholder || ''} />}
              </div>
            })}
          </div>
          <IntakeConsent intake={intake} submission={submission} />
        </fieldset>
        <IntakeSubmit intake={intake} submission={submission} primary={tokens.primary}
          foreground={presentation?.onAction} label={form.submitLabel} />
      </form>}
  </div>
}
