import {OriginalDownload} from '@/components/OriginalDownload'
import { bulletinPolicy, bulletinWindow, corrections } from '@/lib/site/bulletins'
import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import { Building2, FileText, Globe2, ShieldCheck } from 'lucide-react'
import {
  formatDateStr,
  getSiteBySlug,
  getSiteIrReports,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens } from '@/lib/themes'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { modulePresentation } from '@/lib/design/module-presentation'
import { SubpageHero } from '@/components/SubpageHero'

export const dynamic = 'force-dynamic'

const IR_CATS: Record<string, { zh: string; en: string }> = {
  periodic: { zh: '定期报告', en: 'Periodic Report' },
  governance: { zh: '公司治理制度', en: 'Corporate Governance' },
  hrc_filing: { zh: '海外 HRC 上市公告', en: 'HRC Bursa Filing' },
  esg: { zh: 'ESG 报告', en: 'ESG Report' },
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const site = await getSiteBySlug(slug, lang)
  if (!site?.enabledModules.investorRelations) return hiddenMetadata(lang)
  return siteMetadata(site,sp,'/ir',{
    title:
      lang === 'en'
        ? `Investor Relations & Governance | ${site.shortName}`
        : `投资者关系与公司治理 | ${site.shortName}`,
  })
}

export default async function SiteIrPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string }>
}) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const site = await getSiteBySlug(slug, lang)

  // 严格遵守按站模块开关：仅开启 investorRelations === true 的公司站点可访问！
  if (!site || site.enabledModules?.investorRelations !== true) notFound()

  const presentation = modulePresentation(site)
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const reports = await getSiteIrReports(site.id, lang)

  return (
    <PublicModuleFrame site={site} lang={lang} path="/ir"
      publicHeading={{ title: lang === 'en' ? 'Investor relations' : '投资者关系' }}
      legacyHero={
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={lang === 'en' ? 'INVESTOR RELATIONS & CORPORATE GOVERNANCE' : '投资者关系与现代化公司治理'}
          title={
            lang === 'en'
              ? `${site.shortName} Governance & Listed Platform`
              : `${site.shortName}公司治理与海外上市平台`
          }
          summary={
            lang === 'en'
              ? 'Transparent state-controlled governance architecture alongside Bursa Malaysia-listed Hengyuan Refining Company Berhad (HRC · 4324).'
              : '规范履行大型国有控股企业现代化董事会治理机制，同步公开控股马来西亚吉隆坡主板上市炼油平台（HRC · 股票代码 4324）定期报告与重大治理文件。'
          }
          imageUrl="/images/hero-group-hq.jpg"
          breadcrumbs={[{ label: lang === 'en' ? 'Investor Relations' : '投资者关系与治理' }]}
        />
      }>

        {/* 上市平台与治理概览栏 */}
        {site.designVersion !== 'v1' && <section
          className="py-16 border-b"
          style={{
            backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
            borderColor: borderCol,
          }}
        >
          <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
            <div
              className="grid grid-cols-1 md:grid-cols-3 border-t border-l"
              style={{ borderColor: borderCol }}
            >
              <div
                className="border-r border-b p-8"
                style={{
                  borderColor: borderCol,
                  backgroundColor: isDark ? '#080D17' : '#FFFFFF',
                }}
              >
                <Globe2 className="h-5 w-5 mb-4" style={{ color: tokens.accent }} />
                <div className="text-[11px] font-mono uppercase tracking-widest" style={{ color: mutedText }}>
                  BURSA MALAYSIA MAIN MARKET
                </div>
                <div className="mt-2 text-[22px] font-bold">
                  {lang === 'en' ? 'Hengyuan Refining (4324)' : '马来西亚恒源炼油 HRC'}
                </div>
                <p className="mt-2 text-[13px] leading-relaxed" style={{ color: mutedText }}>
                  {lang === 'en'
                    ? '51.02% majority-owned subsidiary listed on Bursa Malaysia since 1962, located in Port Dickson.'
                    : '山东恒源石化持股 51.02%，1962 年吉隆坡主板上市（代码 4324），马来西亚第二大炼厂。'}
                </p>
              </div>

              <div
                className="border-r border-b p-8"
                style={{
                  borderColor: borderCol,
                  backgroundColor: isDark ? '#080D17' : '#FFFFFF',
                }}
              >
                <Building2 className="h-5 w-5 mb-4" style={{ color: tokens.accent }} />
                <div className="text-[11px] font-mono uppercase tracking-widest" style={{ color: mutedText }}>
                  BOARD & AUDIT GOVERNANCE
                </div>
                <div className="mt-2 text-[22px] font-bold">
                  {lang === 'en' ? 'State-Controlled Governance' : '三会一层现代化治理'}
                </div>
                <p className="mt-2 text-[13px] leading-relaxed" style={{ color: mutedText }}>
                  {lang === 'en'
                    ? 'Independent audit committee, statutory financial disclosures, and compliant state-owned asset stewardship.'
                    : '严格落实党委会、董事会、监事会及审计内控机制，保障国有资产保值增值与合规透明运作。'}
                </p>
              </div>

              <div
                className="border-r border-b p-8"
                style={{
                  borderColor: borderCol,
                  backgroundColor: isDark ? '#080D17' : '#FFFFFF',
                }}
              >
                <ShieldCheck className="h-5 w-5 mb-4" style={{ color: tokens.accent }} />
                <div className="text-[11px] font-mono uppercase tracking-widest" style={{ color: mutedText }}>
                  IR & SHAREHOLDER DESK
                </div>
                <div className="mt-2 text-[22px] font-bold font-mono tabular-nums">
                  0534-4233715
                </div>
                <p className="mt-2 text-[13px] leading-relaxed" style={{ color: mutedText }}>
                  {lang === 'en'
                    ? 'Headquarters Board Office · No.67 Hongtan Street, Linzi Town, Linyi, Shandong.'
                    : '董事会办公室与资本联络 · 临邑县林子镇红坛大街 67 号 · 传真 0534-4225918。'}
                </p>
              </div>
            </div>
          </div>
        </section>}

        {/* 定期报告与治理文件列表 */}
        <section className="py-16 lg:py-24">
          <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
            <h2 className="text-[28px] lg:text-[34px] font-bold mb-8">
              {lang === 'en' ? 'Periodic Reports & Governance Filings' : '定期报告、公司治理与重大公告'}
            </h2>

            {site.designVersion === 'v1' && !reports.length && <p>
              {lang === 'en' ? 'No reports are available in this language.' : '当前语言暂无可查报告。'}
            </p>}
            <div className="divide-y border-t border-b" style={{ borderColor: borderCol }}>
              {reports.map((rep) => {
                const policy = bulletinPolicy(rep.bulletin)
                const window = bulletinWindow(rep,lang)
                if (!window) return null
                const {original,updates} = corrections(rep,reports)
                const cat = site.designVersion === 'v1' && rep.category === 'hrc_filing'
                  ? { zh: '交易所公告', en: 'Exchange filing' } : IR_CATS[rep.category] || IR_CATS.periodic
                return (
                  <div
                    key={rep.id}
                    id={'report-' + rep.id}
                    style={{ borderColor: borderCol }}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-5 py-6 items-center hover:bg-[#0052D9]/5 px-2 lg:px-4"
                  >
                    <div className="lg:col-span-3 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="px-2.5 py-0.5 text-[11px] font-semibold text-white"
                          style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
                        >
                          {window.archived ? (lang === 'en' ? 'Archived' : '已归档') : lang === 'en' ? cat.en : cat.zh}
                        </span>
                        <span className="font-mono text-[11px]" style={{ color: mutedText }}>
                          {rep.reportCode}
                        </span>
                      </div>
                      <div className="font-mono text-[12px] tabular-nums" style={{ color: mutedText }}>
                        {formatDateStr(rep.publishedAt, lang)}
                      </div>
                    </div>

                    <div className="lg:col-span-7">
                      <div className="flex items-start gap-3">
                        <FileText
                          className="h-5 w-5 shrink-0 mt-0.5"
                          style={{ color: isDark ? tokens.accent : tokens.primary }}
                        />
                        <div>
                          <h3 className="text-[17px] font-bold">{rep.title}</h3>
                          {!window.archived && rep.summary && (
                            <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: mutedText }}>
                              {rep.summary}
                            </p>
                          )}
                          {!window.archived && policy?.correction && (
                            <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: mutedText }}>
                              {lang === 'en' ? 'Correction: ' : '更正说明：'}{policy.correction}
                            </p>
                          )}
                          {original && <a className="mt-1.5 block text-[13px] underline" href={'#report-' + original.id}>
                            {lang === 'en' ? 'Original: ' : '原文：'}{original.title}
                          </a>}
                          {updates.map(update => <a key={update.id} className="mt-1.5 block text-[13px] underline"
                            href={'#report-' + update.id}>{lang === 'en' ? 'Correction: ' : '更正公告：'}{update.title}</a>)}
                          {!window.archived && rep.exchangeTag && (
                            <div
                              className="mt-2 font-mono text-[11px] font-semibold"
                              style={{ color: tokens.accent }}
                            >
                              {rep.exchangeTag}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {site.enabledModules.downloads && window.files && (!policy || rep.originalApproval) &&
                    <div className="lg:col-span-2 flex lg:justify-end">
                      <OriginalDownload row={rep} endpoint={`/api/ir-pdf/${rep.id}`} siteSlug={site.slug} lang={lang}
                        version={policy?.revision} />
                    </div>}
                  </div>
                )
              })}
            </div>
          </div>
        </section>
    </PublicModuleFrame>
  )
}
