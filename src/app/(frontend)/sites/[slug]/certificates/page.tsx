import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import {
  getSiteBySlug,
  getSiteCertificates,
  parseLocale,
} from '@/lib/portal-data'
import { modulePresentation } from '@/lib/design/module-presentation'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { SubpageHero } from '@/components/SubpageHero'
import { CarbonCredentials } from '@/components/site/carbon-d/Credentials'
import { CertificatesClient } from '@/components/CertificatesClient'
import { moduleEnabled } from '@/access/publicSite'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string; category?:string; q?:string }>
}): Promise<Metadata> {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const site = await getSiteBySlug(slug, lang)
  if (!site || !moduleEnabled(site,'certificates') || (lang === 'en' && !moduleEnabled(site,'bilingual'))) return hiddenMetadata(lang)
  return siteMetadata(site,sp,'/certificates',{
    title:
      lang === 'en'
        ? `Certificates & Patents | ${site.shortName}`
        : `数字化资质证书与专利库 | ${site.shortName}`,
  })
}

export default async function SiteCertificatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string; category?:string; q?:string }>
}) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const site = await getSiteBySlug(slug, lang)

  if (!site || !moduleEnabled(site,'certificates') || (lang === 'en' && !moduleEnabled(site,'bilingual'))) notFound()
  const presentation = modulePresentation(site)
  const certificates = await getSiteCertificates(site.id, lang)

  return (
    <PublicModuleFrame site={site} lang={lang} path="/certificates"
      carbonContent={shell=><CarbonCredentials lang={lang} siteSlug={slug} certificates={certificates}
        newsEnabled={moduleEnabled(site,'news')} links={shell.carbonLinks ?? {home:''}} sp={sp}/>}
      publicHeading={{ title: lang === 'en' ? 'Certificates and patents' : '资质证书与专利' }}
      legacyHero={
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={lang === 'en' ? 'DIGITAL COMPLIANCE & IP VAULT' : '数字化资质证书与核心专利展厅'}
          title={lang === 'en' ? 'Certifications, Licenses & Patents' : `${site.shortName}资质认证与专利库`}
          summary={
            lang === 'en'
              ? 'Search by number or holder. Historical records and past honors do not establish current certification.'
              : '可按编号或获证主体查询。历史记录与往年荣誉不作为现行有效证明。'
          }
          imageUrl="/images/hero-rd-lab.jpg"
          breadcrumbs={[{ label: lang === 'en' ? 'Certificates' : '资质证书库' }]}
        />
      }>
      <CertificatesClient site={{ theme: site.theme }} presentation={presentation} certificates={certificates} lang={lang} />
    </PublicModuleFrame>
  )
}
