import React from 'react'
import { notFound, permanentRedirect, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import {
  getAllSites,
  getSiteBySlug,
  getSitePage,
  getSiteProducts,
  getSiteRedirect,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens, resolveSiteHref } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { BlockRenderer } from '@/components/BlockRenderer'
import { InquirySection } from '@/components/InquirySection'
import { SiteFooter } from '@/components/SiteFooter'
import { LivePreviewListener } from '@/components/LivePreviewListener'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; path: string[] }>
  searchParams: Promise<{ lang?: string; preview?: string }>
}): Promise<Metadata> {
  const { slug, path } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const preview = sp.preview
  const site = await getSiteBySlug(slug, lang, preview, path.join('/'))
  if (!site) return { title: '页面未找到' }
  const pageSlug = path.join('/')
  const page = await getSitePage(site.id, pageSlug, lang, preview, slug)
  if (!page) return { title: site.shortName }
  return {
    title: page.seo?.metaTitle || `${page.title} | ${site.shortName}`,
    description: page.seo?.metaDescription || page.pageHero?.summary || site.tagline || '',
  }
}

export default async function CustomSiteSubpage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; path: string[] }>
  searchParams: Promise<{ lang?: string; preview?: string }>
}) {
  const { slug, path } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const preview = sp.preview

  const [site, allSites] = await Promise.all([
    getSiteBySlug(slug, lang, preview, path.join('/')),
    getAllSites(lang),
  ])
  if (!site) notFound()

  const pageSlug = path.join('/')

  // 1. 优先匹配后台配置的 301/302 重定向规则
  const redirectRule = await getSiteRedirect(site.id, `/${pageSlug}`)
  if (redirectRule?.to) {
    const dest = resolveSiteHref(site.slug, redirectRule.to, lang)
    if (redirectRule.statusCode === '302') {
      redirect(dest)
    }
    permanentRedirect(dest)
  }

  // 2. 加载自定义页面与区块编排
  const [page, productsData] = await Promise.all([
    getSitePage(site.id, pageSlug, lang, preview, slug),
    getSiteProducts(site.id, lang),
  ])

  if (!page) notFound()

  const tokens = getThemeTokens(site.theme)
  const layoutBlocks = Array.isArray(page.layout) ? page.layout : []
  const hasHeroSlider = layoutBlocks.some((b: any) => b.blockType === 'heroSlider')
  const showInquiry = site.enabledModules?.inquiries !== false

  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: tokens.pageBg,
        color: tokens.pageText,
      }}
    >
      <LivePreviewListener enabled={Boolean(preview)} />
      <SiteHeader site={site} allSites={allSites} lang={lang} overlayHero />

      <main>
        {!hasHeroSlider && (
          <SubpageHero
            site={site}
            lang={lang}
            eyebrow={page.pageHero?.eyebrow || site.shortName}
            title={page.title}
            summary={page.pageHero?.summary}
            imageUrl={page.pageHero?.imageUrl || site.coverImageUrl}
            breadcrumbs={[{ label: page.title }]}
          />
        )}

        <BlockRenderer
          blocks={layoutBlocks}
          pageHeading={hasHeroSlider ? undefined : page.title}
          site={site}
          products={productsData.products}
          lang={lang}
        />

        {showInquiry && (
          <InquirySection
            site={site}
            lang={lang}
            sourcePage={`/sites/${site.slug}/${pageSlug}`}
          />
        )}
      </main>

      <SiteFooter site={site} allSites={allSites} lang={lang} />
    </div>
  )
}
