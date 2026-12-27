import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { discoveryLanguage, hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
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
import { PortalFrame } from '@/components/site/PortalPage'
import { GroupCareers } from '@/components/site/group-d/Careers'
import { CarbonCareers } from '@/components/site/carbon-d/Careers'
import { RuilaiCareers } from '@/components/site/ruilai-d/Careers'
import { RuilaiUnavailable } from '@/components/site/ruilai-d/Unavailable'
import { getPublicSiteShell } from '@/lib/site/queries'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string; job?:string|string[]; preview?:string|string[] }>
}): Promise<Metadata> {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const site = await getSiteBySlug(slug, lang)
  if (!site || site.enabledModules?.careers === false) return hiddenMetadata(lang)
  if (site.designVersion==='v1' && (site.identity?.key==='carbon' || site.identity?.key==='ruilai') &&
      (!discoveryLanguage(sp.lang) || sp.preview!==undefined || sp.job!==undefined &&
        !(await getSiteJobs(site.id,lang)).some(row=>String(row.id)===sp.job))) return hiddenMetadata(lang)
  return siteMetadata(site,sp,'/careers',{
    title: lang === 'en' ? `Careers | ${site.shortName}` : `人才招聘 | ${site.shortName}`,
  })
}

export default async function SiteCareersPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ lang?: string; job?:string|string[]; preview?:string|string[] }>
}) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const site = await getSiteBySlug(slug, lang)
  if (!site || (site.enabledModules?.careers === false)) notFound()
  const presentation = modulePresentation(site)

  if (site.designVersion === 'v1' && (site.identity?.key === 'group' || site.identity?.key === 'carbon' ||
      site.identity?.key === 'ruilai')) {
    if (site.slug !== slug || !discoveryLanguage(sp.lang) || sp.preview !== undefined) notFound()
    const [shell,jobs] = await Promise.all([getPublicSiteShell(slug,lang,'/careers'),getSiteJobs(site.id,lang)])
    if (!shell?.identity || shell.identity.key !== site.identity.key || !shell.enabledModules?.careers) notFound()
    const selected = jobs.find(row => String(row.id) === sp.job)
    if (shell.identity.key==='ruilai' && lang==='en' && shell.alternate && !selected && typeof sp.job==='string') {
      const source = (await getSiteJobs(site.id,'zh')).find(row=>String(row.id)===sp.job)
      if (source) {
        const href = shell.alternate.href + (shell.alternate.href.includes('?')?'&':'?') + 'job=' + source.id
        const alternate = {...shell.alternate,href}
        return <PortalFrame lang={lang} site={{...shell,alternate}}>
          <RuilaiUnavailable site={shell} back={{href,label:source.title}}/>
        </PortalFrame>
      }
    }
    if (sp.job !== undefined && !selected) notFound()
    let alternate = shell.alternate
    if (selected && alternate) {
      const other = await getSiteJobs(site.id,lang === 'en' ? 'zh' : 'en')
      alternate = other.some(row => row.id === selected.id && row.updatedAt === selected.updatedAt)
        ? {...alternate,href:alternate.href + (alternate.href.includes('?') ? '&' : '?') + 'job=' + selected.id}
        : undefined
    }
    const channel = selected?.canApply ? await publicIntake(site.id,lang,'career') : null
    const Careers = shell.identity.key==='carbon' ? CarbonCareers :
      shell.identity.key==='ruilai' ? RuilaiCareers : GroupCareers
    return <PortalFrame lang={lang} site={{...shell,alternate}}>
      <Careers site={{id:site.id,slug,theme:site.theme}} shell={shell} lang={lang}
        jobs={jobs} selected={selected} presentation={presentation} intake={channel && visitorIntake(channel)}/>
    </PortalFrame>
  }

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
