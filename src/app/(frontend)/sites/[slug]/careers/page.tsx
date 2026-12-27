import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import {
  getSiteBySlug,
  getSiteJobs,
  parseLocale,
} from '@/lib/portal-data'
import { modulePresentation } from '@/lib/design/module-presentation'
import { publicIntake } from '@/lib/intake/public'
import { visitorIntake } from '@/lib/site/intake'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { SubpageHero } from '@/components/SubpageHero'
import { CareersClient } from '@/components/CareersClient'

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
  if (!site || site.enabledModules?.careers === false) return hiddenMetadata(lang)
  return siteMetadata(site,sp,'/careers',{
    title: lang === 'en' ? `Careers | ${site.shortName}` : `人才招聘 | ${site.shortName}`,
  })
}

export default async function SiteCareersPage({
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
  if (!site || (site.enabledModules?.careers === false)) notFound()
  const presentation = modulePresentation(site)

  const [jobs, channel] = await Promise.all([
    getSiteJobs(site.id, lang),
    publicIntake(site.id, lang, 'career'),
  ])

  return (
    <PublicModuleFrame site={site} lang={lang} path="/careers"
      publicHeading={{ title: lang === 'en' ? 'Careers' : '人才招聘' }}
      legacyHero={
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={lang === 'en' ? 'TALENT & CAREERS' : '人才招聘与高潜发展'}
          title={lang === 'en' ? `Join ${site.shortName}` : `加入${site.shortName}，共筑实业未来`}
          summary={
            lang === 'en'
              ? 'We welcome world-class chemical engineers, materials scientists, international business leaders, and graduates.'
              : '汇聚高端碳材料、精密化工、数字化智造与国际化商务精英，提供极具竞争力的薪酬体系与双通道晋升平台。'
          }
          imageUrl="/images/hero-rd-lab.jpg"
          breadcrumbs={[{ label: lang === 'en' ? 'Careers' : '人才招聘' }]}
        />
      }>
      <CareersClient key={site.id + ':' + lang} site={{ id: site.id, slug: site.slug, theme: site.theme }}
        splitRecruitment={site.identity?.key === 'ruilai'} presentation={presentation}
        jobs={jobs} lang={lang} intake={channel && visitorIntake(channel)} />
    </PublicModuleFrame>
  )
}
