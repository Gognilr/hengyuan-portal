import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import { getSiteBySlug, parseLocale } from '@/lib/portal-data'
import { modulePresentation } from '@/lib/design/module-presentation'
import { publicIntake } from '@/lib/intake/public'
import { visitorIntake } from '@/lib/site/intake'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { protectedChannels, protectedLinks } from '@/components/site/ProtectedChannels'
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
  if (!site?.enabledModules.suppliers) return hiddenMetadata(lang)
  return siteMetadata(site,sp,'/suppliers',{
    title:(lang === 'en' ? 'Supplier registration' : '供应商准入') + ' | ' + site.shortName,
  })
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
  const [channel, channels] = await Promise.all([
    publicIntake(site.id, lang, 'supplier'),
    protectedChannels(site, lang, true),
  ])
  const otherChannels = protectedLinks(channels, '/sites/' + site.slug + '/contact' + (lang === 'en' ? '?lang=en' : ''))

  return (
    <PublicModuleFrame site={site} lang={lang} path="/suppliers"
      publicHeading={{ title: lang === 'en' ? 'Supplier services' : '供应商服务' }}
      legacyHero={
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={site.shortName}
          title={lang === 'en' ? 'Supplier Registration' : '供应商准入'}
          imageUrl={site.coverImageUrl}
          breadcrumbs={[{ label: lang === 'en' ? 'Suppliers' : '供应商服务' }]}
        />
      }>
      <SuppliersClient key={site.id + ':' + lang} site={{ id: site.id, slug: site.slug, theme: site.theme }}
        presentation={presentation} otherChannels={otherChannels} lang={lang} intake={channel && visitorIntake(channel)} />
    </PublicModuleFrame>
  )
}
