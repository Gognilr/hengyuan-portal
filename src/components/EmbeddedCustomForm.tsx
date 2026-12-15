'use client'
import {useIntakeFetch} from '@/lib/useIntakeFetch'

import React, { useState } from 'react'
import { CheckCircle2, Send, ShieldAlert } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import type { ModulePresentation } from '@/lib/design/module-presentation'
import type { LocaleCode } from '@/lib/format'

export function EmbeddedCustomForm({
  form,
  siteSlug,
  theme,
  lang,
  presentation,
  eyebrow,
  heading,
}: {
  form: any
  siteSlug: string
  theme: string
  lang: LocaleCode
  presentation?: ModulePresentation
  eyebrow?: string
  heading?: string
}) {
  const intakeFetch=useIntakeFetch()
  const tokens = presentation ?? getThemeTokens(theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  const fields: any[] = Array.isArray(form?.fields) ? form.fields : []
  const [values, setValues] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<{ receiptNo: string; message: string } | null>(null)

  if (!form || fields.length === 0) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await intakeFetch(`/api/custom-forms/${encodeURIComponent(form.slug)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteSlug, values }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(presentation && lang === 'en' ? 'The form could not be submitted. Review the details and try again.'
          : data?.error || '提交失败，请检查填写内容。')
        return
      }
      if (presentation && (typeof data?.receiptNo !== 'string' || !data.receiptNo.trim())) {
        setError(lang === 'en' ? 'No receipt was returned. Check the status before submitting again.'
          : '未收到回执。请核实办理状态后再提交。')
        return
      }
      setReceipt({ receiptNo: data.receiptNo, message: presentation
        ? form.successMessage || (lang === 'en' ? 'Form received.' : '表单已收到。') : data.message })
      setValues({})
    } catch {
      setError(presentation && lang === 'en' ? 'Network error. Try again later.' : '网络异常，请稍后重试。')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="border p-7 lg:p-10"
      style={{
        backgroundColor: isDark ? tokens.surfaceDarkAlt : '#FFFFFF',
        borderColor: borderCol,
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="mb-7">
        {eyebrow && (
          <div className="flex items-center gap-3 mb-3">
            <span className="h-[2px] w-7" style={{ backgroundColor: tokens.accent }} />
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style={{ color: mutedText }}
            >
              {eyebrow}
            </span>
          </div>
        )}
        <h3 className="text-[24px] lg:text-[28px] font-bold">{heading || form.title}</h3>
        {form.description && (
          <p className="mt-2 text-[14px] leading-relaxed" style={{ color: mutedText }}>
            {form.description}
          </p>
        )}
      </div>

      {receipt ? (
        <div className="py-6 space-y-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-7 w-7" style={{ color: tokens.primary }} />
            <h4 className="text-[18px] font-bold">{receipt.message}</h4>
          </div>
          <div
            className="border px-5 py-4"
            style={{
              borderColor: tokens.primary,
              backgroundColor: isDark ? 'rgba(0,82,217,0.12)' : 'rgba(11,45,91,0.04)',
            }}
          >
            <div className="text-[11px] uppercase tracking-widest" style={{ color: mutedText }}>
              {lang === 'en' ? 'TRACKING RECEIPT NO.' : '专项登记回执编号（可在自助中心查询进度）'}
            </div>
            <div className="mt-1 font-mono text-[20px] font-bold tabular-nums">
              {receipt.receiptNo}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReceipt(null)}
            className="text-[13px] font-semibold underline underline-offset-4 opacity-80 hover:opacity-100"
          >
            {lang === 'en' ? 'Submit another entry' : '继续填写新登记'}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {fields.map((f, idx) => {
              const isWide = f.fieldType === 'textarea'
              const opts = String(f.optionsText || '')
                .split(/[,，]/)
                .map((s) => s.trim())
                .filter(Boolean)

              return (
                <div key={f.id || idx} className={isWide ? 'md:col-span-2' : ''}>
                  <label
                    className="block text-[12px] font-semibold uppercase tracking-wider mb-2"
                    style={{ color: mutedText }}
                  >
                    {f.label} {f.required ? '*' : ''}
                  </label>

                  {f.fieldType === 'textarea' ? (
                    <textarea
                      rows={3}
                      required={Boolean(f.required)}
                      value={values[f.name] || ''}
                      onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                      placeholder={f.placeholder || ''}
                      className="w-full border bg-transparent px-4 py-3 text-[14px] outline-none focus:border-[#0052D9]"
                      style={{ borderColor: borderCol }}
                    />
                  ) : f.fieldType === 'select' ? (
                    <select
                      required={Boolean(f.required)}
                      value={values[f.name] || ''}
                      onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                      className="w-full border px-4 py-3 text-[14px] outline-none focus:border-[#0052D9]"
                      style={{
                        borderColor: borderCol,
                        backgroundColor: isDark ? '#080D17' : '#FFFFFF',
                        color: isDark ? '#F8FAFC' : '#0F172A',
                      }}
                    >
                      <option value="">{lang === 'en' ? 'Please select...' : '请选择...'}</option>
                      {opts.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={f.fieldType === 'email' ? 'email' : 'text'}
                      required={Boolean(f.required)}
                      value={values[f.name] || ''}
                      onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                      placeholder={f.placeholder || ''}
                      className="w-full border bg-transparent px-4 py-3 text-[14px] outline-none focus:border-[#0052D9]"
                      style={{ borderColor: borderCol }}
                    />
                  )}
                </div>
              )
            })}
          </div>

          {error && (
            <div className="flex items-center gap-2 border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-500">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-7 py-3.5 text-[14px] font-semibold text-white transition-all hover:brightness-110 disabled:opacity-50"
              style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
            >
              <Send className="h-4 w-4" />
              <span>
                {submitting
                  ? lang === 'en'
                    ? 'Submitting...'
                    : '提交中...'
                  : form.submitLabel || (lang === 'en' ? 'Submit Form' : '提交并获取回执号')}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
