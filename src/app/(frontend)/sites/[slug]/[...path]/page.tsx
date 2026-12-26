import '@/components/site/portal.css'
import '@/components/site/roles/roles.css'
import { IndustryPage } from '@/components/site/roles'
import { IndustrySlot } from '@/components/site/IndustrySlot'
import { readIndustryPage } from '@/lib/site/industry-read'
import { PortalPage } from '@/components/site/PortalPage'
import { PageFootage } from '@/components/site/PageFootage'
import { enterpriseContent } from '@/components/site/Enterprise'
import { getPublicSitePage } from '@/lib/site/queries'
import { signedPage } from '@/lib/site/signed-preview'
import { encodeRouteSlug, readablePageSlug, readableSegment, routeEnabled } from '@/lib/site/routes'
import React from 'react'
import { notFound, permanentRedirect, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import {
  siteSwitches, getAllSites,
  getSiteBySlug,
  getSitePage,
  getSiteProducts,
  getSiteRedirect,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens, heroImage, resolveSiteHref } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { BlockRenderer } from '@/components/BlockRenderer'
import { InquirySection } from '@/components/InquirySection'
import { SiteFooter } from '@/components/SiteFooter'
import { LivePreviewListener } from '@/components/LivePreviewListener'

export const dynamic = 'force-dynamic'

function subpageSlug(path: string[]) {
  // Next has already decoded each parameter. Check the boundaries before
  // joining, otherwise an encoded slash could masquerade as two segments.
  if (!path.every(readableSegment)) return null
  const slug = path.join('/')
  return readablePageSlug(slug,false) ? slug : null
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; path: string[] }>
  searchParams: Promise<{ lang?: string; preview?: string; year?: string | string[]; total?:string | string[] }>
}): Promise<Metadata> {
  const { slug, path } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const preview = sp.preview
  const pageSlug = subpageSlug(path)
  if (preview !== undefined) return { title:'页面预览',robots:{index:false,follow:false},referrer:'no-referrer' }
  if (!pageSlug) return { title: '页面未找到' }
  const site = await getSiteBySlug(slug, lang, preview, pageSlug)
  if (!site || site.slug !== slug || !routeEnabled(site,pageSlug)) return { title: '页面未找到' }
  const page = await getSitePage(site.id, pageSlug, lang, preview, slug, site.designVersion === 'v1')
  if (!page || page.slug !== pageSlug || page.isHome || page.pageRole === 'home') return { title: site.shortName }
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
  searchParams: Promise<{ lang?: string; preview?: string; year?: string | string[]; total?:string | string[] }>
}) {
  const { slug, path } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const preview = sp.preview

  const pageSlug = subpageSlug(path)
  if (!pageSlug) notFound()
  if (preview !== undefined) {
    if (!preview || sp.lang !== lang) notFound()
    const signed = await signedPage(preview,{site:slug,page:pageSlug,lang})
    if (!signed) notFound()
    if (!signed.legacy) return <div data-preview-candidate={signed.value.candidateId} style={{display:'contents'}}>
      <LivePreviewListener enabled /><PortalPage {...signed.value.props} />
    </div>
  }
  const site = await getSiteBySlug(slug, lang, preview, pageSlug)
  if (!site || site.slug !== slug || !routeEnabled(site,pageSlug)) notFound()

  // 1. 优先匹配后台配置的 301/302 重定向规则
  const redirectRule = preview ? null : await getSiteRedirect(site.id, `/${pageSlug}`, site, lang)
  if (redirectRule?.to) {
    const dest = resolveSiteHref(site.slug, redirectRule.to, lang)
    if (redirectRule.statusCode === '302') {
      redirect(dest)
    }
    permanentRedirect(dest)
  }

  const entry = preview ? null : await readIndustryPage(site,pageSlug,lang,sp.year,sp.total)
  const roleContent = entry && <IndustryPage lang={lang} siteSlug={slug} path={pageSlug}
    year={typeof sp.year==='string' ? sp.year : undefined} entry={entry}/>
  if (site.designVersion === 'v1') {
    if (preview) notFound()
    const props = await getPublicSitePage(slug, pageSlug, lang)
    if (!props) notFound()
    const enterprise = await enterpriseContent({siteId:site.id,pageId:props.publicPageId,locale:lang})
    // Keep only explicit filters in the current anonymous projection.
    const activeIssue = entry?.kind === 'journal' && 'issue' in entry ? entry.issue : undefined
    const year = entry?.kind === 'journal' && typeof sp.year === 'string'
      ? entry.data.years.find(value => String(value) === sp.year && (!activeIssue || activeIssue.year === value))
      : undefined
    const alternate = props.site.alternate
    const params = new URLSearchParams()
    if (year) params.set('year',String(year))
    if (entry?.kind === 'journal' && typeof sp.total === 'string' && entry.data.entries.some(i =>
        i.total && String(i.total) === sp.total && (!activeIssue || activeIssue.total === i.total))) params.set('total',sp.total)
    const shell = params.size && alternate ? { ...props.site, alternate: { ...alternate,
      href: alternate.href + (alternate.href.includes('?') ? '&' : '?') + params } } : props.site
    return <div data-public-page={props.publicPageId} data-public-language={lang}
      data-public-version={props.publicVersion} style={{display:'contents'}}>
      <PortalPage {...props} site={shell}>
        {roleContent}
        {enterprise.content}
        <PageFootage siteId={site.id} pageId={props.publicPageId} locale={lang} />
      </PortalPage>
    </div>
  }
  const allSites = await getAllSites(lang)
  // 2. 加载自定义页面与区块编排
  const page = await getSitePage(site.id, pageSlug, lang, preview, slug)
  if (!page || page.slug !== pageSlug || page.isHome || page.pageRole === 'home') notFound()
  const productsData = site.enabledModules.products &&
    page.layout?.some((b: any) => b.blockType === 'featuredProducts' && !b.hidden)
    ? await getSiteProducts(site.id,lang) : { products: [] }

  const tokens = getThemeTokens(site.theme)
  const layoutBlocks = Array.isArray(page.layout) ? page.layout : []
  const hasHeroSlider = layoutBlocks.some((b: any) => b.blockType === 'heroSlider')
  const imageLead = hasHeroSlider ? layoutBlocks[0]?.blockType === 'heroSlider' && !!heroImage(layoutBlocks[0].slides?.[0]) :
    !!(page.pageHero?.imageUrl || site.coverImageUrl)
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
      <SiteHeader site={site} allSites={siteSwitches(site, allSites)} lang={lang} overlayHero={imageLead} />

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
          site={site}
          products={productsData.products}
          lang={lang}
        />

        {roleContent && <IndustrySlot site={site} lang={lang}>{roleContent}</IndustrySlot>}
        {showInquiry && (
          <InquirySection
            site={site}
            lang={lang}
            sourcePage={`/sites/${site.slug}/${encodeRouteSlug(pageSlug)}`}
          />
        )}
      </main>

      <SiteFooter site={site} allSites={siteSwitches(site, allSites)} lang={lang} />
    </div>
  )
}
