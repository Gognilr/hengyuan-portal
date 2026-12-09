import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import {
  getAllSites,
  getSiteBySlug,
  getSiteCustomForms,
  getSiteFaqs,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { SupportCenterClient } from '@/components/SupportCenterClient'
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
  if (!site) return { title: '客户自助中心' }
  return {
    title:
      lang === 'en'
        ? `Self-Service Tracking & FAQ | ${site.shortName}`
        : `客户自助服务 · 回执进度查询与 FAQ | ${site.shortName}`,
  }
}

export default async function SiteSupportPage({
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

  if (!site || site.enabledModules?.selfService === false) notFound()
  const tokens = getThemeTokens(site.theme)

  const [faqs, customForms] = await Promise.all([
    getSiteFaqs(site.id, lang),
    site.enabledModules?.customForms !== false
      ? getSiteCustomForms(site.id, lang)
      : Promise.resolve([]),
  ])

  return (
    <div className="min-h-screen" style={{ backgroundColor: tokens.pageBg, color: tokens.pageText }}>
      <SiteHeader site={site} allSites={allSites} lang={lang} overlayHero />
      <main>
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={lang === 'en' ? 'CUSTOMER SELF-SERVICE & KNOWLEDGE BASE' : '客户自助服务中心与技术知识库'}
          title={
            lang === 'en'
              ? 'Receipt Status Tracking & FAQ'
              : `${site.shortName}回执进度查询与 FAQ`
          }
          summary={
            lang === 'en'
              ? 'Track commercial inquiries, supplier registrations, job applications, and compliance reports in real time, or browse technical & logistics answers.'
              : '凭官方回执编号实时查验询价、供方入库、招聘及合规举报办理进度，并查阅高频产品技术、物流交付与商务问答。'
          }
          imageUrl="/images/hero-rd-lab.jpg"
          breadcrumbs={[{ label: lang === 'en' ? 'Self-Service & FAQ' : '自助查询与 FAQ' }]}
        />
        <SupportCenterClient
          site={site}
          faqs={faqs}
          customForms={customForms}
          lang={lang}
        />
      </main>
      <SiteFooter site={site} allSites={allSites} lang={lang} />
    </div>
  )
}
