'use client'

import React, { useMemo, useState } from 'react'
import { ChevronDown, HelpCircle, Search, ShieldAlert, CheckCircle2 } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import type { ModulePresentation } from '@/lib/design/module-presentation'
import { formatDateStr, type LocaleCode } from '@/lib/format'
import { EmbeddedCustomForm } from './EmbeddedCustomForm'
import type { VisitorIntake } from '@/lib/site/intake'

const FAQ_CATS: Record<string, { zh: string; en: string }> = {
  product: { zh: '产品指标与选型', en: 'Products & Specs' },
  logistics: { zh: '包装、槽车与出口物流', en: 'Packaging & Logistics' },
  commercial: { zh: '报价、送样与 COA', en: 'Pricing, Samples & COA' },
  procurement: { zh: '招采准入与合规', en: 'Procurement & Compliance' },
}

export function SupportCenterClient({
  site,
  faqs,
  customForms,
  intake,
  lang,
  presentation,
}: {
  site: any
  faqs: any[]
  customForms: { id: number; title: string }[]
  intake?: VisitorIntake
  lang: LocaleCode
  presentation?: ModulePresentation
}) {
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  // 回执进度查询
  const [receiptNo, setReceiptNo] = useState('')
  const [phoneLast4, setPhoneLast4] = useState('')
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [record, setRecord] = useState<any | null>(null)

  // FAQ 筛选与展开
  const [faqCat, setFaqCat] = useState('all')
  const [openFaq, setOpenFaq] = useState<string | null>(faqs[0]?.id ? String(faqs[0].id) : null)

  const filteredFaqs = useMemo(() => {
    if (faqCat === 'all') return faqs
    return faqs.filter((f) => f.category === faqCat)
  }, [faqs, faqCat])

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    setRecord(null)
    if (/^(?:CS|JB|TS)-/i.test(receiptNo.trim())) {
      setErr(lang === 'en' ? 'Use the original submission channel to check this receipt.'
        : '请回到提交时使用的专门渠道查看该回执的查询方式。')
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/receipt-status', {
        method: 'POST',
        cache: 'no-store', redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteSlug:site.slug,receiptNo, phoneLast4 }),
      })
      const data = await res.json()
      if (!res.ok || !data?.ok || !data.record) {
        setErr(lang === 'en' ? 'Unable to verify this receipt. Check the site and your credentials.'
          : data?.error || '无法核验该回执，请检查站点和凭据。')
        return
      }
      setRecord(data.record)
    } catch {
      setErr(lang === 'en' ? 'Network error. Please try again later.' : '网络异常，请稍后重试。')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      style={{
        backgroundColor: isDark ? tokens.surfaceDark : '#FFFFFF',
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      {/* 普通业务回执查询 */}
      <section
        id="track"
        className="py-16 lg:py-20 border-b"
        style={{
          backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
          borderColor: borderCol,
        }}
      >
        <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <div className="flex items-center gap-3 mb-3">
                <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
                <span
                  className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                  style={{ color: mutedText }}
                >
                  {lang === 'en' ? 'SELF-SERVICE TRACKING' : '回执编号实时进度查询'}
                </span>
              </div>
              <h2 className="text-[28px] lg:text-[34px] font-bold leading-tight">
                {lang === 'en' ? 'Track a business receipt' : '查询业务办理进度'}
              </h2>
              <p className="mt-3 text-[14px] leading-[1.8]" style={{ color: mutedText }}>
                {lang === 'en'
                  ? 'Use a receipt that supports tracking. If you provided a phone number, enter its last four digits.'
                  : '请使用支持查询的完整回执。留有联系电话的记录还需核验号码后四位。'}
              </p>
              <div className="mt-4 font-mono text-[12px]" style={{ color: mutedText }}>
                {lang === 'en'
                  ? 'Paste the complete receipt from your confirmation. Do not share it.'
                  : '请粘贴提交成功时的完整回执凭据，勿转发给他人。'}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div
                className="border p-7"
                style={{
                  backgroundColor: isDark ? '#080D17' : '#FFFFFF',
                  borderColor: borderCol,
                }}
              >
                <form onSubmit={handleTrack} className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                  <div className="sm:col-span-6">
                    <label htmlFor="support-receipt" className="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: mutedText }}>
                      {lang === 'en' ? 'Receipt Number *' : '官方回执编号 *'}
                    </label>
                    <input
                      id="support-receipt"
                      autoComplete="off"
                      maxLength={100}
                      type="text"
                      required
                      value={receiptNo}
                      onChange={(e) => setReceiptNo(e.target.value)}
                      placeholder={lang === 'en' ? 'Paste receipt' : '粘贴完整回执'}
                      className="w-full border bg-transparent px-4 py-2.5 font-mono text-[14px] outline-none focus:border-[#0052D9]"
                      style={{ borderColor: borderCol }}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label htmlFor="support-phone-digits" className="block text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: mutedText }}>
                      {lang === 'en' ? 'Phone Last 4' : '手机号后 4 位'}
                    </label>
                    <input
                      id="support-phone-digits"
                      inputMode="numeric"
                      autoComplete="off"
                      type="text"
                      maxLength={4}
                      value={phoneLast4}
                      onChange={(e) => setPhoneLast4(e.target.value)}
                      placeholder="8890"
                      className="w-full border bg-transparent px-4 py-2.5 font-mono text-[14px] outline-none focus:border-[#0052D9]"
                      style={{ borderColor: borderCol }}
                    />
                  </div>
                  <div className="sm:col-span-3 flex items-end">
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-[13px] font-semibold text-white hover:brightness-110 disabled:opacity-50"
                      style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
                    >
                      <Search className="h-4 w-4" />
                      <span>{loading ? '...' : lang === 'en' ? 'Track' : '立即查询'}</span>
                    </button>
                  </div>
                </form>

                {err && (
                  <div role="alert" className="mt-4 flex items-center gap-2 border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-500">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>{err}</span>
                  </div>
                )}

                {record && (
                  <div
                    className="mt-6 border-t pt-6 space-y-5"
                    style={{ borderColor: borderCol }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-mono" style={{ color: tokens.accent }}>
                          {record.receiptNo} · {lang === 'en' ? record.typeLabelEn : record.typeLabelZh}
                        </div>
                        <div className="mt-1 text-[17px] font-bold">{record.subject}</div>
                      </div>
                      <span
                        className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-semibold text-white"
                        style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{lang === 'en' ? record.statusEn : record.statusZh}</span>
                      </span>
                    </div>

                    {/* 三阶段进度条 */}
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { step: 1, zh: '01 已受理分派', en: '01 Received' },
                        { step: 2, zh: '02 专员核验跟进', en: '02 In Review' },
                        { step: 3, zh: '03 办结闭环', en: '03 Completed' },
                      ].map((s) => {
                        const done = record.step >= s.step
                        return (
                          <div key={s.step}>
                            <div
                              className="h-1.5 w-full mb-2"
                              style={{
                                backgroundColor: done
                                  ? tokens.primary
                                  : isDark
                                    ? 'rgba(148,163,184,0.18)'
                                    : '#E2E8F0',
                              }}
                            />
                            <div
                              className="text-[11px] font-semibold"
                              style={{ color: done ? (isDark ? '#FFFFFF' : '#0F172A') : mutedText }}
                            >
                              {lang === 'en' ? s.en : s.zh}
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    <div
                      className="border-l-2 pl-4 py-1 text-[13px] leading-relaxed"
                      style={{ borderColor: tokens.accent, color: isDark ? '#CBD5E1' : '#334155' }}
                    >
                      <strong>{lang === 'en' ? 'Official Update: ' : '最新办理反馈：'}</strong>
                      {record.reply}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums" style={{ color: mutedText }}>
                      {record.companySite} · {lang === 'en' ? 'Updated: ' : '更新时间：'}
                      {formatDateStr(record.updatedAt, lang)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 板块二：分类技术与商务 FAQ 知识库 */}
      <section id="faq" className="py-16 lg:py-24 border-b scroll-mt-28" style={{ borderColor: borderCol }}>
        <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <HelpCircle className="h-4 w-4" style={{ color: tokens.accent }} />
                <span
                  className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                  style={{ color: mutedText }}
                >
                  {lang === 'en' ? 'TECHNICAL & COMMERCIAL FAQ' : '高频技术与商务知识库'}
                </span>
              </div>
              <h2 className="text-[28px] lg:text-[36px] font-bold">
                {lang === 'en' ? 'Frequently Asked Questions' : '常见技术、物流与商务解答'}
              </h2>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFaqCat('all')}
                className="px-4 py-2 text-[12px] font-semibold border transition-colors"
                style={{
                  backgroundColor: faqCat === 'all' ? tokens.primary : 'transparent',
                  borderColor: faqCat === 'all' ? tokens.primary : borderCol,
                  color: faqCat === 'all' ? presentation?.onAction ?? '#FFFFFF' : mutedText,
                }}
              >
                {lang === 'en' ? 'All' : '全部问题'}
              </button>
              {Object.entries(FAQ_CATS).map(([k, v]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFaqCat(k)}
                  className="px-4 py-2 text-[12px] font-semibold border transition-colors"
                  style={{
                    backgroundColor: faqCat === k ? tokens.primary : 'transparent',
                    borderColor: faqCat === k ? tokens.primary : borderCol,
                    color: faqCat === k ? presentation?.onAction ?? '#FFFFFF' : mutedText,
                  }}
                >
                  {lang === 'en' ? v.en : v.zh}
                </button>
              ))}
            </div>
          </div>

          {presentation && !filteredFaqs.length && <p role="status">
            {faqs.length
              ? (lang === 'en' ? 'No answers match your filters.' : '暂无符合筛选条件的问答。')
              : (lang === 'en' ? 'No FAQs are available in this language.' : '当前语言暂无已发布问答。')}
          </p>}
          <div className="divide-y border-t border-b" style={{ borderColor: borderCol }}>
            {filteredFaqs.map((faq, idx) => {
              const idStr = String(faq.id)
              const isOpen = openFaq === idStr
              const meta = FAQ_CATS[faq.category] || FAQ_CATS.product
              return (
                <div key={idStr} style={{ borderColor: borderCol }}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idStr)}
                    className="w-full flex items-center justify-between gap-4 py-6 text-left"
                  >
                    <div className="flex items-center gap-4">
                      <span
                        className="font-mono text-[12px] font-bold"
                        style={{ color: tokens.accent }}
                      >
                        Q{String(idx + 1).padStart(2, '0')}
                      </span>
                      <div>
                        <span
                          className="inline-block text-[11px] font-semibold mb-1"
                          style={{ color: mutedText }}
                        >
                          {lang === 'en' ? meta.en : meta.zh}
                        </span>
                        <div className="text-[17px] font-bold">{faq.question}</div>
                      </div>
                    </div>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                      style={{ color: mutedText }}
                    />
                  </button>
                  {isOpen && (
                    <div
                      className="pb-6 pl-10 pr-4 text-[14px] leading-[1.9]"
                      style={{ color: isDark ? '#CBD5E1' : '#334155' }}
                    >
                      {faq.answer}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* 板块三：零代码自定义专项表单展示区（若当前站点启用了自定义表单引擎） */}
      {presentation && site.enabledModules?.customForms === true && !customForms.length && (
        <p className="mx-auto max-w-[1440px] px-6 py-8 lg:px-10" role="status">
          {lang === 'en' ? 'No forms are available in this language.' : '当前语言暂无可提交表单。'}
        </p>
      )}
      {site.enabledModules?.customForms !== false && customForms.length > 0 && (
        <section id="forms" className="py-16 lg:py-24 scroll-mt-28">
          <div className="mx-auto max-w-[1440px] px-6 lg:px-10 space-y-10">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
                <span
                  className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                  style={{ color: mutedText }}
                >
                  {lang === 'en' ? 'Service forms' : '服务表单'}
                </span>
              </div>
              <h2 className="text-[28px] lg:text-[34px] font-bold">
                {lang === 'en' ? 'Specialized Service Registration' : '专项业务在线登记'}
              </h2>
            </div>

            {(customForms.length > 1 || !intake) && <nav className="flex flex-wrap gap-5"
              aria-label={lang === 'en' ? 'Choose a form' : '选择表单'}>
              {customForms.map(form => <a key={form.id}
                aria-current={intake?.form?.id === form.id ? 'page' : undefined}
                className="inline-flex items-center min-h-11 underline underline-offset-4 aria-[current=page]:font-bold"
                href={'/sites/' + site.slug + '/support?' + (lang === 'en' ? 'lang=en&' : '') + 'form=' + form.id + '#forms'}>
                {form.title}
              </a>)}
            </nav>}
            {intake ? <EmbeddedCustomForm intake={intake} siteSlug={site.slug} theme={site.theme}
              presentation={presentation} lang={lang} /> : <p role="status">
              {lang === 'en' ? 'The requested form is unavailable. Choose another form.' : '原表单已不可用，请重新选择。'}
            </p>}
          </div>
        </section>
      )}
    </div>
  )
}
