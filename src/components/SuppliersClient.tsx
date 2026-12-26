'use client'

import React, { useRef, useState } from 'react'
import { Building2, CheckCircle2, Lock, ShieldCheck } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import { useIntakeFetch, useIntakeRequest } from '@/lib/useIntakeFetch'
import type { ModulePresentation } from '@/lib/design/module-presentation'
import type { LocaleCode } from '@/lib/format'
import type { VisitorIntake } from '@/lib/site/intake'
import { IntakeClosed, usePublicSubmission } from './IntakeFeedback'
import { ApplicationStatus, IntakeApplication, type ApplicationSite } from './IntakeApplication'

type SuppliersProps = {
  site: ApplicationSite
  lang: LocaleCode
  presentation?: ModulePresentation
  canReport?: boolean
  intake: VisitorIntake | null
}

export function SuppliersClient({ site, lang, presentation, canReport = true, intake }: SuppliersProps) {
  const intakeFetch = useIntakeFetch()
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const [withdrawnReceipts, setWithdrawnReceipts] = useState<ReadonlySet<string>>(() => new Set())

  // 右侧：独立阳光廉洁反舞弊举报状态
  const [isAnonymous, setIsAnonymous] = useState(false)
  const [wbForm, setWbForm] = useState({
    contactName: '',
    phone: '',
    email: '',
    targetRef: '',
    message: '',
  })
  const [wbLoading, setWbLoading] = useState(false)
  const [wbErr, setWbErr] = useState('')
  const [wbReceipt, setWbReceipt] = useState('')

  const handleWbSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canReport) return
    setWbErr('')
    setWbLoading(true)
    try {
      const res = await intakeFetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteSlug: site.slug,
          siteId: site.id,
          category: 'complaint',
          isAnonymous,
          contactName: isAnonymous ? '匿名廉洁举报人' : wbForm.contactName,
          phone: isAnonymous ? 'ANONYMOUS' : wbForm.phone,
          email: wbForm.email,
          productInterest: wbForm.targetRef || '阳光廉洁反舞弊专线举报',
          sourcePage: `/sites/${site.slug}/suppliers`,
          message: wbForm.message,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setWbErr(data?.error || '提交失败')
        return
      }
      setWbReceipt(data.receiptNo)
      setWbForm({ contactName: '', phone: '', email: '', targetRef: '', message: '' })
    } catch {
      setWbErr('网络异常，请稍后重试。')
    } finally {
      setWbLoading(false)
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
        {/* 阳光供应链准入原则条 */}
        {!presentation && <div
          className={`grid grid-cols-1 ${canReport ? 'md:grid-cols-3' : 'md:grid-cols-2'} border-t border-l mb-14`}
          style={{ borderColor: borderCol }}
        >
          {[
            {
              code: '01',
              title: lang === 'en' ? 'Open & Fair Access' : '公开透明准入',
              desc: !intake?.open ? (lang === 'en' ? 'Online registration is unavailable.' : '当前未开放在线供方申请。')
                : lang === 'en'
                  ? 'Standardized online registration, credit verification, and technical qualification audit.'
                  : '实行网上公开注册、信用核查、技术资质评审与现场审厂相结合的规范准入机制。',
            },
            {
              code: '02',
              title: lang === 'en' ? 'Responsible Supply Chain' : '责任关怀与 HSE 红线',
              desc:
                lang === 'en'
                  ? 'Suppliers must comply with hazardous chemical safety, environmental compliance, and quality standards.'
                  : '严格落实化工安全生产、环保合规、质量体系与商业道德行为准则。',
            },
            {
              code: '03',
              title: lang === 'en' ? 'Zero-Tolerance Anti-Fraud' : '零容忍阳光廉洁监督',
              desc:
                lang === 'en'
                  ? 'Independent audit committee channel with strict whistleblower confidentiality and receipt tracking.'
                  : '设立独立审计监察举报通道，支持实名/匿名加密提交，严守举报人信息保密义务。',
            },
          ].filter(item => canReport || item.code !== '03').map((item) => (
            <div
              key={item.code}
              className="border-r border-b p-7"
              style={{
                borderColor: borderCol,
                backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
              }}
            >
              <div className="font-mono text-[12px] font-bold mb-2" style={{ color: tokens.accent }}>
                PRINCIPLE {item.code}
              </div>
              <h3 className="text-[18px] font-bold">{item.title}</h3>
              <p className="mt-2.5 text-[13px] leading-[1.8]" style={{ color: mutedText }}>
                {item.desc}
              </p>
            </div>
          ))}
        </div>}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* 左栏：供应商注册入库申请 */}
          <div className={canReport ? "lg:col-span-7" : "lg:col-span-12"}>
            <div
              className="border p-7 lg:p-9"
              style={{
                borderColor: borderCol,
                backgroundColor: isDark ? tokens.surfaceDarkAlt : '#FFFFFF',
              }}
            >
              <div className="flex items-center gap-3 mb-2">
                <Building2 className="h-5 w-5" style={{ color: isDark ? tokens.accent : tokens.primary }} />
                <h2 className="text-[24px] font-bold">
                  {lang === 'en' ? 'Supplier Qualification Registration' : '潜在供应商注册入库申请'}
                </h2>
              </div>
              {intake?.open ? (
                <SupplierRegistration key={[site.id, site.slug, lang, intake.version].join(':')}
                  site={site} intake={intake} presentation={presentation} withdrawnReceipts={withdrawnReceipts} />
              ) : intake ? <IntakeClosed intake={intake} /> : (
                <p role="status" className="text-[14px]" style={{ color: mutedText }}>
                  {lang === 'en' ? 'Online registration is unavailable.' : '当前未开放在线供方申请。'}
                </p>
              )}
              <SupplierWithdrawal key={site.id + ':' + lang} site={site} lang={lang} border={borderCol}
                onWithdraw={receipt => setWithdrawnReceipts(previous => new Set(previous).add(receipt))} />
            </div>
          </div>

          {/* 右栏：独立阳光廉洁反舞弊举报通道 */}
          {canReport && <div className="lg:col-span-5">
            <div
              className="border p-7 lg:p-9 h-full"
              style={{
                borderColor: tokens.accent,
                backgroundColor: isDark ? '#0B1324' : tokens.surfaceLightAlt,
              }}
            >
              <div className="flex items-center gap-3 mb-2">
                <ShieldCheck className="h-5 w-5" style={{ color: tokens.accent }} />
                <h2 className="text-[22px] font-bold">
                  {lang === 'en' ? 'Integrity & Anti-Fraud Channel' : '阳光廉洁反舞弊举报专线'}
                </h2>
              </div>
              <p className="text-[13px] leading-relaxed mb-6" style={{ color: mutedText }}>
                {presentation ? (lang === 'en'
                  ? 'Send a report to this site. Keep the receipt if one is issued.'
                  : '向本站提交举报。收到回执后，请妥善保管。') : lang === 'en'
                  ? 'Direct confidential channel to the Audit & Supervision Committee for reporting bid rigging, bribery, or compliance violations.'
                  : '直通审计监察部门，受理招采围标串标、商业贿赂、利益输送及违规违纪举报。支持匿名提交并凭回执编号独立追踪调查进展。'}
              </p>

              {/* 实名 / 匿名切换 */}
              <div className="flex items-center gap-3 mb-5">
                <button
                  type="button"
                  onClick={() => setIsAnonymous(false)}
                  className="flex-1 py-2 text-[12px] font-semibold border transition-colors"
                  style={{
                    backgroundColor: !isAnonymous ? tokens.primary : 'transparent',
                    borderColor: !isAnonymous ? tokens.primary : borderCol,
                    color: !isAnonymous ? presentation?.onAction ?? '#FFFFFF' : mutedText,
                  }}
                >
                  {lang === 'en' ? 'Named Report' : presentation ? '实名提交' : '实名优先核查'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsAnonymous(true)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-[12px] font-semibold border transition-colors"
                  style={{
                    backgroundColor: isAnonymous ? presentation?.primary ?? '#B8893A' : 'transparent',
                    borderColor: isAnonymous ? presentation?.primary ?? '#B8893A' : borderCol,
                    color: isAnonymous ? presentation?.onAction ?? '#FFFFFF' : mutedText,
                  }}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{presentation ? (lang === 'en' ? 'Submit anonymously' : '匿名提交') : (lang === 'en' ? 'Anonymous Encrypted' : '完全匿名加密举报')}</span>
                </button>
              </div>

              {wbReceipt ? (
                <div className="py-6 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-6 w-6" style={{ color: tokens.accent }} />
                    <span className="text-[17px] font-bold">
                      {presentation ? (lang === 'en' ? 'Report received' : '举报已收到') : (lang === 'en' ? 'Confidential Report Logged' : '廉洁举报已加密立案受理')}
                    </span>
                  </div>
                  <div className="border px-4 py-3" style={{ borderColor: tokens.accent }}>
                    <div className="text-[11px] uppercase tracking-widest" style={{ color: mutedText }}>
                      {lang === 'en' ? 'CONFIDENTIAL RECEIPT CODE' : '保密查询回执号（请妥善保存）'}
                    </div>
                    <div className="mt-1 font-mono text-[20px] font-bold tabular-nums">
                      {wbReceipt}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWbReceipt('')}
                    className="text-[12px] font-semibold underline"
                  >
                    {lang === 'en' ? 'Submit another report' : '继续提交补充线索'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleWbSubmit} className="space-y-4">
                  {!isAnonymous && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-semibold mb-1" style={{ color: mutedText }}>
                          {lang === 'en' ? 'Your Name *' : '举报人姓名 *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={wbForm.contactName}
                          onChange={(e) => setWbForm({ ...wbForm, contactName: e.target.value })}
                          className="w-full border bg-transparent px-3.5 py-2 text-[13px] outline-none focus:border-[#0052D9]"
                          style={{ borderColor: borderCol }}
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-semibold mb-1" style={{ color: mutedText }}>
                          {lang === 'en' ? 'Phone *' : '保密联系电话 *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={wbForm.phone}
                          onChange={(e) => setWbForm({ ...wbForm, phone: e.target.value })}
                          className="w-full border bg-transparent px-3.5 py-2 text-[13px] outline-none focus:border-[#0052D9]"
                          style={{ borderColor: borderCol }}
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[12px] font-semibold mb-1" style={{ color: mutedText }}>
                      {lang === 'en' ? 'Related Project / Tender No.' : '涉及招采编号 / 部门或事项'}
                    </label>
                    <input
                      type="text"
                      value={wbForm.targetRef}
                      onChange={(e) => setWbForm({ ...wbForm, targetRef: e.target.value })}
                      placeholder={lang === 'en' ? 'Optional tender or department ref' : '选填：招标编号或涉及业务环节'}
                      className="w-full border bg-transparent px-3.5 py-2 text-[13px] outline-none focus:border-[#0052D9]"
                      style={{ borderColor: borderCol }}
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-semibold mb-1" style={{ color: mutedText }}>
                      {lang === 'en' ? 'Factual Details & Evidence *' : '违规事实经过与证据线索说明 *'}
                    </label>
                    <textarea
                      required
                      rows={5}
                      value={wbForm.message}
                      onChange={(e) => setWbForm({ ...wbForm, message: e.target.value })}
                      placeholder={
                        lang === 'en'
                          ? 'Describe dates, involved parties, and verifiable facts...'
                          : '请客观说明时间、涉及事项及可供核查的线索信息...'
                      }
                      className="w-full border bg-transparent px-3.5 py-2 text-[13px] outline-none focus:border-[#0052D9]"
                      style={{ borderColor: borderCol }}
                    />
                  </div>

                  {wbErr && (
                    <div className="border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-[12px] text-amber-500">
                      {wbErr}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={wbLoading}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 text-[13px] font-semibold text-white hover:brightness-110 disabled:opacity-50"
                    style={{ backgroundColor: presentation?.primary ?? '#B8893A', color: presentation?.onAction }}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>
                      {wbLoading
                        ? lang === 'en'
                          ? (presentation ? 'Submitting...' : 'Encrypting...')
                          : '提交中...'
                        : isAnonymous
                          ? lang === 'en'
                            ? 'Submit Anonymous Report'
                            : '提交匿名保密举报'
                          : lang === 'en'
                            ? 'Submit Named Report'
                            : '提交实名廉洁举报'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          </div>}
        </div>
      </div>
    </section>
  )
}

function SupplierRegistration({ site, intake, presentation, withdrawnReceipts }: Pick<SuppliersProps, 'site' | 'presentation'> & {
  withdrawnReceipts: ReadonlySet<string>
  intake: VisitorIntake
}) {
  const en = intake.locale === 'en'
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderColor = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const submission = usePublicSubmission(intake, '/api/suppliers', () => {})
  const receipt = submission.receipt
  const withdrawn = receipt && (receipt.withdrawn || withdrawnReceipts.has(receipt.receiptNo))
  const inputStyle = { borderColor, color: tokens.pageText }
  const inputClass = 'block mt-1.5 w-full border bg-transparent px-4 py-2.5 text-[14px] font-normal'
  function field(name: string, label: string, maxLength: number, type = 'text', required = true) {
    return <label className="block text-[12px] font-semibold" style={{ color: mutedText }}>
      {label}{required && ' *'}
      <input name={name} type={type} required={required} maxLength={maxLength}
        className={inputClass} style={inputStyle} />
    </label>
  }

  if (receipt) return (
    <div role="status" className="py-8 space-y-5">
      <div className="flex items-center gap-3">
        <CheckCircle2 className="h-7 w-7" style={{ color: tokens.primary }} />
        <h3 className="text-[20px] font-bold">
          {withdrawn ? (en ? 'Supplier Application Withdrawn' : '供方申请已撤回')
            : (en ? 'Supplier Application Received' : '供方入库资料已受理')}
        </h3>
      </div>
      <div className="border px-5 py-4" style={{ borderColor: tokens.primary }}>
        <div className="text-[11px] uppercase tracking-widest" style={{ color: mutedText }}>
          {en ? 'SRM TRACKING CODE' : '供方入库回执编号'}
        </div>
        <div className="mt-1 font-mono text-[22px] font-bold tabular-nums select-all break-all">
          {receipt.receiptNo}
        </div>
      </div>
      {!withdrawn && <ApplicationStatus receipt={receipt} site={site} intake={intake} />}
      <button type="button" onClick={submission.next} className="text-[13px] font-semibold underline underline-offset-4">
        {en ? 'Submit another supplier' : '继续提交新供方申请'}
      </button>
    </div>
  )

  return <>
    <p className="text-[14px] mb-7" style={{ color: mutedText }}>
      {en ? 'Submit your company details and keep the receipt for reference.' : '提交企业资料后，请保留回执。'}
    </p>
    <IntakeApplication site={site} intake={intake} submission={submission}
      primary={tokens.primary} foreground={presentation?.onAction} border={borderColor}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {field('companyName', en ? 'Company Legal Name' : '供应商企业全称', 200)}
        {field('creditCode', en ? 'Unified Social Credit Code' : '统一社会信用代码', 64)}
        <label className="block text-[12px] font-semibold" style={{ color: mutedText }}>
          {en ? 'Supply Category *' : '主营供货大类 *'}
          <select name="supplyCategory" required className={inputClass}
            style={{ ...inputStyle, backgroundColor: isDark ? '#080D17' : '#FFFFFF' }}>
            <option value="raw_material">{en ? 'Bulk chemicals / slurry oil / hydrocarbons' : '化工大宗原料 / 油浆 / 烃类'}</option>
            <option value="chemical_aux">{en ? 'Catalysts / additives / auxiliary materials' : '催化剂 / 化学助剂 / 辅料'}</option>
            <option value="equipment">{en ? 'Equipment / instruments / valves' : '静设备 / 动设备 / 仪表阀门'}</option>
            <option value="engineering">{en ? 'Engineering / EPC / maintenance' : '工程 EPC / 检维修施工'}</option>
            <option value="logistics">{en ? 'Hazardous goods logistics / storage / packaging' : '危化物流 / 港口仓储 / 包装'}</option>
            <option value="service">{en ? 'Analytical instruments / IT services' : '分析仪器 / 数字化 IT 服务'}</option>
          </select>
        </label>
        {field('contactName', en ? 'Contact Person' : '业务联系人', 120)}
        {field('phone', en ? 'Phone' : '联系电话', 40, 'tel')}
        {intake.optional.includes('email') && field('email', en ? 'Business Email' : '企业邮箱', 160, 'email', false)}
      </div>
      <label className="block text-[12px] font-semibold" style={{ color: mutedText }}>
        {en ? 'Certifications & Track Record *' : '核心资质、体系证号及代表业绩 *'}
        <textarea required name="qualifications" rows={4} maxLength={8000} className={inputClass} style={inputStyle}
          placeholder={en ? 'List ISO certifications, hazardous chemical permits, and major petrochemical clients...'
            : '请简述 ISO 体系、危化经营/特种设备许可、主要产品产能及大型石化企业供货业绩...'} />
      </label>
    </IntakeApplication>
  </>
}

function SupplierWithdrawal({ site, lang, border, onWithdraw }: Pick<SuppliersProps, 'site' | 'lang'> & {
  border: string; onWithdraw: (receipt: string) => void
}) {
  const en = lang === 'en'
  const request = useIntakeRequest()
  const busy = useRef(false)
  const original = useRef<{ receiptNo: string; body: string } | null>(null)
  const [withdrawn, setWithdrawn] = useState('')
  const [phase, setPhase] = useState<'ready' | 'sending' | 'denied' | 'limited' | 'uncertain'>('ready')
  const locked = phase === 'sending' || phase === 'uncertain'

  async function withdraw(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current || withdrawn) return
    if (!locked) {
      const values = new FormData(event.currentTarget)
      const receiptNo = String(values.get('receiptNo')).trim()
      const phone = String(values.get('phone')).trim()
      original.current = { receiptNo, body: JSON.stringify({ siteSlug: site.slug, receiptNo, phone }) }
    }
    const sent = original.current
    if (!sent) return
    busy.current = true
    setPhase('sending')
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 30000)
    try {
      const response = await request.send('/api/suppliers/withdraw', {
        method: 'POST', body: sent.body, headers: { 'Content-Type': 'application/json' },
        signal: controller.signal, cache: 'no-store', redirect: 'error',
      })
      if (response.status === 429) { setPhase(locked ? 'uncertain' : 'limited'); return }
      if ([400, 403, 404, 409, 422].includes(response.status)) { setPhase('denied'); return }
      if (!response.ok || (await response.json())?.ok !== true) { setPhase('uncertain'); return }
      setWithdrawn(sent.receiptNo)
      onWithdraw(sent.receiptNo.toUpperCase())
      original.current = null
      request.clear()
      setPhase('ready')
    } catch {
      setPhase('uncertain')
    } finally {
      window.clearTimeout(timer)
      busy.current = false
    }
  }

  return <details className="mt-7 border-t pt-5 text-[14px]" style={{ borderColor: border }}>
    <summary className="cursor-pointer font-semibold">
      {en ? 'Withdraw a supplier application' : '凭回执撤回供方申请'}
    </summary>
    {withdrawn ? <div className="mt-4 space-y-3">
      <p role="status">{en ? 'Supplier application withdrawn.' : '供方申请已撤回。'}</p>
      <p className="font-mono break-all">{withdrawn}</p>
      <button type="button" className="underline" onClick={() => setWithdrawn('')}>
        {en ? 'Use another receipt' : '使用其他回执'}
      </button>
    </div> : <form method="post" className="mt-4 space-y-4" onSubmit={withdraw} autoComplete="off">
      <p>{en ? 'Applications awaiting review, under review or returned for further details may be withdrawn.'
        : '待初审、审核中或退回补充的申请可撤回。已准入的申请不可撤回。'}</p>
      <fieldset className="space-y-4 min-w-0" disabled={locked}>
        <label className="block text-[12px] font-semibold">
          {en ? 'Full supplier receipt *' : '完整供方回执编号 *'}
          <input name="receiptNo" required maxLength={100} spellCheck={false}
            className="mt-1.5 block w-full border bg-transparent px-4 py-2.5 font-mono" style={{ borderColor: border }} />
        </label>
        <label className="block text-[12px] font-semibold">
          {en ? 'Full phone number used in the application *' : '申请时填写的完整联系电话 *'}
          <input type="tel" name="phone" required maxLength={40}
            className="mt-1.5 block w-full border bg-transparent px-4 py-2.5" style={{ borderColor: border }} />
        </label>
      </fieldset>
      {phase === 'denied' && <p role="alert">{en ? 'Check the receipt, phone number and eligibility for withdrawal.'
        : '未能撤回，请核对回执、联系电话和申请状态。'}</p>}
      {phase === 'limited' && <p role="alert">{en ? 'Please wait before trying again.' : '操作过于频繁，请稍后重试。'}</p>}
      {phase === 'uncertain' && <p role="alert">{en ? 'Withdrawal is unconfirmed. Check the original request.'
        : '尚未确认是否撤回，请核对原请求。'}</p>}
      <button type="submit" disabled={phase === 'sending'} className="border px-5 py-2.5 font-semibold disabled:opacity-50"
        style={{ borderColor: border }}>
        {phase === 'sending' ? (en ? 'Submitting…' : '正在提交…')
          : phase === 'uncertain' ? (en ? 'Check original request' : '核对原请求')
            : (en ? 'Confirm withdrawal' : '确认撤回申请')}
      </button>
    </form>}
  </details>
}
