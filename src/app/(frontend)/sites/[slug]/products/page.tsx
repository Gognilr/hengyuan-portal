import React from 'react'
import {PriceTrendChart} from '@/components/IndustrialCharts'
import {publicMaterial} from '@/components/pilot/materials'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import {
  getAllSites,
  getSiteBySlug,
  getSitePrices,
  getSiteProducts,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { MaterialFinder } from '@/components/pilot/MaterialFinder'
import { ProductsDirectoryClient } from '@/components/ProductsDirectoryClient'
import { InquirySection } from '@/components/InquirySection'
import { SiteFooter } from '@/components/SiteFooter'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string; use?: string; q?: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const site = await getSiteBySlug(slug, lang)
  if (!site || (site.enabledModules?.products === false && site.enabledModules?.prices === false)) return { title: '产品中心' }
  return {
    title: lang === 'en' ? `Products & Pricing | ${site.shortName}` : `产品中心与参考报价 | ${site.shortName}`,
    description: site.tagline || site.overview || '',
  }
}

export default async function SiteProductsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string; use?: string; q?: string }>
}) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const [site, allSites] = await Promise.all([
    getSiteBySlug(slug, lang),
    getAllSites(lang),
  ])

  if (!site || (site.enabledModules?.products === false && site.enabledModules?.prices === false)) notFound()
  const tokens = getThemeTokens(site.theme)

  const [{ categories, products }, { active, archived }] = await Promise.all([
    getSiteProducts(site.id, lang),
    getSitePrices(site.id, lang),
  ])

  if (site.slug === 'hytcl') return <div>
    <SiteHeader site={site} allSites={allSites} lang={lang} overlayHero={false}/>
    <main><MaterialFinder site={site.slug} products={products.map(publicMaterial)} lang={lang} initialUse={typeof sp.use==='string'?sp.use:''} initialQuery={typeof sp.q==='string'?sp.q:''}/>
    {site.enabledModules?.prices!==false && (active.length+archived.length)>0 && <section aria-label={lang==='en'?'Approved price records':'核准报价记录'} className="mx-auto max-w-6xl px-5 py-8"><PriceTrendChart prices={[...active,...archived]} theme={site.theme} lang={lang}/></section>}</main>
    <SiteFooter site={site} allSites={allSites} lang={lang}/>
  </div>

  return (
    <div className="min-h-screen" style={{ backgroundColor: tokens.pageBg, color: tokens.pageText }}>
      <SiteHeader site={site} allSites={allSites} lang={lang} overlayHero />
      <main>
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={lang === 'en' ? 'PRODUCT CENTER & BENCHMARK PRICING' : 'B2B 产品中心与挂牌参考报价'}
          title={lang === 'en' ? `${site.shortName} Product Portfolio` : `${site.shortName}产品与牌号中心`}
          summary={
            lang === 'en'
              ? 'Explore industrial specifications across multiple grades, download official TDS PDFs, review active reference quotations, and initiate direct commercial inquiries.'
              : '支持按分类与牌号精准筛选、在线查阅多牌号技术参数对比矩阵、一键下载标准 TDS 技术数据手册并实时核对当期参考报价与走势。'
          }
          imageUrl={site.coverImageUrl}
          breadcrumbs={[{ label: lang === 'en' ? 'Products' : '产品中心' }]}
        />

        <ProductsDirectoryClient
          site={site}
          categories={categories}
          products={products}
          activePrices={active}
          archivedPrices={archived}
          lang={lang}
        />

        {site.enabledModules?.inquiries !== false && (
          <InquirySection
            site={site}
            lang={lang}
            sourcePage={`/sites/${site.slug}/products`}
          />
        )}
      </main>
      <SiteFooter site={site} allSites={allSites} lang={lang} />
    </div>
  )
}
