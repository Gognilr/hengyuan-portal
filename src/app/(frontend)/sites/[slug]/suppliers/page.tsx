import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getSiteBySlug, parseLocale } from '@/lib/portal-data'
import { modulePresentation } from '@/lib/design/module-presentation'
import { publicIntake } from '@/lib/intake/public'
import { visitorIntake } from '@/lib/site/intake'
import { supplierComplaintVisible } from '@/lib/site/module-locale'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { SubpageHero } from '@/components/SubpageHero'
import { SuppliersClient } from '@/components/SuppliersClient'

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
  if (!site?.enabledModules.suppliers) return { title: '页面未找到' }
  if (!supplierComplaintVisible(site)) return { title: (lang === 'en' ? 'Supplier registration' : '供应商准入') + ' | ' + site.shortName }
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

  const site = await getSiteBySlug(slug, lang)

  if (!site || site.enabledModules?.suppliers === false) notFound()
  const presentation = modulePresentation(site)
  const canReport = supplierComplaintVisible(site)
  const channel = await publicIntake(site.id, lang, 'supplier')

  return (
    <PublicModuleFrame site={site} lang={lang} path="/suppliers"
      publicHeading={{ title: lang === 'en' ? 'Supplier services' : '供应商服务' }}
      legacyHero={
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={canReport ? (lang === 'en' ? 'TRANSPARENT SUPPLY CHAIN & ETHICS' : '阳光供应链与合规治理专区') : site.shortName}
          title={
            !canReport ? (lang === 'en' ? 'Supplier Registration' : '供应商准入') : lang === 'en'
              ? 'Supplier Registration & Anti-Fraud Channel'
              : `${site.shortName}供应商准入与廉洁监督`
          }
          summary={
            !canReport || !channel?.open ? undefined : lang === 'en'
              ? 'Register online to join our qualified supplier pool or submit confidential compliance reports directly to our Audit & Supervision desk.'
              : '公开受理优质原料、设备、工程与物流供应商在线注册入库，并设立独立加密的阳光廉洁反舞弊举报专线。'
          }
          imageUrl={site.coverImageUrl}
          breadcrumbs={[{ label: lang === 'en' ? 'Suppliers & Ethics' : '阳光供应链' }]}
        />
      }>
      <SuppliersClient key={site.id + ':' + lang} site={{ id: site.id, slug: site.slug, theme: site.theme }}
        presentation={presentation} canReport={canReport} lang={lang} intake={channel && visitorIntake(channel)} />
    </PublicModuleFrame>
  )
}
