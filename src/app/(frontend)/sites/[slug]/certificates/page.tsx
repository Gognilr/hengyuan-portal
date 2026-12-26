import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import {
  getSiteBySlug,
  getSiteCertificates,
  parseLocale,
} from '@/lib/portal-data'
import { modulePresentation } from '@/lib/design/module-presentation'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { SubpageHero } from '@/components/SubpageHero'
import { CertificatesClient } from '@/components/CertificatesClient'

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
  if (!site?.enabledModules.certificates) return { title: '页面未找到' }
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

  const site = await getSiteBySlug(slug, lang)

  if (!site || site.enabledModules?.certificates === false) notFound()
  const presentation = modulePresentation(site)
  const certificates = await getSiteCertificates(site.id, lang)

  return (
    <PublicModuleFrame site={site} lang={lang} path="/certificates"
      publicHeading={{ title: lang === 'en' ? 'Certificates and patents' : '资质证书与专利' }}
      legacyHero={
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
      }>
      <CertificatesClient site={presentation ? { theme: site.theme } : site} presentation={presentation} certificates={certificates} lang={lang} />
    </PublicModuleFrame>
  )
}
