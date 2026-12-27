import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import {
  getSiteBySlug,
  getSiteFaqs,
  parseLocale,
} from '@/lib/portal-data'
import { modulePresentation } from '@/lib/design/module-presentation'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { SubpageHero } from '@/components/SubpageHero'
import { SupportCenterClient } from '@/components/SupportCenterClient'
import { publicSupportIntakes } from '@/lib/intake/public'
import { visitorIntake } from '@/lib/site/intake'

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
  if (!site?.enabledModules.selfService) return hiddenMetadata(lang)
  return siteMetadata(site,sp,'/support',{
    title:
      lang === 'en'
        ? `Self-Service Tracking & FAQ | ${site.shortName}`
        : `客户自助服务 · 回执进度查询与 FAQ | ${site.shortName}`,
  })
}

export default async function SiteSupportPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string; form?: string | string[] }>
}) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const site = await getSiteBySlug(slug, lang)

  if (!site?.enabledModules?.selfService) notFound()
  const presentation = modulePresentation(site)

  const [faqs, intakes] = await Promise.all([
    getSiteFaqs(site.id, lang),
    site.enabledModules?.customForms
      ? publicSupportIntakes(site.id, lang)
      : Promise.resolve([]),
  ])
  const forms = intakes.flatMap(row => row.kind === 'form' && row.form && row.locale === lang
    ? [{ id:row.form.id, title:row.form.title }] : [])
  // A withdrawn link must not open a different form in its place.
  const selected = sp.form === undefined ? forms[0]?.id : forms.find(item => String(item.id) === sp.form)?.id
  const intake = selected && intakes.find(row => row.form?.id === selected)

  return (
    <PublicModuleFrame site={site} lang={lang} path="/support"
      publicHeading={{ title: lang === 'en' ? 'Self-service and FAQs' : '自助服务与常见问题' }}
      legacyHero={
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
              ? 'Check eligible receipts and browse answers about products, shipping and business services.'
              : '凭支持查询的回执查看办理进度，并查阅产品技术、物流交付与商务问答。'
          }
          imageUrl="/images/hero-rd-lab.jpg"
          breadcrumbs={[{ label: lang === 'en' ? 'Self-Service & FAQ' : '自助查询与 FAQ' }]}
        />
      }>
      <SupportCenterClient
        site={{ slug:site.slug, theme:site.theme, enabledModules:{customForms:site.enabledModules.customForms} }}
        presentation={presentation}
        faqs={faqs.map(({ id, category, question, answer }) => ({ id, category, question, answer }))}
        customForms={forms}
        intake={intake ? visitorIntake(intake) : undefined}
        lang={lang}
      />
    </PublicModuleFrame>
  )
}
