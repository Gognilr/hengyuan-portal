import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import {
  getAllSites,
  getSiteBySlug,
  getSiteDocuments,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { DownloadsClient } from '@/components/DownloadsClient'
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
  if (!site) return { title: '资料下载中心' }
  return {
    title:
      lang === 'en'
        ? `Download Center (TDS / MSDS / ESG) | ${site.shortName}`
        : `资料下载中心（TDS / MSDS / 报告）| ${site.shortName}`,
  }
}

export default async function SiteDownloadsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string }>
}) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const [site, allSites] = await Promise.all([
    getSiteBySlug(slug, lang),
    getAllSites(lang),
  ])

  if (!site || site.enabledModules?.downloads === false) notFound()
  const tokens = getThemeTokens(site.theme)
  const documents = await getSiteDocuments(site.id, lang)

  return (
    <div className="min-h-screen" style={{ backgroundColor: tokens.pageBg, color: tokens.pageText }}>
      <SiteHeader site={site} allSites={allSites} lang={lang} overlayHero />
      <main>
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={lang === 'en' ? 'DOCUMENT & TECHNICAL ARCHIVE' : '统一资料与技术文档中心'}
          title={lang === 'en' ? `${site.shortName} Download Center` : `${site.shortName}资料下载中心`}
          summary={
            lang === 'en'
              ? 'Centralized repository for Technical Data Sheets (TDS), Safety Data Sheets (MSDS), ESG reports, corporate brochures, and compliance policies.'
              : '一站式检索与下载产品技术手册（TDS）、化学品安全说明书（MSDS）、ESG 年度报告、企业画册与阳光招采制度文件。'
          }
          imageUrl={site.coverImageUrl}
          breadcrumbs={[{ label: lang === 'en' ? 'Downloads' : '资料下载中心' }]}
        />
        <DownloadsClient site={site} documents={documents} lang={lang} />
      </main>
      <SiteFooter site={site} allSites={allSites} lang={lang} />
    </div>
  )
}
