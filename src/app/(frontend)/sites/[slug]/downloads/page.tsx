import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import {
  getSiteBySlug,
  getSiteDocuments,
  parseLocale,
} from '@/lib/portal-data'
import { modulePresentation } from '@/lib/design/module-presentation'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { SubpageHero } from '@/components/SubpageHero'
import { SharedDocuments } from '@/components/site/SharedDocuments'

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
  if (!site?.enabledModules.downloads) return hiddenMetadata(lang)
  return siteMetadata(site,sp,'/downloads',{
    title:
      lang === 'en'
        ? `Download Center (TDS / MSDS / ESG) | ${site.shortName}`
        : `资料下载中心（TDS / MSDS / 报告）| ${site.shortName}`,
  })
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

  const site = await getSiteBySlug(slug, lang)

  if (!site || site.enabledModules?.downloads === false) notFound()
  const presentation = modulePresentation(site)
  const documents = (await getSiteDocuments(site.id, lang))
    .filter(doc => site.enabledModules.bilingual || doc.languageTag !== 'en')

  return (
    <PublicModuleFrame site={site} lang={lang} path="/downloads"
      publicHeading={{ title: lang === 'en' ? 'Document library' : '资料下载' }}
      legacyHero={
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
      }>
      <SharedDocuments siteId={site.id} site={presentation ? { slug: site.slug, theme: site.theme } : site}
        presentation={presentation} documents={documents} lang={lang} />
    </PublicModuleFrame>
  )
}
