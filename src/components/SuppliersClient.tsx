'use client'

import React, { useRef, useState } from 'react'
import { Building2, CheckCircle2 } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import { useIntakeRequest } from '@/lib/useIntakeFetch'
import type { ModulePresentation } from '@/lib/design/module-presentation'
import type { LocaleCode } from '@/lib/format'
import type { VisitorIntake } from '@/lib/site/intake'
import { IntakeClosed, usePublicSubmission } from './IntakeFeedback'
import { ApplicationStatus, IntakeApplication, type ApplicationSite } from './IntakeApplication'

type SuppliersProps = {
  site: ApplicationSite
  lang: LocaleCode
  presentation?: ModulePresentation
  otherChannels?: React.ReactNode
  intake: VisitorIntake | null
}

export function SuppliersClient({ site, lang, presentation, otherChannels, intake }: SuppliersProps) {
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const [withdrawnReceipts, setWithdrawnReceipts] = useState<ReadonlySet<string>>(() => new Set())

  return (
    <section
      className="py-16 lg:py-24"
      style={{
        backgroundColor: isDark ? tokens.surfaceDark : '#FFFFFF',
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* 左栏：供应商注册入库申请 */}
          <div className={otherChannels ? "lg:col-span-7" : "lg:col-span-12"}>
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

          {otherChannels && <div className="lg:col-span-5">{otherChannels}</div>}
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
      if (/^(?:CS|JB|TS)-/i.test(receiptNo)) { setPhase('denied'); return }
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
