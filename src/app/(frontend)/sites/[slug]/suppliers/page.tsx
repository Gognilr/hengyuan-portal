import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getAllSites, getSiteBySlug, parseLocale } from '@/lib/portal-data'
import { getThemeTokens } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { SuppliersClient } from '@/components/SuppliersClient'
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
  if (!site) return { title: '阳光供应链' }
  return {
    title:
      lang === 'en'
        ? `Suppliers & Integrity Channel | ${site.shortName}`
        : `阳光供应链 · 供方入库与廉洁举报 | ${site.shortName}`,
  }
}

export default async function SiteSuppliersPage({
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

  if (!site || site.enabledModules?.suppliers === false) notFound()
  const tokens = getThemeTokens(site.theme)

  return (
    <div className="min-h-screen" style={{ backgroundColor: tokens.pageBg, color: tokens.pageText }}>
      <SiteHeader site={site} allSites={allSites} lang={lang} overlayHero />
      <main>
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={lang === 'en' ? 'TRANSPARENT SUPPLY CHAIN & ETHICS' : '阳光供应链与合规治理专区'}
          title={
            lang === 'en'
              ? 'Supplier Registration & Anti-Fraud Channel'
              : `${site.shortName}供应商准入与廉洁监督`
          }
          summary={
            lang === 'en'
              ? 'Register online to join our qualified supplier pool or submit confidential compliance reports directly to our Audit & Supervision desk.'
              : '公开受理优质原料、设备、工程与物流供应商在线注册入库，并设立独立加密的阳光廉洁反舞弊举报专线。'
          }
          imageUrl={site.coverImageUrl}
          breadcrumbs={[{ label: lang === 'en' ? 'Suppliers & Ethics' : '阳光供应链' }]}
        />
        <SuppliersClient site={site} lang={lang} />
      </main>
      <SiteFooter site={site} allSites={allSites} lang={lang} />
    </div>
  )
}
