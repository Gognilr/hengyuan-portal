import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import {
  getAllSites,
  getSiteBySlug,
  getSiteCertificates,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { CertificatesClient } from '@/components/CertificatesClient'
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
  if (!site) return { title: '资质证书与专利库' }
  return {
    title:
      lang === 'en'
        ? `Certificates & Patents | ${site.shortName}`
        : `数字化资质证书与专利库 | ${site.shortName}`,
  }
}

export default async function SiteCertificatesPage({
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

  if (!site || site.enabledModules?.certificates === false) notFound()
  const tokens = getThemeTokens(site.theme)
  const certificates = await getSiteCertificates(site.id, lang)

  return (
    <div className="min-h-screen" style={{ backgroundColor: tokens.pageBg, color: tokens.pageText }}>
      <SiteHeader site={site} allSites={allSites} lang={lang} overlayHero />
      <main>
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={lang === 'en' ? 'DIGITAL COMPLIANCE & IP VAULT' : '数字化资质证书与核心专利展厅'}
          title={lang === 'en' ? 'Certifications, Licenses & Patents' : `${site.shortName}资质认证与专利库`}
          summary={
            lang === 'en'
              ? 'Verify ISO/IATF/CNAS certifications, industrial safety permits, proprietary patents, and national honors. Expired certificates are automatically hidden.'
              : '支持按编号查验现行有效的管理体系认证、安全生产许可、工艺发明专利与权威荣誉；超过有效期的证书由系统自动隐藏并向后台发出续期预警。'
          }
          imageUrl="/images/hero-rd-lab.jpg"
          breadcrumbs={[{ label: lang === 'en' ? 'Certificates' : '资质证书库' }]}
        />
        <CertificatesClient site={site} certificates={certificates} lang={lang} />
      </main>
      <SiteFooter site={site} allSites={allSites} lang={lang} />
    </div>
  )
}
