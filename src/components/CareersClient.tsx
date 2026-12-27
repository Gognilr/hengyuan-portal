'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { Briefcase, Calendar, CheckCircle2, Lock, MapPin, Send, X } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import type { ModulePresentation } from '@/lib/design/module-presentation'
import { formatDateStr, type LocaleCode } from '@/lib/format'
import type { VisitorIntake } from '@/lib/site/intake'
import type { Job } from '@/payload-types'
import { IntakeClosed, usePublicSubmission } from './IntakeFeedback'
import { ApplicationStatus, IntakeApplication, type ApplicationSite } from './IntakeApplication'

type Position = Pick<Job, 'id' | 'updatedAt' | 'jobCode' | 'title' | 'department' | 'location'
  | 'employmentType' | 'education' | 'experience' | 'salaryRange' | 'deadline' | 'status'
  | 'responsibilities' | 'requirements' | 'opensAt' | 'applyChannelId'> & {
  isExpired: boolean
  canApply: boolean
}

interface CareersClientProps {
  site: ApplicationSite
  jobs: Position[]
  presentation?: ModulePresentation
  lang: LocaleCode
  splitRecruitment: boolean
  intake: VisitorIntake | null
}

export function CareersClient({ site, jobs, lang, presentation, intake, splitRecruitment }: CareersClientProps) {
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const en = lang === 'en'
  const [now, setNow] = useState(0)
  useEffect(() => {
    let timer: number | undefined
    function update() {
      const time = Date.now()
      setNow(time)
      let next = Infinity
      for (const job of jobs) {
        const start = job.opensAt && Date.parse(job.opensAt)
        if (start && start > time) next = Math.min(next, start)
        const end = Date.parse(job.deadline)
        if (end > time) next = Math.min(next, end)
      }
      if (Number.isFinite(next)) timer = window.setTimeout(update, Math.min(next - time, 2147483647))
    }
    update()
    return () => window.clearTimeout(timer)
  }, [jobs])

  const groups = splitRecruitment ? [
    { key: 'campus', label: en ? 'Campus recruitment' : '校园招聘', items: jobs.filter(job => job.employmentType === 'campus') },
    { key: 'social', label: en ? 'Experienced hires' : '社会招聘', items: jobs.filter(job => job.employmentType !== 'campus') },
  ] : [{ key: 'positions', label: '', items: jobs }]
  // A repeated code or one matching another job's numeric ID cannot select it.
  const anchors = new Set(jobs.map(job => 'job-' + job.id))
  const counts = new Map<string, number>()
  for (const job of jobs) {
    const code = job.jobCode?.trim()
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1)
  }
  const expired = (job: Position) => job.isExpired || !(Date.parse(job.deadline) > now)
  const started = (job: Position) => !job.opensAt || job.canApply || (now > 0 && Date.parse(job.opensAt) <= now)
  const open = (job: Position) => job.status === 'open' && started(job) && !expired(job)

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
            <div className="mt-2 text-[14px]" style={{ color: mutedText }}>
              {intake?.open ? (en ? 'Applications close at the listed deadline.' : '超过截止日期的岗位不再接收新投递。')
                : intake ? <IntakeClosed intake={intake} />
                  : (en ? 'Online applications are unavailable.' : '当前未开放在线投递。')}
            </div>
          </div>
          <div className="text-[13px] font-mono tabular-nums" style={{ color: mutedText }}>
            {lang === 'en' ? `Total: ${jobs.length}` : `共 ${jobs.length} 个岗位`}
          </div>
        </div>

        {groups.map(group => (
          <div className="space-y-6 mb-6 scroll-mt-28" key={group.key} id={group.key}>
            {group.label && <h3 className="text-[22px] font-bold">{group.label}</h3>}
            {!group.items.some(open) && <p role="status">
              {en ? 'No positions are currently open.' : '当前暂无在招岗位。'}
            </p>}
            {group.items.map(job => {
              const recruiting = open(job)
              const status = expired(job) ? (en ? 'Deadline passed' : '已截止投递')
                : job.status === 'open' ? (en ? 'Not yet open' : '尚未开始投递') : (en ? 'Closed' : '岗位已关闭')
              const anchor = 'job-' + job.id
              const code = job.jobCode?.trim()
              const codeAnchor = code && counts.get(code) === 1 && !anchors.has('job-' + code)
                ? 'job-' + code : undefined
              const respLines = String(job.responsibilities || '')
                .split(/\n+/)
                .filter(Boolean)
              const reqLines = String(job.requirements || '')
                .split(/\n+/)
                .filter(Boolean)

              return (
                <div
                  key={job.id} id={anchor}
                  className={`scroll-mt-28 border p-7 lg:p-9 transition-colors ${recruiting ? '' : 'opacity-75'}`}
                  style={{
                    borderColor: borderCol,
                    backgroundColor: recruiting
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
                        {recruiting ? (
                          <span
                            className="px-2.5 py-1 text-[11px] font-semibold text-white"
                            style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
                          >
                            {lang === 'en' ? 'OPEN' : '正在招聘'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 bg-slate-500/25 px-2.5 py-1 text-[11px] font-semibold">
                            <Lock className="h-3 w-3" />
                            <span>{status}</span>
                          </span>
                        )}
                        {job.salaryRange && (
                          <span className="text-[13px] font-bold tabular-nums" style={{ color: tokens.accent }}>
                            {job.salaryRange}
                          </span>
                        )}
                      </div>

                      <h3 className="scroll-mt-28 text-[22px] lg:text-[24px] font-bold" id={codeAnchor}>
                        <a href={'#' + encodeURIComponent(codeAnchor || anchor)}>{job.title}</a>
                      </h3>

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
                      {job.applyChannelId === 'career' && job.status === 'open' && intake?.open &&
                        started(job) && !job.isExpired ? (
                        <JobApplication key={[site.id, site.slug, lang, job.id, job.updatedAt, intake.version].join(':')}
                          job={job} site={site} presentation={presentation} intake={intake} closed={!recruiting} />
                      ) : !intake?.open ? (
                        <p className="text-[13px]" style={{ color: mutedText }}>
                          {recruiting ? (en ? 'Online applications unavailable' : '暂未开放在线投递') : status}
                        </p>
                      ) : (
                        <button type="button" disabled
                          className="inline-flex items-center gap-2 border px-6 py-3 text-[13px] font-semibold cursor-not-allowed opacity-60"
                          style={{ borderColor: borderCol }}>
                          <Lock className="h-3.5 w-3.5" />
                          <span>{recruiting ? (en ? 'Online applications unavailable' : '暂未开放在线投递') : status}</span>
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
        ))}
      </div>
    </section>
  )
}

type ApplicationProps = Pick<CareersClientProps, 'site' | 'presentation'> & {
  job: Pick<Position,'id'|'updatedAt'|'deadline'|'jobCode'|'department'|'title'>
  intake: VisitorIntake
  closed: boolean
}

// Dedicated detail pages keep the same application and receipt mounted
// across the deadline. No other position or inbox state is hydrated.
export function PositionApplication(props:Omit<ApplicationProps,'closed'>) {
  const [closed,setClosed] = useState<boolean>()
  const deadline = props.job.deadline
  useEffect(() => {
    let timer:number|undefined
    function update() {
      const remaining = Date.parse(deadline) - Date.now()
      setClosed(!(remaining > 0))
      if (remaining > 0) timer = window.setTimeout(update,Math.min(remaining,2147483647))
    }
    update()
    return () => window.clearTimeout(timer)
  },[deadline])
  return closed === undefined ? null : <JobApplication {...props} closed={closed}/>
}

// Each site, language, position and version owns its form, request and receipt.
// Dismissing the native dialog never transfers or cancels an in-flight request.
function JobApplication({ site, presentation, job, intake, closed }: ApplicationProps) {
  const en = intake.locale === 'en'
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderColor = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const action = { backgroundColor: tokens.primary, color: presentation?.onAction }
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const title = useId()
  const [visited, setVisited] = useState(false)
  const submission = usePublicSubmission(intake, '/api/inquiries', () => {
    if (dialog.current) dialog.current.scrollTop = 0
  })
  const { phase, receipt } = submission
  const stopped = closed || phase === 'expired' || phase === 'closed'
  const canReopen = receipt || phase !== 'ready'
  const label = receipt ? (en ? 'View receipt' : '查看投递回执')
    : phase !== 'ready' ? (en ? 'View application status' : '查看投递状态')
      : stopped ? (en ? 'Closed' : '已截止投递') : (en ? 'Apply Online' : '在线投递简历')
  const close = () => dialog.current?.close()
  function field(name: string, label: string, maxLength: number, type = 'text', required = false) {
    return <label className="block text-[12px] font-semibold" style={{ color: mutedText }}>
      {label}{required && ' *'}
      <input name={name} type={type} required={required} maxLength={maxLength}
        className="block mt-1.5 w-full border bg-transparent px-3.5 py-2.5 text-[14px] font-normal"
        style={{ borderColor, color: tokens.pageText }} />
    </label>
  }

  return <>
    <button ref={trigger} type="button" aria-haspopup="dialog" disabled={stopped && !canReopen}
      onClick={() => { setVisited(true); dialog.current?.showModal() }}
      className="inline-flex items-center gap-2 px-6 py-3 text-[13px] font-semibold tracking-wider text-white transition-all hover:brightness-110 disabled:opacity-60"
      style={action}>
      {stopped && !canReopen ? <Lock className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
      <span>{label}</span>
    </button>
    <dialog ref={dialog} aria-labelledby={title}
      onClose={() => { if (document.activeElement === document.body) trigger.current?.focus() }}
      onClick={event => { if (event.target === event.currentTarget) close() }}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-xl border-0 bg-transparent p-0 max-h-[90vh] overflow-y-auto shadow-2xl backdrop:bg-black/75 backdrop:backdrop-blur-sm">
      <div className="border p-7 sm:p-8" style={{
        backgroundColor: isDark ? '#0B1324' : '#FFFFFF', borderColor, color: isDark ? '#F8FAFC' : '#0F172A',
      }}>
        <div className="flex items-start justify-between gap-4 border-b pb-4 mb-6" style={{ borderColor }}>
          <div>
            <div className="text-[11px] font-mono uppercase tracking-widest" style={{ color: mutedText }}>
              {job.jobCode} · {job.department}
            </div>
            <h3 id={title} className="mt-1 text-[20px] font-bold">{job.title}</h3>
          </div>
          <button type="button" onClick={close} aria-label={en ? 'Close' : '关闭'}
            className="p-1 opacity-60 hover:opacity-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        {receipt ? (
          <div role="status" className="py-6 space-y-5">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-7 w-7" style={{ color: tokens.primary }} />
              <h4 className="text-[18px] font-bold">{en ? 'Application Submitted!' : '简历投递成功！'}</h4>
            </div>
            <p className="text-[14px] leading-relaxed" style={{ color: mutedText }}>
              {en ? 'Keep your application receipt private.' : '请妥善保管完整应聘回执，勿转发他人。'}
            </p>
            <div className="border px-5 py-4 font-mono text-[20px] font-bold tabular-nums select-all break-all"
              style={{ borderColor: tokens.primary }}>
              {receipt.receiptNo}
            </div>
            <ApplicationStatus receipt={receipt} site={site} intake={intake} />
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" onClick={close} className="px-6 py-2.5 text-[13px] font-semibold text-white" style={action}>
                {en ? 'Done' : '完成并返回'}
              </button>
              {!closed && <button type="button" onClick={submission.next} className="text-[13px] underline">
                {en ? 'Start another application' : '填写新的申请'}
              </button>}
            </div>
          </div>
        ) : visited && (
          <IntakeApplication site={site} job={job} intake={intake} submission={submission} close={close}
            closed={closed} primary={tokens.primary} foreground={presentation?.onAction} border={borderColor}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {field('contactName', en ? 'Your Name' : '姓名', 120, 'text', true)}
              {intake.optional.includes('companyName') &&
                field('companyName', en ? 'University / Current Employer' : '毕业院校 / 现任职单位', 200)}
              {field('phone', en ? 'Phone' : '联系电话', 40, 'tel', true)}
              {intake.optional.includes('email') && field('email', en ? 'Email' : '电子邮箱', 160, 'email')}
            </div>
            {intake.optional.includes('attachmentNote') &&
              field('attachmentNote', en ? 'Resume File / Portfolio Link' : '附件简历名称或在线作品集链接', 200)}
            <label className="block text-[12px] font-semibold" style={{ color: mutedText }}>
              {en ? 'Personal Highlights & Experience *' : '核心经历与自荐说明 *'}
              <textarea name="message" required rows={4} maxLength={8000}
                className="block mt-1.5 w-full border bg-transparent px-3.5 py-2.5 text-[14px] font-normal"
                style={{ borderColor, color: tokens.pageText }} />
            </label>
          </IntakeApplication>
        )}
      </div>
    </dialog>
  </>
}
