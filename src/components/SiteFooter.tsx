import React from 'react'
import Link from 'next/link'
import { ArrowUpRight, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react'
import { getThemeTokens, resolveSiteHref } from '@/lib/themes'
import type { LocaleCode } from '@/lib/portal-data'

interface SiteFooterProps {
  site: any
  allSites: any[]
  lang: LocaleCode
}

export function SiteFooter({ site, allSites, lang }: SiteFooterProps) {
  const tokens = getThemeTokens(site.theme)
  const navItems: any[] = Array.isArray(site.navigation) ? site.navigation : []

  return (
    <footer
      className="w-full border-t"
      style={{
        backgroundColor: tokens.surfaceDarkAlt,
        borderColor: tokens.borderDark,
        color: '#E2E8F0',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 py-16 lg:px-10 lg:py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* 品牌信息 */}
          <div className="lg:col-span-4 space-y-5">
            <div className="flex items-center gap-3.5">
              <div
                className="flex h-11 w-11 items-center justify-center text-sm font-bold tracking-widest text-white"
                style={{
                  background: `linear-gradient(135deg, ${tokens.primary} 0%, ${tokens.accent} 150%)`,
                }}
              >
                {site.logoMonogram || 'HY'}
              </div>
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
          <div className="lg:col-span-4 grid grid-cols-2 gap-8">
            <div>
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
            </div>

            <div>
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
            </div>
          </div>

          {/* 集团成员企业网站矩阵 */}
          {allSites.length > 0 && <div className="lg:col-span-4">
            <div className="text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400 mb-4">
              {lang === 'en' ? 'Hengyuan Group Portals' : '恒源集团成员官网矩阵'}
            </div>
            <div className="space-y-2.5">
              {allSites.map((s) => (
                <Link
                  key={s.slug}
                  href={`/sites/${s.slug}${lang === 'en' && s.bilingual === true ? '?lang=en' : ''}`}
                  hrefLang={lang==='en' && s.bilingual===true ? 'en' : 'zh-CN'}
                  className="group flex items-center justify-between border border-white/10 bg-white/[0.03] px-4 py-3 transition-colors hover:border-white/30 hover:bg-white/[0.07]"
                >
                  <div>
                    <div className="text-[14px] font-semibold text-white">{s.shortName}{lang==='en' && s.bilingual!==true && <span lang="zh-CN"> · 中文</span>}</div>
                    <div className="text-[12px] text-slate-400">{s.industrySector || s.domain}</div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-white transition-colors" />
                </Link>
              ))}
            </div>
          </div>}
        </div>

        {/* 底部备案与后台入口 */}
        <div className="mt-14 flex flex-col gap-4 border-t border-white/12 pt-7 text-[12px] text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span>{site.footer?.copyright || `© 2026 ${site.name}`}</span>
            {site.footer?.icp && <span>{site.footer.icp}</span>}
            {site.footer?.policeRecord && <span>{site.footer.policeRecord}</span>}
          </div>
          <div className="flex items-center gap-5">
            <Link href="/" className="hover:text-white transition-colors">
              {lang === 'en' ? 'Platform Overview' : '多站平台总览'}
            </Link>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{lang === 'en' ? 'CMS Admin' : '统一管理后台'}</span>
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
