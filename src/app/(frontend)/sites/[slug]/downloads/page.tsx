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
import { getPayload } from 'payload'
import config from '@payload-config'
import { sharedDocuments } from '@/lib/builder/sharing-public'
import { sharedDownload } from '@/lib/builder/sharing-contract'
import { documentLink } from '@/lib/trust/document-policy'
import { ruilaiResearchAlternate } from '@/lib/site/ruilai-read'
import { readRuilaiResearch } from '@/lib/site/ruilai-corporate'
import { RuilaiDownloads } from '@/components/site/ruilai-d/ResearchLibrary'
import { RuilaiAccess } from '@/components/site/ruilai-d/Service'
import { carbonDirectory } from '@/lib/site/carbon-read'
import { Resources, carbonDownloadAlternate, type CarbonFile } from '@/components/site/carbon-d/Resources'
import type { SearchParams } from '@/components/site/operation-paths'
import { isDocumentCategory } from '@/lib/design/portable-sections'
import { SharedDocuments } from '@/components/site/SharedDocuments'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<SearchParams>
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
  searchParams: Promise<SearchParams>
}) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const site = await getSiteBySlug(slug, lang)

  if (!site || site.enabledModules?.downloads === false) notFound()
  if (site.designVersion==='v1' && site.identity?.key==='ruilai') {
    const research = await readRuilaiResearch(site,lang,sp)
    const params = await ruilaiResearchAlternate(site,lang,sp,research)
    return <PublicModuleFrame site={site} lang={lang} path="/downloads"
      ruilaiAlternate={href=>params && (params.size ? href+(href.includes('?')?'&':'?')+params : href)}
      ruilaiContent={shell=>research.withdrawn ? <RuilaiAccess site={shell} lang={lang} status={410}/> :
        <RuilaiDownloads lang={lang} links={shell.ruilaiLinks ?? {home:''}} sp={sp} research={research}/>}>
      {null}
    </PublicModuleFrame>
  }
  const presentation = modulePresentation(site)
  const documents = (await getSiteDocuments(site.id, lang))
    .filter(doc => site.enabledModules.bilingual || doc.languageTag !== 'en')

  const type = isDocumentCategory(sp.type) ? sp.type : undefined
  const query = typeof sp.q==='string' ? sp.q.slice(0,120) : undefined
  let files:CarbonFile[] | undefined
  if (site.identity?.key==='carbon' && site.designVersion==='v1') {
    const shared = await sharedDocuments(await getPayload({config}),String(site.id),slug,lang)
    files = [...documents.map(doc=>({...doc,href:doc.available && doc.version && doc.languageTag
      ? documentLink(slug,doc.id,doc.version,lang,doc.target) : undefined})),
      ...shared.map(file=>({...file,href:sharedDownload(slug,file.shareId,file.shareVersion,lang)}))]
  }
  const directory = files && await carbonDirectory(site,lang)
  return (
    <PublicModuleFrame site={site} lang={lang} path="/downloads"
      carbonAlternate={href=>carbonDownloadAlternate(href,sp)}
      carbonContent={shell=>files && directory && shell.carbonLinks &&
        <Resources files={type ? files.filter(file=>file.category===type) : files} records={directory.records} links={shell.carbonLinks} lang={lang} sp={sp}/>}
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
        presentation={presentation} documents={documents} lang={lang} initialType={type} initialSearch={query} />
    </PublicModuleFrame>
  )
}
