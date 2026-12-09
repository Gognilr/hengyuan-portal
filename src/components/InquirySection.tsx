'use client'
import {useIntakeFetch} from '@/lib/useIntakeFetch'

import React, { useEffect, useState } from 'react'
import { CheckCircle2, Copy, Mail, MapPin, Phone, Send, ShieldAlert } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import type { LocaleCode } from '@/lib/format'

import intakeStyles from './InquirySection.module.css'
import type { MaterialSelection } from './pilot/materials'

interface InquirySectionProps {
  site: any
  lang: LocaleCode
  defaultProductInterest?: string
  defaultCategory?: 'inquiry' | 'complaint' | 'career'
  selection?: MaterialSelection
  sourcePage?: string
}

export function InquirySection({
  site,
  lang,
  defaultProductInterest = '',
  defaultCategory = 'inquiry',
  sourcePage = '',
  selection,
}: InquirySectionProps) {
  const intakeFetch=useIntakeFetch()
  const tokens = getThemeTokens(site.theme)
  const [category, setCategory] = useState<'inquiry' | 'complaint' | 'career'>(defaultCategory)
  const [contactName, setContactName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [productInterest, setProductInterest] = useState(defaultProductInterest)
  const [quantityOrBudget, setQuantityOrBudget] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<{ receiptNo: string; category: string } | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (defaultProductInterest) {
      setProductInterest(defaultProductInterest)
    }
  }, [defaultProductInterest])

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent)?.detail
      if (detail?.productInterest) {
        setProductInterest(detail.productInterest)
        setCategory('inquiry')
        setReceipt(null)
      }
    }
    window.addEventListener('hy-prefill-inquiry', handler)
    return () => window.removeEventListener('hy-prefill-inquiry', handler)
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const res = await intakeFetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteSlug: site.slug,
          siteId: site.id,
          category,
          contactName,
          companyName,
          phone,
          email,
          productInterest,
          quantityOrBudget,
          ...(category === 'inquiry' && selection ? {selection} : {}),
          sourcePage:
            sourcePage || (typeof window !== 'undefined' ? window.location.pathname : ''),
          message,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        setError(data?.error || (lang === 'en' ? 'Submission failed' : '提交失败，请检查填写内容'))
        return
      }

      setReceipt({ receiptNo: data.receiptNo, category: data.category })
      setContactName('')
      setCompanyName('')
      setPhone('')
      setEmail('')
      setQuantityOrBudget('')
      setMessage('')
    } catch {
      setError(lang === 'en' ? 'Network error, please try again.' : '网络异常，请稍后重试。')
    } finally {
      setSubmitting(false)
    }
  }

  const copyReceipt = async () => {
    if (!receipt) return
    if (!navigator.clipboard) return
    try { await navigator.clipboard.writeText(receipt.receiptNo) } catch { return }
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const tabs = [
    {
      key: 'inquiry' as const,
      zh: '商务询价 / 申样',
      en: 'Commercial Inquiry',
    },
    {
      key: 'complaint' as const,
      zh: '质量与合规投诉',
      en: 'Quality & Compliance',
    },
  ]

  return (
    <section
      id="inquiry"
      className="w-full py-24 lg:py-28 border-t"
      style={{
        backgroundColor: tokens.isDarkBase ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
        borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
        color: tokens.isDarkBase ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* 左栏：权威商务通道说明 */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-10">
            <div>
              <div className="flex items-center gap-3 mb-4">
                <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
                <span
                  className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                  style={{ color: tokens.isDarkBase ? tokens.mutedOnDark : tokens.mutedOnLight }}
                >
                  {lang === 'en' ? 'DIRECT B2B & COMPLIANCE CHANNEL' : '官方直连商务与合规受理'}
                </span>
              </div>
              <h2 className="text-[32px] lg:text-[40px] font-bold leading-[1.2] tracking-tight">
                {lang === 'en'
                  ? `Connect with ${site.shortName}`
                  : `在线询价与${site.shortName}专员对接`}
              </h2>
              <p
                className="mt-5 text-[15px] leading-[1.8]"
                style={{ color: tokens.isDarkBase ? tokens.mutedOnDark : tokens.mutedOnLight }}
              >
                {lang === 'en'
                  ? 'Submit grade specifications, annual volume requirements, or compliance feedback. Keep your receipt to check progress.'
                  : '无论是牌号选型、小试送样、年度长协报价还是质量与合规监督反馈，请保留提交后的回执，以便查询进度。'}
              </p>
            </div>

            <div
              className="border-t pt-8 space-y-5 text-[14px]"
              style={{
                borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
              }}
            >
              {site.contact?.phone && (
                <div className="flex items-start gap-4">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center text-white"
                    style={{ backgroundColor: tokens.primary }}
                  >
                    <Phone className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-[12px] uppercase tracking-wider opacity-60">
                      {lang === 'en' ? 'Commercial Hotline' : '商务与技术专线'}
                    </div>
                    <div className="mt-1 text-[16px] font-semibold tabular-nums">
                      {site.contact.phone}
                    </div>
                    {site.contact.workHours && (
                      <div className="text-[12px] opacity-60 mt-0.5">{site.contact.workHours}</div>
                    )}
                  </div>
                </div>
              )}

              {site.contact?.email && (
                <div className="flex items-start gap-4">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center border"
                    style={{
                      borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
                    }}
                  >
                    <Mail className="h-4 w-4" style={{ color: tokens.accent }} />
                  </div>
                  <div>
                    <div className="text-[12px] uppercase tracking-wider opacity-60">
                      {lang === 'en' ? 'Official Email' : '商务与标书邮箱'}
                    </div>
                    <div className="mt-1 text-[15px] font-semibold">{site.contact.email}</div>
                  </div>
                </div>
              )}

              {site.contact?.address && (
                <div className="flex items-start gap-4">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center border"
                    style={{
                      borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
                    }}
                  >
                    <MapPin className="h-4 w-4" style={{ color: tokens.accent }} />
                  </div>
                  <div>
                    <div className="text-[12px] uppercase tracking-wider opacity-60">
                      {lang === 'en' ? 'Headquarters & Base' : '总部与制造基地'}
                    </div>
                    <div className="mt-1 text-[14px] leading-relaxed opacity-85">
                      {site.contact.address}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 右栏：大厂双栏严谨表单 */}
          <div className="lg:col-span-7">
            <div
              className="border p-7 sm:p-10"
              style={{
                backgroundColor: tokens.isDarkBase ? '#080D17' : '#FFFFFF',
                borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
              }}
            >
              {/* 类别切换 */}
              <div
                className={intakeStyles.categories+' border-b mb-8'}
                style={{
                  borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
                }}
              >
                {tabs.map((tab) => {
                  const active = category === tab.key
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setCategory(tab.key)
                        setReceipt(null)
                      }}
                      className={intakeStyles.category+' relative pb-3.5 pr-7 text-[14px] font-semibold tracking-wide transition-colors'}
                      style={{
                        color: active
                          ? tokens.isDarkBase
                            ? '#FFFFFF'
                            : tokens.primary
                          : tokens.isDarkBase
                            ? '#94A3B8'
                            : '#64748B',
                      }}
                    >
                      {lang === 'en' ? tab.en : tab.zh}
                      {active && (
                        <span
                          className="absolute inset-x-0 bottom-0 right-7 h-[2px]"
                          style={{ backgroundColor: tokens.primary }}
                        />
                      )}
                    </button>
                  )
                })}
              </div>

              {receipt ? (
                <div role="status" className="py-8 space-y-6">
                  <div className="flex items-start gap-4">
                    <CheckCircle2
                      className="h-8 w-8 shrink-0"
                      style={{ color: tokens.primary }}
                    />
                    <div>
                      <h3 className="text-[22px] font-bold">
                        {lang === 'en'
                          ? 'Submission Recorded Successfully'
                          : '已收到您的提交'}
                      </h3>
                      <p className="mt-2 text-[14px] opacity-75 leading-relaxed">
                        {lang === 'en'
                          ? 'Keep the receipt private. It lets you check the progress of this request.'
                          : '请妥善保管回执，凭此查询本次提交的进度。'}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-between gap-4 border px-5 py-4"
                    style={{
                      borderColor: tokens.primary,
                      backgroundColor: tokens.isDarkBase
                        ? 'rgba(0, 82, 217, 0.12)'
                        : 'rgba(11, 45, 91, 0.04)',
                    }}
                  >
                    <div>
                      <div className="text-[11px] uppercase tracking-[0.18em] opacity-65">
                        {lang === 'en' ? 'OFFICIAL RECEIPT NO.' : '官方受理回执编号'}
                      </div>
                      <div className="mt-1 font-mono text-[22px] font-bold tracking-wider tabular-nums">
                        {receipt.receiptNo}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={copyReceipt}
                      className="inline-flex items-center gap-2 border px-4 py-2 text-[13px] font-semibold transition-colors hover:opacity-80"
                      style={{ borderColor: tokens.primary, color: tokens.primary }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>
                        {copied
                          ? lang === 'en'
                            ? 'Copied'
                            : '已复制'
                          : lang === 'en'
                            ? 'Copy Code'
                            : '复制回执号'}
                      </span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setReceipt(null)}
                    className="text-[13px] font-semibold underline underline-offset-4 opacity-80 hover:opacity-100"
                  >
                    {lang === 'en' ? 'Submit another request' : '继续提交新的询价或反馈'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="hy-intake-contactName" className="block text-[12px] font-semibold uppercase tracking-wider opacity-75 mb-2">
                        {lang === 'en' ? 'Full Name *' : '联系人姓名 *'}
                      </label>
                      <input id="hy-intake-contactName"
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder={lang === 'en' ? 'e.g. David Zhang' : '请输入您的姓名'}
                        className="w-full border bg-transparent px-4 py-3 text-[14px] outline-none transition-colors focus:border-[#0052D9]"
                        style={{
                          borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
                        }}
                      />
                    </div>
                    <div>
                      <label htmlFor="hy-intake-companyName" className="block text-[12px] font-semibold uppercase tracking-wider opacity-75 mb-2">
                        {lang === 'en' ? 'Company / Organization' : '所属企业 / 单位名称'}
                      </label>
                      <input id="hy-intake-companyName"
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder={lang === 'en' ? 'Company name' : '请输入企业全称'}
                        className="w-full border bg-transparent px-4 py-3 text-[14px] outline-none transition-colors focus:border-[#0052D9]"
                        style={{
                          borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="hy-intake-phone" className="block text-[12px] font-semibold uppercase tracking-wider opacity-75 mb-2">
                        {lang === 'en' ? 'Phone / Mobile *' : '联系电话 *'}
                      </label>
                      <input id="hy-intake-phone"
                        type="text"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={lang === 'en' ? '+86 / International' : '手机或固定电话'}
                        className="w-full border bg-transparent px-4 py-3 text-[14px] outline-none transition-colors focus:border-[#0052D9]"
                        style={{
                          borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
                        }}
                      />
                    </div>
                    <div>
                      <label htmlFor="hy-intake-email" className="block text-[12px] font-semibold uppercase tracking-wider opacity-75 mb-2">
                        {lang === 'en' ? 'Business Email' : '电子邮箱'}
                      </label>
                      <input id="hy-intake-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="w-full border bg-transparent px-4 py-3 text-[14px] outline-none transition-colors focus:border-[#0052D9]"
                        style={{
                          borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="hy-intake-productInterest" className="block text-[12px] font-semibold uppercase tracking-wider opacity-75 mb-2">
                        {category === 'complaint'
                          ? lang === 'en'
                            ? 'Related Notice / Batch No.'
                            : '关联批次 / 招标编号'
                          : lang === 'en'
                            ? 'Product & Grade of Interest'
                            : '意向产品与牌号'}
                      </label>
                      <input id="hy-intake-productInterest" readOnly={category === 'inquiry' && !!selection}
                        type="text"
                        value={productInterest}
                        onChange={(e) => setProductInterest(e.target.value)}
                        placeholder={
                          category === 'complaint'
                            ? lang === 'en'
                              ? 'Batch or tender reference'
                              : '如 批次号或公告编号'
                            : lang === 'en'
                              ? 'e.g. HY-DJ-UHP1 / RL-MA-L1'
                              : '如 HY-DJ-UHP1 电极焦 / RL-MA-L1 顺酐'
                        }
                        className="w-full border bg-transparent px-4 py-3 text-[14px] outline-none transition-colors focus:border-[#0052D9]"
                        style={{
                          borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
                        }}
                      />
                    </div>
                    <div>
                      <label htmlFor="hy-intake-quantityOrBudget" className="block text-[12px] font-semibold uppercase tracking-wider opacity-75 mb-2">
                        {category === 'complaint'
                          ? lang === 'en'
                            ? 'Priority Level'
                            : '反馈类型'
                          : lang === 'en'
                            ? 'Estimated Volume / Delivery'
                            : '预计采购量 / 交付要求'}
                      </label>
                      <input id="hy-intake-quantityOrBudget"
                        type="text"
                        value={quantityOrBudget}
                        onChange={(e) => setQuantityOrBudget(e.target.value)}
                        placeholder={
                          category === 'complaint'
                            ? lang === 'en'
                              ? 'Quality / Procurement / Ethics'
                              : '质量异议 / 招采监督 / 廉洁举报'
                            : lang === 'en'
                              ? 'e.g. 500 MT/month, FOB Qingdao'
                              : '如 500 吨/月 · 需 COA 及小试样品'
                        }
                        className="w-full border bg-transparent px-4 py-3 text-[14px] outline-none transition-colors focus:border-[#0052D9]"
                        style={{
                          borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="hy-intake-message" className="block text-[12px] font-semibold uppercase tracking-wider opacity-75 mb-2">
                      {category === 'complaint'
                        ? lang === 'en'
                          ? 'Detailed Description *'
                          : '投诉或监督详情说明 *'
                        : lang === 'en'
                          ? 'Technical Requirements / Inquiry Details *'
                          : '具体技术指标需求或询价说明 *'}
                    </label>
                    <textarea id="hy-intake-message"
                      required
                      rows={4}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder={
                        category === 'complaint'
                          ? lang === 'en'
                            ? 'Please provide objective details so our audit or QA team can investigate promptly.'
                            : '请客观详述涉及事项、批次或招采项目信息，我们将严格为您保密并跟踪闭环。'
                          : lang === 'en'
                            ? 'Specify required specs (CTE, sulfur, softening point, packaging, destination port) or sample delivery address...'
                            : '请说明目标理化指标要求、包装形式、送样地址或长协合作意向...'
                      }
                      className="w-full border bg-transparent px-4 py-3 text-[14px] outline-none transition-colors focus:border-[#0052D9]"
                      style={{
                        borderColor: tokens.isDarkBase ? tokens.borderDark : tokens.borderLight,
                      }}
                    />
                  </div>

                  {error && (
                    <div role="alert" className="flex items-center gap-2 border border-amber-600/40 bg-amber-600/10 px-4 py-3 text-[13px] text-amber-500">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                    <span className="text-[12px] opacity-60">
                      {lang === 'en'
                        ? 'A receipt is issued after submission.'
                        : '数据直入企业统一线索库 · 自动生成唯一回执编号'}
                    </span>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center justify-center gap-2.5 px-8 py-3.5 text-[14px] font-semibold tracking-wider text-white transition-all hover:brightness-110 disabled:opacity-50"
                      style={{ backgroundColor: tokens.primary }}
                    >
                      <Send className="h-4 w-4" />
                      <span>
                        {submitting
                          ? lang === 'en'
                            ? 'Submitting...'
                            : '正在提交...'
                          : lang === 'en'
                            ? 'Submit & Get Receipt'
                            : '提交并获取回执编号'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
