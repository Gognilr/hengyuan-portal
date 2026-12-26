import React from 'react'
import Link from 'next/link'
import { Mail, MapPin, Phone } from 'lucide-react'
import { getThemeTokens, resolveSiteHref } from '@/lib/themes'
import { LegacyMark } from './site/LegacyMark'
import { FilingArea } from './site/FooterDetails'
import { OfficialAccounts, PartnerLinks } from './site/FooterChannels'
import channelStyles from './site/FooterChannels.module.css'
import type { PublicChannels } from '@/lib/builder/channels-contract'
import styles from './SiteHeader.module.css'
import './site/shell.css'
import type { LocaleCode } from '@/lib/portal-data'

interface SiteFooterProps {
  site: any
  allSites: any[]
  lang: LocaleCode
}

export function SiteFooter({ site, lang }: SiteFooterProps) {
  const tokens = getThemeTokens(site.theme)
  const navItems: any[] = Array.isArray(site.navigation) ? site.navigation : []
  const channels: PublicChannels | undefined = site.channels

  return (
    <footer id="site-footer" tabIndex={-1}
      className={styles.footer + ' w-full border-t'}
      style={{
        backgroundColor: tokens.surfaceDarkAlt,
        borderColor: tokens.borderDark,
        color: '#E2E8F0',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 py-16 lg:px-10 lg:py-20">
        <div className={'grid grid-cols-1 gap-12 lg:grid-cols-12 ' + channelStyles.legacy}>
          {/* 品牌信息 */}
          <div className="lg:col-span-5 space-y-5">
            <div className="flex flex-wrap items-center gap-3.5">
              <LegacyMark logo={site.logo} />
              <div>
                <div className="text-[18px] font-bold text-white">{site.name}</div>
                <div className="text-[11px] uppercase tracking-[0.18em] text-slate-400">
                  {site.domain}
                </div>
              </div>
            </div>

            {site.tagline && (
              <p className="text-[14px] leading-[1.8] text-slate-300/85 max-w-md">
                {site.tagline}
              </p>
            )}

            <div className="space-y-2.5 pt-2 text-[13px] text-slate-300">
              {site.contact?.phone && (
                <div className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 shrink-0" style={{ color: tokens.accent }} />
                  <span className="tabular-nums">{site.contact.phone}</span>
                </div>
              )}
              {site.contact?.email && (
                <div className="flex items-center gap-2.5">
                  <Mail className="h-4 w-4 shrink-0" style={{ color: tokens.accent }} />
                  <span>{site.contact.email}</span>
                </div>
              )}
              {site.contact?.address && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="h-4 w-4 shrink-0 mt-0.5" style={{ color: tokens.accent }} />
                  <span>{site.contact.address}</span>
                </div>
              )}
            </div>
          </div>

          {/* 快捷导航 */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-8">
            {navItems.length > 0 && <div>
              <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400 mb-4">
                {lang === 'en' ? 'Navigation' : '站内导航'}
              </div>
              <ul className="space-y-3 text-[14px]">
                {navItems.map((item, idx) => (
                  <li key={idx}>
                    <Link
                      href={resolveSiteHref(site.slug, item.href, lang)}
                      className="text-slate-300 hover:text-white transition-colors"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>}

            {(site.enabledModules?.investorRelations === true ||
              ['prices','downloads','certificates','suppliers','selfService'].some(key => site.enabledModules?.[key] !== false)) && <div>
              <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400 mb-4">
                {lang === 'en' ? 'Enterprise Modules' : '商务、合规与自助通道'}
              </div>
              <ul className="space-y-2.5 text-[14px]">
                {site.enabledModules?.prices !== false && (
                  <li>
                    <Link
                      href={resolveSiteHref(site.slug, '/products#pricing', lang)}
                      className="text-slate-300 hover:text-white transition-colors"
                    >
                      {lang === 'en' ? 'Reference Pricing' : '参考报价与走势'}
                    </Link>
                  </li>
                )}
                {site.enabledModules?.downloads !== false && (
                  <li>
                    <Link
                      href={resolveSiteHref(site.slug, '/downloads', lang)}
                      className="text-slate-300 hover:text-white transition-colors"
                    >
                      {lang === 'en' ? 'Download Center' : '资料下载中心（TDS/MSDS）'}
                    </Link>
                  </li>
                )}
                {site.enabledModules?.certificates !== false && (
                  <li>
                    <Link
                      href={resolveSiteHref(site.slug, '/certificates', lang)}
                      className="text-slate-300 hover:text-white transition-colors"
                    >
                      {lang === 'en' ? 'Certificates & Patents' : '资质证书与专利库'}
                    </Link>
                  </li>
                )}
                {site.enabledModules?.suppliers !== false && (
                  <li>
                    <Link
                      href={resolveSiteHref(site.slug, '/suppliers', lang)}
                      className="text-slate-300 hover:text-white transition-colors"
                    >
                      {site.enabledModules?.inquiries === false
                        ? (lang === 'en' ? 'Supplier Registration' : '供应商准入')
                        : (lang === 'en' ? 'Suppliers & Integrity' : '阳光供应链与廉洁举报')}
                    </Link>
                  </li>
                )}
                {site.enabledModules?.selfService !== false && (
                  <li>
                    <Link
                      href={resolveSiteHref(site.slug, '/support', lang)}
                      className="text-slate-300 hover:text-white transition-colors"
                    >
                      {lang === 'en' ? 'Tracking & FAQ' : '回执进度查询与 FAQ'}
                    </Link>
                  </li>
                )}
                {site.enabledModules?.investorRelations === true && (
                  <li>
                    <Link
                      href={resolveSiteHref(site.slug, '/ir', lang)}
                      className="text-slate-300 hover:text-white transition-colors"
                    >
                      {lang === 'en' ? 'Investor Relations' : '投资者关系与公司治理'}
                    </Link>
                  </li>
                )}
              </ul>
            </div>}
          </div>
          {!!channels?.footer.length && <OfficialAccounts lang={lang} accounts={channels.footer} placement="footer" />}
        </div>
        {!!channels?.groups.length && <PartnerLinks lang={lang} groups={channels.groups} brand={site.identity?.key} />}
        {site.footer?.copyright?.trim() && (
          <p className="mt-14 border-t border-white/15 pt-7 text-center text-base text-slate-300">
            {site.footer.copyright}
          </p>
        )}
        <FilingArea lang={lang} registration={site.registration} filingPending={site.filingPending} />
      </div>
    </footer>
  )
}
