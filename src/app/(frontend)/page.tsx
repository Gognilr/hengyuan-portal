import React from 'react'
import overview from './overview.module.css'
import Link from 'next/link'
import {
  ArrowRight,
  ArrowUpRight,
  Globe,
  Layers,
  ShieldCheck,
  Sliders,
  Sparkles,
} from 'lucide-react'
import { getAllSites, parseLocale } from '@/lib/portal-data'
import { getThemeTokens } from '@/lib/themes'

export const dynamic = 'force-dynamic'

export default async function PlatformOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>
}) {
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const sites = await getAllSites(lang)

  return (
    <div className="min-h-screen bg-[#080D17] text-white">
      {/* 顶部透明极简集团控制条 */}
      <header className={overview.header + ' fixed inset-x-0 top-0 z-50 border-b border-white/12 bg-[#080D17]/80 backdrop-blur-md'}>
        <div className={overview.bar + ' mx-auto flex h-20 max-w-[1440px] items-center justify-between px-6 lg:px-10'}>
          <Link href="/" className={overview.brand + ' flex items-center gap-3.5'}>
            <div className="flex h-10 w-10 items-center justify-center bg-gradient-to-br from-[#0B2D5B] to-[#0052D9] text-sm font-bold tracking-widest text-white">
              HY
            </div>
            <div>
              <div className="text-[17px] font-bold tracking-wide text-white">
                {lang === 'en' ? 'Hengyuan Multi-Site Portal' : '恒源多站门户平台'}
              </div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-slate-400">
                ENTERPRISE DIGITAL CLUSTER · V2
              </div>
            </div>
          </Link>

          <div className={overview.nav + ' flex items-center gap-3'}>
            <Link
              href={lang === 'zh' ? '/?lang=en' : '/'}
              className="inline-flex h-9 items-center gap-1.5 border border-white/20 px-3.5 text-[12px] font-semibold tracking-wider text-white/90 hover:border-white"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{lang === 'zh' ? 'EN' : '中文'}</span>
            </Link>
            <Link
              href="/admin"
              className="inline-flex h-9 items-center gap-2 bg-[#0052D9] px-5 text-[12px] font-semibold tracking-wider text-white transition-colors hover:bg-[#003CAB]"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{lang === 'en' ? 'Unified CMS Admin' : '进入统一总控后台'}</span>
            </Link>
          </div>
        </div>
      </header>

      {/* 全幅首屏：工业能源集团数字化门户总览 */}
      <section className="relative min-h-[82vh] w-full overflow-hidden flex items-end pt-28 pb-20">
        <img
          src="/images/hero-group-energy.jpg"
          alt="Hengyuan Industrial Group Complex"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(100deg, rgba(8,13,23,0.94) 0%, rgba(11,45,91,0.78) 52%, rgba(8,13,23,0.52) 100%)',
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#080D17] to-transparent" />

        <div className="relative z-10 mx-auto w-full max-w-[1440px] px-6 lg:px-10">
          <div className="max-w-4xl">
            <div className="flex items-center gap-3 mb-6">
              <span className="h-[2px] w-10 bg-[#B8893A]" />
              <span className="text-[12px] font-semibold uppercase tracking-[0.24em] text-slate-200">
                PAYLOAD CMS 3 · NEXT.JS 15 · MULTI-TENANT INDUSTRIAL PLATFORM
              </span>
            </div>

            <h1 className="text-[40px] sm:text-[52px] lg:text-[62px] font-bold leading-[1.14] tracking-tight text-white">
              {lang === 'en' ? (
                <>
                  One Enterprise Platform.
                  <br />
                  Distinct Flagship Industrial Portals.
                </>
              ) : (
                <>
                  一套统一企业级中台
                  <br />
                  驱动集团与多家实业官网独立绽放
                </>
              )}
            </h1>

            <p className="mt-6 max-w-2xl text-[16px] lg:text-[17px] leading-[1.8] text-slate-200/90">
              {lang === 'en'
                ? 'Zero-code multi-site creation, three bespoke industrial visual themes, bilingual localization, multi-grade technical spec matrices, centralized procurement & lead tracking — unified in a single enterprise control plane.'
                : '彻底对标国内针状焦与能源化工头部大厂设计标准，沉淀三套高质感工业主题皮肤，实现零代码新建公司官网、可视化拖拽编排、多租户权限隔离、中英双语与实时分屏预览。'}
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <a
                href="#sites-matrix"
                className="inline-flex items-center gap-2.5 bg-[#0052D9] px-7 py-4 text-[14px] font-semibold tracking-wider text-white hover:bg-[#003CAB] transition-colors"
              >
                <span>{lang === 'en' ? 'Explore Live Company Portals' : '体验 3 家示范公司官网'}</span>
                <ArrowRight className="h-4 w-4" />
              </a>
              <Link
                href="/admin"
                className="inline-flex items-center gap-2.5 border border-white/35 bg-white/8 px-7 py-4 text-[14px] font-semibold tracking-wider text-white backdrop-blur-sm hover:border-white hover:bg-white/15 transition-colors"
              >
                <span>{lang === 'en' ? 'Open Admin Dashboard' : '登录统一总控后台 /admin'}</span>
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 三家示范公司高清画报式入口矩阵 */}
      <section id="sites-matrix" className="py-24 lg:py-28 border-t border-white/10">
        <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14">
            <div>
              <div className="flex items-center gap-3 mb-3.5">
                <span className="h-[2px] w-8 bg-[#0052D9]" />
                <span className="text-[12px] font-semibold uppercase tracking-[0.22em] text-slate-400">
                  {lang === 'en' ? 'LIVE DEPLOYED PORTALS' : '已上线独立示范官网矩阵'}
                </span>
              </div>
              <h2 className="text-[32px] lg:text-[42px] font-bold tracking-tight text-white">
                {lang === 'en'
                  ? 'Three Flagship Companies, Three Bespoke Themes'
                  : '三家核心公司 · 三套独立大厂皮肤'}
              </h2>
            </div>
            <p className="max-w-xl text-[15px] leading-[1.75] text-slate-400">
              {lang === 'en'
                ? 'Each subsidiary runs on its own visual identity, navigation hierarchy, product matrix, pricing archive, and tenant-isolated CRM.'
                : '每家公司均可在后台独立配置主题皮肤、二级下拉导航、页面积木与启停模块，新建子公司时可零代码一键复用。'}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 border-t border-l border-white/12">
            {sites.map((site, idx) => {
              const tokens = getThemeTokens(site.theme)
              const siteHref = `/sites/${site.slug}${lang === 'en' ? '?lang=en' : ''}`

              return (
                <article
                  key={site.id}
                  className="group flex flex-col border-r border-b border-white/12 bg-[#0C1322] transition-colors hover:bg-[#101A2F]"
                >
                  {/* 16:9 真实工业摄影大片 */}
                  <Link
                    href={siteHref}
                    className="relative aspect-[16/10] w-full overflow-hidden bg-slate-950 block"
                  >
                    <img
                      src={site.coverImageUrl || '/images/hero-carbon-night.jpg'}
                      alt={site.name}
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#080D17] via-[#080D17]/30 to-transparent" />
                    <div className="absolute left-6 top-5 right-6 flex items-center justify-between">
                      <span className="font-mono text-[12px] font-bold tracking-widest text-white/80">
                        0{idx + 1}
                      </span>
                      <span
                        className="px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white"
                        style={{ backgroundColor: tokens.primary }}
                      >
                        {lang === 'en' ? tokens.labelEn : tokens.labelZh}
                      </span>
                    </div>
                    <div className="absolute left-6 bottom-5 right-6 flex items-center gap-3">
                      <div
                        className="flex h-10 w-10 items-center justify-center text-xs font-bold tracking-widest text-white shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${tokens.primary} 0%, ${tokens.accent} 150%)`,
                        }}
                      >
                        {site.logoMonogram || 'HY'}
                      </div>
                      <div>
                        <div className="text-[20px] font-bold text-white leading-tight">
                          {site.shortName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-300 mt-0.5">
                          {site.domain}
                        </div>
                      </div>
                    </div>
                  </Link>

                  <div className="flex flex-1 flex-col p-7 lg:p-8">
                    <div
                      className="text-[12px] font-semibold tracking-wider mb-3"
                      style={{ color: tokens.accent }}
                    >
                      {site.industrySector}
                    </div>
                    <h3 className="text-[18px] font-bold text-white leading-snug">{site.name}</h3>
                    <p className="mt-3 text-[14px] leading-[1.8] text-slate-400 flex-1">
                      {site.overview || site.tagline}
                    </p>

                    {/* 快捷直达入口 */}
                    <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap gap-2 text-[12px]">
                      <Link
                        href={`/sites/${site.slug}/products${lang === 'en' ? '?lang=en' : ''}`}
                        className="border border-white/15 px-3 py-1 text-slate-300 hover:border-white hover:text-white transition-colors"
                      >
                        {lang === 'en' ? 'Products & Specs' : '产品牌号矩阵'}
                      </Link>
                      <Link
                        href={`/sites/${site.slug}/news${lang === 'en' ? '?lang=en' : ''}`}
                        className="border border-white/15 px-3 py-1 text-slate-300 hover:border-white hover:text-white transition-colors"
                      >
                        {lang === 'en' ? 'News & Tenders' : '新闻与招采'}
                      </Link>
                      <Link
                        href={`/sites/${site.slug}/careers${lang === 'en' ? '?lang=en' : ''}`}
                        className="border border-white/15 px-3 py-1 text-slate-300 hover:border-white hover:text-white transition-colors"
                      >
                        {lang === 'en' ? 'Careers' : '人才招聘'}
                      </Link>
                    </div>

                    <div className={overview.cardActions + ' mt-6 flex items-center justify-between gap-4'}>
                      <Link
                        href={siteHref}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-[13px] font-semibold tracking-wider text-white transition-all hover:brightness-110"
                        style={{ backgroundColor: tokens.primary }}
                      >
                        <span>{lang === 'en' ? 'Visit Official Site' : '进入独立官网'}</span>
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                      <Link
                        href={`/admin/collections/sites/${site.id}`}
                        className="inline-flex items-center justify-center border border-white/20 px-4 py-3 text-[12px] font-semibold text-slate-300 hover:border-white hover:text-white transition-colors"
                      >
                        {lang === 'en' ? 'Configure' : '后台配置'}
                      </Link>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      {/* 平台四大企业级核心能力 */}
      <section className="py-20 lg:py-24 bg-[#0B1220] border-t border-white/10">
        <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border-t border-l border-white/12">
            {[
              {
                icon: Layers,
                title: lang === 'en' ? 'Zero-Code Site Creation' : '零代码新建公司官网',
                desc:
                  lang === 'en'
                    ? 'Launch new subsidiaries directly from /admin with reusable themes, modular blocks, and custom subpages.'
                    : '在统一后台一键新建公司、套用三套大厂皮肤、自由编排首页及关于/研发/ESG 等任意子页。',
              },
              {
                icon: ShieldCheck,
                title: lang === 'en' ? 'Multi-Tenant RBAC' : '多租户细粒度权限隔离',
                desc:
                  lang === 'en'
                    ? 'Super admins oversee all portals while subsidiary admins and editors only access their assigned companies.'
                    : '平台超管统管全局；子公司管理员与编辑绑定所属站点，登录后严格隔离可见数据与线索。',
              },
              {
                icon: Sliders,
                title: lang === 'en' ? 'Drafts, Versions & Live Preview' : '草稿审核、回滚与实时预览',
                desc:
                  lang === 'en'
                    ? 'Native draft publishing workflow, revision history rollback, and split-screen live preview.'
                    : '内置草稿审核发布、历史版本回滚与分屏实时预览，后台改版或换肤即刻所见即所得。',
              },
              {
                icon: Sparkles,
                title: lang === 'en' ? 'Bilingual & Industrial B2B Suite' : '原生中英双语与工业 B2B 套件',
                desc:
                  lang === 'en'
                    ? 'Multi-grade spec comparison matrices, PDF TDS generation, expiring prices, tender links & receipt CRM.'
                    : '多牌号参数对比矩阵、TDS/招采 PDF 下载、报价过期自动归档、招采中标互链与回执号线索池。',
              },
            ].map((feat, i) => {
              const Icon = feat.icon
              return (
                <div key={i} className="border-r border-b border-white/12 p-8">
                  <Icon className="h-6 w-6 text-[#38BDF8] mb-5" />
                  <h3 className="text-[18px] font-bold text-white">{feat.title}</h3>
                  <p className="mt-3 text-[14px] leading-[1.8] text-slate-400">{feat.desc}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 py-10 text-center text-[12px] text-slate-500">
        <div className="mx-auto max-w-[1440px] px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <span>© 2026 恒源多站门户平台 v2 · Payload CMS 3 + Next.js 15 + Tailwind CSS v4</span>
          <div className="flex items-center gap-6">
            <Link href="/sitemap.xml" className="hover:text-slate-300">
              Sitemap XML
            </Link>
            <Link href="/admin" className="text-[#38BDF8] font-semibold hover:underline">
              /admin 统一管理后台
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
