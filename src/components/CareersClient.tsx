'use client'
import {useIntakeFetch} from '@/lib/useIntakeFetch'

import React, { useState } from 'react'
import { Briefcase, Calendar, CheckCircle2, Lock, MapPin, Send, X } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import type { ModulePresentation } from '@/lib/design/module-presentation'
import { formatDateStr, type LocaleCode } from '@/lib/format'

interface CareersClientProps {
  site: any
  jobs: any[]
  presentation?: ModulePresentation
  lang: LocaleCode
}

export function CareersClient({ site, jobs, lang, presentation }: CareersClientProps) {
  const intakeFetch=useIntakeFetch()
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  const [applyingJob, setApplyingJob] = useState<any | null>(null)
  const [contactName, setContactName] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [attachmentNote, setAttachmentNote] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [receiptNo, setReceiptNo] = useState('')

  const openModal = (job: any) => {
    setApplyingJob(job)
    setError('')
    setReceiptNo('')
  }

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!applyingJob) return
    setError('')
    setSubmitting(true)

    try {
      const res = await intakeFetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteSlug: site.slug,
          siteId: site.id,
          category: 'career',
          jobId: applyingJob.id,
          contactName,
          companyName,
          phone,
          email,
          productInterest: `${applyingJob.title} (${applyingJob.jobCode || ''})`,
          attachmentNote,
          sourcePage: `/sites/${site.slug}/careers`,
          message,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data?.error || '投递失败，请稍后重试。')
        return
      }
      setReceiptNo(data.receiptNo)
      setContactName('')
      setCompanyName('')
      setPhone('')
      setEmail('')
      setAttachmentNote('')
      setMessage('')
    } catch {
      setError('网络异常，请稍后重试。')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section
      className="py-16 lg:py-24"
      style={{
        backgroundColor: isDark ? tokens.surfaceDark : '#FFFFFF',
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
        <div
          className="mb-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b pb-6"
          style={{ borderColor: borderCol }}
        >
          <div>
            <h2 className="text-[28px] lg:text-[34px] font-bold">
              {lang === 'en' ? 'Open Positions' : '在招与历期岗位一览'}
            </h2>
            <p className="mt-2 text-[14px]" style={{ color: mutedText }}>
              {lang === 'en'
                ? 'Positions past their application deadline are automatically locked.'
                : '支持在线投递并生成招聘追踪回执号；超过截止日期的岗位系统自动锁定禁止投递。'}
            </p>
          </div>
          <div className="text-[13px] font-mono tabular-nums" style={{ color: mutedText }}>
            {lang === 'en' ? `Total: ${jobs.length}` : `共 ${jobs.length} 个岗位`}
          </div>
        </div>

        {presentation && !jobs.length && <p role="status">
          {lang === 'en' ? 'No positions are available in this language.' : '当前语言暂无已发布岗位。'}
        </p>}
        <div className="space-y-6">
          {jobs.map((job) => {
            const respLines = String(job.responsibilities || '')
              .split(/\n+/)
              .filter(Boolean)
            const reqLines = String(job.requirements || '')
              .split(/\n+/)
              .filter(Boolean)

            return (
              <div
                key={job.id}
                className={`border p-7 lg:p-9 transition-colors ${job.canApply ? '' : 'opacity-75'}`}
                style={{
                  borderColor: borderCol,
                  backgroundColor: job.canApply
                    ? isDark
                      ? tokens.surfaceDarkAlt
                      : '#FFFFFF'
                    : isDark
                      ? '#0A101D'
                      : '#F8FAFC',
                }}
              >
                <div
                  className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 border-b pb-6"
                  style={{ borderColor: borderCol }}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5 mb-2.5">
                      {job.jobCode && (
                        <span
                          className="font-mono text-[11px] font-bold px-2.5 py-1 border"
                          style={{ borderColor: borderCol, color: mutedText }}
                        >
                          {job.jobCode}
                        </span>
                      )}
                      {job.canApply ? (
                        <span
                          className="px-2.5 py-1 text-[11px] font-semibold text-white"
                          style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
                        >
                          {lang === 'en' ? 'OPEN' : '正在招聘'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 bg-slate-500/25 px-2.5 py-1 text-[11px] font-semibold">
                          <Lock className="h-3 w-3" />
                          <span>{lang === 'en' ? 'DEADLINE PASSED · LOCKED' : '已过截止期 · 自动禁投'}</span>
                        </span>
                      )}
                      {job.salaryRange && (
                        <span className="text-[13px] font-bold tabular-nums" style={{ color: tokens.accent }}>
                          {job.salaryRange}
                        </span>
                      )}
                    </div>

                    <h3 className="text-[22px] lg:text-[24px] font-bold">{job.title}</h3>

                    <div
                      className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]"
                      style={{ color: mutedText }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Briefcase className="h-3.5 w-3.5" />
                        {job.department}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" />
                        {job.location}
                      </span>
                      {job.education && <span>{job.education}</span>}
                      {job.experience && <span>{job.experience}</span>}
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Calendar className="h-3.5 w-3.5" />
                        {lang === 'en' ? 'Deadline: ' : '截止：'}
                        {formatDateStr(job.deadline, lang)}
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0">
                    {job.canApply ? (
                      <button
                        type="button"
                        onClick={() => openModal(job)}
                        className="inline-flex items-center gap-2 px-6 py-3 text-[13px] font-semibold tracking-wider text-white transition-all hover:brightness-110"
                        style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{lang === 'en' ? 'Apply Online' : '在线投递简历'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="inline-flex items-center gap-2 border px-6 py-3 text-[13px] font-semibold cursor-not-allowed opacity-60"
                        style={{ borderColor: borderCol }}
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>{lang === 'en' ? 'Closed' : '已截止投递'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-8 text-[14px]">
                  <div>
                    <div
                      className="text-[12px] font-bold uppercase tracking-wider mb-3"
                      style={{ color: mutedText }}
                    >
                      {lang === 'en' ? 'Key Responsibilities' : '岗位职责'}
                    </div>
                    <ul
                      className="space-y-2 leading-relaxed list-disc pl-4"
                      style={{ color: isDark ? '#CBD5E1' : '#334155' }}
                    >
                      {respLines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div
                      className="text-[12px] font-bold uppercase tracking-wider mb-3"
                      style={{ color: mutedText }}
                    >
                      {lang === 'en' ? 'Qualifications' : '任职资格'}
                    </div>
                    <ul
                      className="space-y-2 leading-relaxed list-disc pl-4"
                      style={{ color: isDark ? '#CBD5E1' : '#334155' }}
                    >
                      {reqLines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 在线投递弹窗 */}
      {applyingJob && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setApplyingJob(null)}
        >
          <div
            className="w-full max-w-xl border p-7 sm:p-8 shadow-2xl max-h-[90vh] overflow-y-auto"
            style={{
              backgroundColor: isDark ? '#0B1324' : '#FFFFFF',
              borderColor: borderCol,
              color: isDark ? '#F8FAFC' : '#0F172A',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-start justify-between gap-4 border-b pb-4 mb-6"
              style={{ borderColor: borderCol }}
            >
              <div>
                <div className="text-[11px] font-mono uppercase tracking-widest" style={{ color: mutedText }}>
                  {applyingJob.jobCode} · {applyingJob.department}
                </div>
                <h3 className="mt-1 text-[20px] font-bold">{applyingJob.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setApplyingJob(null)}
                className="p-1 opacity-60 hover:opacity-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {receiptNo ? (
              <div className="py-6 space-y-5">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-7 w-7" style={{ color: tokens.primary }} />
                  <h4 className="text-[18px] font-bold">
                    {lang === 'en' ? 'Application Submitted!' : '简历投递成功！'}
                  </h4>
                </div>
                <p className="text-[14px] leading-relaxed" style={{ color: mutedText }}>
                  {lang === 'en'
                    ? 'Your application has been routed directly to our HR recruitment pool. Tracking code:'
                    : '您的简历信息已直达本公司人力资源中心，专属应聘回执编号如下：'}
                </p>
                <div
                  className="border px-5 py-4 font-mono text-[20px] font-bold tabular-nums"
                  style={{ borderColor: tokens.primary }}
                >
                  {receiptNo}
                </div>
                <button
                  type="button"
                  onClick={() => setApplyingJob(null)}
                  className="px-6 py-2.5 text-[13px] font-semibold text-white"
                  style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
                >
                  {lang === 'en' ? 'Done' : '完成并返回'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleApply} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[12px] font-semibold mb-1.5" style={{ color: mutedText }}>
                      {lang === 'en' ? 'Your Name *' : '姓名 *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      className="w-full border bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-[#0052D9]"
                      style={{ borderColor: borderCol }}
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-semibold mb-1.5" style={{ color: mutedText }}>
                      {lang === 'en' ? 'University / Current Employer' : '毕业院校 / 现任职单位'}
                    </label>
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="w-full border bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-[#0052D9]"
                      style={{ borderColor: borderCol }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[12px] font-semibold mb-1.5" style={{ color: mutedText }}>
                      {lang === 'en' ? 'Phone *' : '联系电话 *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full border bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-[#0052D9]"
                      style={{ borderColor: borderCol }}
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-semibold mb-1.5" style={{ color: mutedText }}>
                      {lang === 'en' ? 'Email' : '电子邮箱'}
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full border bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-[#0052D9]"
                      style={{ borderColor: borderCol }}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[12px] font-semibold mb-1.5" style={{ color: mutedText }}>
                    {lang === 'en' ? 'Resume File / Portfolio Link' : '附件简历名称或在线作品集链接'}
                  </label>
                  <input
                    type="text"
                    value={attachmentNote}
                    onChange={(e) => setAttachmentNote(e.target.value)}
                    placeholder={lang === 'en' ? 'Resume_2026.pdf' : '如 张三_个人简历_2026.pdf'}
                    className="w-full border bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-[#0052D9]"
                    style={{ borderColor: borderCol }}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold mb-1.5" style={{ color: mutedText }}>
                    {lang === 'en' ? 'Personal Highlights & Experience *' : '核心经历与自荐说明 *'}
                  </label>
                  <textarea
                    required
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="w-full border bg-transparent px-3.5 py-2.5 text-[14px] outline-none focus:border-[#0052D9]"
                    style={{ borderColor: borderCol }}
                  />
                </div>
                {error && (
                  <div className="border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-[13px] text-amber-500">
                    {error}
                  </div>
                )}
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setApplyingJob(null)}
                    className="border px-5 py-2.5 text-[13px] font-semibold"
                    style={{ borderColor: borderCol }}
                  >
                    {lang === 'en' ? 'Cancel' : '取消'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 text-[13px] font-semibold text-white disabled:opacity-50"
                    style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
                  >
                    {submitting
                      ? lang === 'en'
                        ? 'Submitting...'
                        : '投递中...'
                      : lang === 'en'
                        ? 'Submit Application'
                        : '确认投递'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
