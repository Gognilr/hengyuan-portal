import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import {
  getAllSites,
  getSiteBySlug,
  getSitePosts,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { NewsCenterClient } from '@/components/NewsCenterClient'
import { SiteFooter } from '@/components/SiteFooter'

export const dynamic = 'force-dynamic'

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
  if (!site || (site.enabledModules?.news === false && site.enabledModules?.procurement === false)) return { title: '资讯与披露' }
  return {
    title:
      lang === 'en'
        ? `News, Tenders & Disclosures | ${site.shortName}`
        : `新闻动态、招采公告与公示披露 | ${site.shortName}`,
  }
}

export default async function SiteNewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string; tab?: string }>
}) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const [site, allSites] = await Promise.all([
    getSiteBySlug(slug, lang),
    getAllSites(lang),
  ])
  if (!site || (site.enabledModules?.news === false && site.enabledModules?.procurement === false)) notFound()
  const tokens = getThemeTokens(site.theme)

  const posts = await getSitePosts(site.id, lang, 100)

  return (
    <div className="min-h-screen" style={{ backgroundColor: tokens.pageBg, color: tokens.pageText }}>
      <SiteHeader site={site} allSites={allSites} lang={lang} overlayHero />
      <main>
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={lang === 'en' ? 'NEWSROOM · PROCUREMENT · ESG DISCLOSURES' : '新闻动态 · 招采公告 · 信息披露'}
          title={lang === 'en' ? 'News & Official Disclosures' : `${site.shortName}资讯与公开披露中心`}
          summary={
            lang === 'en'
              ? 'Official corporate announcements, international industry insights, open bidding tenders with linked awards, and statutory environmental disclosures.'
              : '集中发布公司新闻、国际与行业趋势洞察、阳光公开招采公告（含中标结果双向互链）及环保合规信息披露。'
          }
          imageUrl={site.coverImageUrl}
          breadcrumbs={[{ label: lang === 'en' ? 'News & Tenders' : '资讯与招采' }]}
        />

        <NewsCenterClient
          site={site}
          posts={posts}
          lang={lang}
          initialTab={sp.tab || 'all'}
        />
      </main>
      <SiteFooter site={site} allSites={allSites} lang={lang} />
    </div>
  )
}
