import '@/components/site/portal.css'
import { RuilaiMap } from '@/components/site/ruilai-d/Navigation'
import { SiteIndex } from '@/components/site/carbon-d/Navigation'
import { PortalFrame, PortalPage } from '@/components/site/PortalPage'
import { PageFootage } from '@/components/site/PageFootage'
import { enterpriseContent } from '@/components/site/Enterprise'
import { getPublicSitePage } from '@/lib/site/queries'
import { portalPresentation } from '@/lib/site/portal-presentation'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import { signedPage } from '@/lib/site/signed-preview'
import { usesComparison } from '@/lib/builder/legacy'
import React from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import SiteMissing, { missingResponse } from './not-found'
import type { Metadata } from 'next'
import { ArrowRight, ArrowUpRight, Calendar, Clock, FileText } from 'lucide-react'
import {
  formatDateStr,
  siteSwitches, getAllSites,
  getSiteBySlug,
  getSitePage,
  getSitePosts,
  getSitePrices,
  getSiteProducts,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens, heroImage, resolveSiteHref } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { MaterialHome } from '@/components/pilot/MaterialHome'
import { BlockRenderer } from '@/components/BlockRenderer'
import { PriceTrendChart } from '@/components/IndustrialCharts'
import { priceTerms, quotedAmount } from '@/lib/trust/quotes'
import { homepageContactBlocks } from '@/lib/homepage-contact'
import { SiteFooter } from '@/components/SiteFooter'
import { LivePreviewListener } from '@/components/LivePreviewListener'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string; preview?: string; tab?:string; view?:string }>
}): Promise<Metadata> {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const preview = sp.preview
  if (preview !== undefined) return hiddenMetadata(lang,'页面预览')
  const site = await getSiteBySlug(slug, lang, preview, 'home')
  if (!site) return hiddenMetadata(lang)
  const homePage = await getSitePage(site.id, 'home', lang, preview, slug, true)
  return siteMetadata(site,sp,'',{seo:homePage?.seo,updatedAt:homePage?.updatedAt})
}

export default async function SiteHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string; preview?: string; tab?:string; view?:string }>
}) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const preview = sp.preview

  if (await missingResponse()) return <SiteMissing/>
  if (preview !== undefined) {
    if (!preview || sp.lang !== lang) notFound()
    const signed = await signedPage(preview,{site:slug,page:'home',lang,scene:sp.view})
    if (!signed) notFound()
    if (!signed.legacy) return <div data-preview-candidate={signed.value.candidateId} style={{display:'contents'}}>
      <LivePreviewListener enabled /><PortalPage {...signed.value.props}
        ruilaiData={signed.value.scene ? {view:signed.value.scene} : undefined}/>
    </div>
  }

  const site = await getSiteBySlug(slug, lang, preview, 'home')

  if (!site) notFound()

  if (site.designVersion === 'v1') {
    if (preview) notFound()
    const props = await getPublicSitePage(slug, 'home', lang)
    if (!props) notFound()
    const presentation = portalPresentation(props.site, props.page)
    if (!presentation) notFound()
    if (presentation.sitemap && !props.page.state && sp.tab==='sitemap') {
      const alternate = props.site.alternate
      return <PortalFrame site={{...props.site,alternate:alternate && {...alternate,
        href:alternate.href+(alternate.href.includes('?')?'&':'?')+'tab=sitemap'}}} lang={lang}>
        {presentation.sitemap === 'applications' ? <RuilaiMap site={props.site} lang={lang}/> : <SiteIndex site={props.site} lang={lang}/>}
      </PortalFrame>
    }
    const enterprise = props.page.group ? undefined :
      await enterpriseContent({siteId:site.id,pageId:props.publicPageId,locale:lang,supplement:props.page.enterpriseSupplement})
    return <div data-public-page={props.publicPageId} data-public-language={lang}
      data-public-version={props.publicVersion} style={{display:'contents'}}>
      <PortalPage {...props} policy={enterprise?.policy}
        footageFor={block=><PageFootage siteId={site.id} pageId={props.publicPageId} locale={lang} block={block}/>}>
        {enterprise?.content}
        {!props.page.positionsFootage && <PageFootage siteId={site.id} pageId={props.publicPageId} locale={lang} />}
      </PortalPage>
    </div>
  }
  const allSites = await getAllSites(lang)
  const homePage = await getSitePage(site.id, 'home', lang, preview, slug)
  const tokens = getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const mods = site.enabledModules || {}

  const [contactPage, productsData, pricesData, newsPosts, tenderPosts] = await Promise.all([
    getSitePage(site.id, 'contact', lang, undefined, slug),
    mods.products && (usesComparison(site) || homePage?.layout?.some((b: any) => b.blockType === 'featuredProducts' && !b.hidden)) ? getSiteProducts(site.id, lang) : Promise.resolve({ categories: [], products: [] }),
    mods.prices !== false ? getSitePrices(site.id, lang) : Promise.resolve({ active: [], archived: [] }),
    mods.news ? getSitePosts(site.id, lang, 3, 'news') : [],
    mods.procurement ? getSitePosts(site.id, lang, 3, 'procurement') : [],
  ])

  const contactLabel = lang === 'en' ? 'Contact us' : '联系我们'
  const contactHref = contactPage ? '/contact' : '#inquiry'
  const layoutBlocks = homepageContactBlocks(homePage?.layout || [], contactHref, contactLabel)
  const opening = layoutBlocks[0]
  const imageLead = opening ? opening.blockType === 'heroSlider' && Array.isArray(opening.slides) && !!heroImage(opening.slides[0]) :
    !!site.coverImageUrl

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: tokens.pageBg,
        color: tokens.pageText,
      }}
    >
      <LivePreviewListener enabled={Boolean(preview)} />
      <SiteHeader site={site} allSites={siteSwitches(site, allSites)} lang={lang} overlayHero={usesComparison(site) && mods.products !== false ? false : imageLead} />

      <main>
        {usesComparison(site) && mods.products !== false ? (
          <>
            <MaterialHome site={site} lang={lang} products={productsData.products} />
            <BlockRenderer blocks={layoutBlocks.filter((b:any)=>b.blockType!=='heroSlider')} site={site} products={productsData.products} lang={lang}/>
          </>
        ) : layoutBlocks.length > 0 ? (
          <BlockRenderer
            blocks={layoutBlocks}
            site={site}
            products={productsData.products}
            lang={lang}
          />
        ) : (
          <section className="relative h-[85vh] min-h-[600px] flex items-end bg-[#080D17] text-white">
            {site.coverImageUrl && <img
              src={site.coverImageUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
            />}
            <div className="absolute inset-0 bg-gradient-to-r from-[#080D17]/90 via-[#080D17]/65 to-transparent" />
            <div className="relative z-10 mx-auto w-full max-w-[1440px] px-6 pb-20 lg:px-10">
              <div className="text-[12px] font-semibold uppercase tracking-[0.2em] text-slate-300 mb-4">
                {site.industrySector || site.domain}
              </div>
              <h1 className="text-[42px] lg:text-[56px] font-bold leading-tight max-w-3xl">
                {site.name}
              </h1>
              {site.tagline && (
                <p className="mt-5 text-[17px] text-slate-200 max-w-2xl">{site.tagline}</p>
              )}
            </div>
          </section>
        )}

        {/* 当期参考报价速览 + 高端走势折线图（与站点主视觉完全统一） */}
        {mods.prices !== false && pricesData.active.length > 0 && (
          <section
            className="w-full py-20 lg:py-24 border-b"
            style={{
              backgroundColor: isDark ? tokens.surfaceDark : tokens.surfaceLightAlt,
              borderColor: borderCol,
              color: isDark ? '#F8FAFC' : '#0F172A',
            }}
          >
            <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
                <div>
                  <div className="flex items-center gap-3 mb-3">
                    <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
                    <span
                      className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                      style={{ color: mutedText }}
                    >
                      {lang === 'en' ? 'LIVE REFERENCE PRICING' : '当期参考报价快览'}
                    </span>
                  </div>
                  <h2 className="text-[30px] lg:text-[38px] font-bold">
                    {lang === 'en' ? 'Active Benchmark Quotations' : '核心牌号挂牌参考价与走势'}
                  </h2>
                </div>
                <Link
                  href={resolveSiteHref(site.slug, '/products#pricing', lang)}
                  className="inline-flex items-center gap-2 text-[13px] font-semibold hover:underline"
                  style={{ color: isDark ? tokens.accent : tokens.primary }}
                >
                  <span>
                    {lang === 'en'
                      ? 'View All Quotations & Expired Archive'
                      : '查看全部报价与历史归档'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>

              <PriceTrendChart prices={[...pricesData.active,...pricesData.archived]} theme={site.theme} lang={lang} />

              <div
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border-t border-l"
                style={{
                  borderColor: borderCol,
                  backgroundColor: isDark ? tokens.surfaceDarkAlt : '#FFFFFF',
                }}
              >
                {pricesData.active.slice(0, 4).map((pr) => (
                  <div
                    key={pr.id}
                    className="flex flex-col justify-between border-r border-b p-7"
                    style={{ borderColor: borderCol }}
                  >
                    <div>
                      <div
                        className="flex items-center justify-between gap-2 text-[11px] font-mono"
                        style={{ color: mutedText }}
                      >
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {lang === 'en' ? 'Valid' : '有效期至'} {formatDateStr(pr.validUntil, lang)}
                        </span>
                        <span className="font-bold">{pr.currency}</span>
                      </div>
                      <h3 className="mt-3 text-[16px] font-bold leading-snug">{[pr.gradeName,pr.formKey,pr.gradeCode].filter(Boolean).join(' · ')}</h3>
                      <div
                        className="mt-5 font-mono text-[30px] font-bold leading-none tabular-nums"
                        style={{ color: isDark ? tokens.accent : tokens.primary }}
                      >
                        {pr.currency === 'USD' ? '$' : '¥'}
                        {quotedAmount(pr.price,lang)}
                        <span className="ml-1 text-[13px] font-normal" style={{ color: mutedText }}>
                          /{pr.unitCode}
                        </span>
                      </div>
                      <div className="mt-3 text-[12px]" style={{ color: mutedText }}>
                        {priceTerms(pr)} · {pr.sourceRef}
                      </div>
                    </div>

                    <div
                      className="mt-6 pt-4 border-t flex items-center justify-between"
                      style={{ borderColor: borderCol }}
                    >
                      <span
                        className="text-[11px] truncate max-w-[170px]"
                        style={{ color: mutedText }}
                      >
                        {pr.note || ''}
                      </span>
                      <a
                        href={resolveSiteHref(site.slug, contactHref, lang)}
                        className="text-[12px] font-semibold shrink-0 hover:underline"
                        style={{ color: isDark ? tokens.accent : tokens.primary }}
                      >
                        {contactLabel} →
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 财报级双栏信息披露：新闻动态 + 招采与公示（与站点主视觉完全统一） */}
        {(mods.news !== false || mods.procurement !== false) && (newsPosts.length + tenderPosts.length) > 0 && (
          <section
            className="w-full py-24 lg:py-28 border-b"
            style={{
              backgroundColor: isDark ? tokens.surfaceDarkAlt : '#FFFFFF',
              borderColor: borderCol,
              color: isDark ? '#F8FAFC' : '#0F172A',
            }}
          >
            <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14">
                <div>
                  <div className="flex items-center gap-3 mb-3.5">
                    <span
                      className="h-[2px] w-8"
                      style={{ backgroundColor: isDark ? tokens.accent : tokens.primary }}
                    />
                    <span
                      className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                      style={{ color: mutedText }}
                    >
                      {lang === 'en'
                        ? 'NEWSROOM & OFFICIAL DISCLOSURES'
                        : '企业动态 · 招采公告 · 信息披露'}
                    </span>
                  </div>
                  <h2 className="text-[32px] lg:text-[42px] font-bold">
                    {lang === 'en'
                      ? 'Latest News & Official Announcements'
                      : '最新动态与公开披露'}
                  </h2>
                </div>
                <Link
                  href={resolveSiteHref(site.slug, '/news', lang)}
                  className="inline-flex items-center gap-2 border px-6 py-3 text-[13px] font-semibold transition-colors shrink-0"
                  style={{
                    borderColor: isDark ? 'rgba(255,255,255,0.28)' : '#0F172A',
                    color: isDark ? '#FFFFFF' : '#0F172A',
                  }}
                >
                  <span>{lang === 'en' ? 'Enter News & Disclosure Center' : '进入全部资讯与招采中心'}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
                {/* 左栏：新闻与行业动态 */}
                {newsPosts.length > 0 && <div className="lg:col-span-6">
                  <div
                    className="flex items-center justify-between border-b-2 pb-3 mb-2"
                    style={{ borderColor: isDark ? tokens.primary : '#0F172A' }}
                  >
                    <h3 className="text-[16px] font-bold tracking-wide">
                      {lang === 'en' ? 'Corporate & Industry News' : '公司新闻与国际动态'}
                    </h3>
                    <Link
                      href={resolveSiteHref(site.slug, '/news?tab=news', lang)}
                      className="text-[12px] font-semibold hover:underline"
                      style={{ color: mutedText }}
                    >
                      {lang === 'en' ? 'More →' : '更多 →'}
                    </Link>
                  </div>

                  <div className="divide-y" style={{ borderColor: borderCol }}>
                    {newsPosts.map((post) => (
                      <Link
                        key={post.id}
                        href={resolveSiteHref(site.slug, `/news/${post.slug}`, lang)}
                        style={{ borderColor: borderCol }}
                        className="group block py-6"
                      >
                        <div
                          className="flex items-center gap-3 text-[12px] font-mono tabular-nums"
                          style={{ color: mutedText }}
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          <span>{formatDateStr(post.publishedAt, lang)}</span>
                          <span
                            className="font-sans font-semibold px-2 py-0.5 text-[11px] text-white"
                            style={{ backgroundColor: tokens.primary }}
                          >
                            {post.category === 'industry_news'
                              ? lang === 'en'
                                ? 'Industry'
                                : '国际动态'
                              : lang === 'en'
                                ? 'News'
                                : '公司新闻'}
                          </span>
                        </div>
                        <h4 className="mt-3 text-[18px] font-bold leading-snug group-hover:text-[#38BDF8] transition-colors">
                          {post.title}
                        </h4>
                        <p
                          className="mt-2 text-[14px] leading-[1.75] line-clamp-2"
                          style={{ color: mutedText }}
                        >
                          {post.summary}
                        </p>
                      </Link>
                    ))}
                  </div>
                </div>}

                {/* 右栏：招采公告与合规公示 */}
                {tenderPosts.length > 0 && <div className="lg:col-span-6">
                  <div
                    className="flex items-center justify-between border-b-2 pb-3 mb-2"
                    style={{ borderColor: tokens.accent }}
                  >
                    <h3 className="text-[16px] font-bold tracking-wide">
                      {lang === 'en'
                        ? 'Procurement Tenders & ESG Disclosures'
                        : '招采公告 · 中标结果 · 合规公示'}
                    </h3>
                    <Link
                      href={resolveSiteHref(site.slug, '/news?tab=procurement', lang)}
                      className="text-[12px] font-semibold hover:underline"
                      style={{ color: mutedText }}
                    >
                      {lang === 'en' ? 'More →' : '更多 →'}
                    </Link>
                  </div>

                  <div className="divide-y" style={{ borderColor: borderCol }}>
                    {tenderPosts.map((post) => (
                      <Link
                        key={post.id}
                        href={resolveSiteHref(site.slug, `/news/${post.slug}`, lang)}
                        style={{ borderColor: borderCol }}
                        className="group flex items-start justify-between gap-4 py-5"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                            <span
                              className="px-2 py-0.5 font-sans font-semibold text-white"
                              style={{
                                backgroundColor:
                                  post.category === 'procurement' ? '#D97706' : '#334155',
                              }}
                            >
                              {post.category === 'procurement'
                                ? lang === 'en'
                                  ? 'Tender'
                                  : '招采公告'
                                : lang === 'en'
                                  ? 'Disclosure'
                                  : '合规公示'}
                            </span>
                            {post.noticeCode && (
                              <span
                                className="px-2 py-0.5 font-semibold border"
                                style={{ borderColor: borderCol, color: mutedText }}
                              >
                                {post.noticeCode}
                              </span>
                            )}
                            <span className="tabular-nums" style={{ color: mutedText }}>
                              {formatDateStr(post.publishedAt, lang)}
                            </span>
                          </div>
                          <h4 className="text-[16px] font-bold leading-snug group-hover:text-[#38BDF8] transition-colors">
                            {post.title}
                          </h4>
                          {post.attachments?.length > 0 && (
                            <div
                              className="inline-flex items-center gap-1 text-[12px]"
                              style={{ color: mutedText }}
                            >
                              <FileText className="h-3.5 w-3.5" />
                              <span>{lang === 'en' ? 'PDF Attachment Included' : '附正式 PDF 规范/公示文件'}</span>
                            </div>
                          )}
                        </div>
                        <ArrowUpRight
                          className="h-4 w-4 shrink-0 mt-1 group-hover:text-[#38BDF8]"
                          style={{ color: mutedText }}
                        />
                      </Link>
                    ))}
                  </div>
                </div>}
              </div>
            </div>
          </section>
        )}

        {/* Keep bookmarked /#inquiry URLs useful without putting intake on the home page. */}
        <section id="inquiry" aria-labelledby="home-contact-heading" className="scroll-mt-28 border-t py-8"
          style={{ borderColor: borderCol }}>
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-6 gap-y-3 px-6 lg:px-10">
            <h2 id="home-contact-heading" className="text-lg font-semibold">{contactLabel}</h2>
            {site.contact?.phone && <span className="break-words" style={{ color: mutedText }}>{site.contact.phone}</span>}
            {site.contact?.email && <span className="break-all" style={{ color: mutedText }}>{site.contact.email}</span>}
            {contactPage && <Link className="inline-flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4"
              href={resolveSiteHref(site.slug, '/contact', lang)}>
              {lang === 'en' ? 'View contact details' : '查看联系方式'} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>}
          </div>
        </section>
      </main>

      <SiteFooter site={site} allSites={siteSwitches(site, allSites)} lang={lang} />
    </div>
  )
}
