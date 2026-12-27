import React from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import config from '@payload-config'
import { Directory } from '@/components/site/Directory'
import { listingHref, pagination, type SearchParams } from '@/components/site/operation-paths'
import { palette } from '@/components/site/surface'
import { resolveDesign } from '@/lib/design/resolve'
import { getAllSites, parseLocale } from '@/lib/portal-data'
import { directoryPage } from '@/lib/site/operation-lists'
import { localDomainMode } from '@/lib/site/domain-mode'
import { pageDomain } from '@/lib/site/domain-request'
import '@/components/site/portal.css'

export const dynamic = 'force-dynamic'
type Request = { searchParams: Promise<SearchParams> }

export async function generateMetadata({ searchParams }: Request): Promise<Metadata> {
  const en = parseLocale((await searchParams).lang) === 'en'
  return {
    title: en ? 'Site directory' : '网站目录',
    description: en ? 'Browse public websites.' : '浏览公开网站。',
  }
}

export default async function SiteDirectory({ searchParams }: Request) {
  if (localDomainMode() && await pageDomain(await getPayload({config})) !== 'platform') notFound()
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const en = lang === 'en'
  const data = directoryPage(await getAllSites(lang), sp.page, lang)
  const pager = pagination(data, lang, page => listingHref('/', lang, {}, page))
  // Platform chrome, not a tenant. Never infer membership, logos or brand from the first result.
  const design = resolveDesign({ designVersion: 'v1', theme: 'enterprise-navy', themeVersion: 1 })
  if (design.kind !== 'v1') throw new Error('Unsupported directory presentation')
  return <div className="hyb-frame hyp-portal hyp-platform" lang={en ? 'en' : 'zh-CN'}
    data-density="airy" style={palette(design.surfaces.light)}>
    <a className="hyb-skip" href="#hyb-main">{en ? 'Skip to content' : '跳至正文'}</a>
    <header className="hyb-wrap hyp-platform-bar">
      <span aria-hidden="true">{en ? '网站目录' : 'SITE DIRECTORY'}</span>
      <a href={listingHref('/', en ? 'zh' : 'en', {}, data.page)}
        hrefLang={en ? 'zh-CN' : 'en'} lang={en ? 'zh-CN' : 'en'}>{en ? '中文' : 'English'}</a>
    </header>
    <main id="hyb-main" tabIndex={-1}>
      <div className="hyb-wrap hyp-title">
        <h1>{en ? 'Site directory' : '网站目录'}</h1>
      </div>
      <Directory lang={lang} data={{
        ...pager, empty: pager.empty ?? (en ? 'No public websites are listed.' : '暂无可访问的公开网站。'),
        groups: [{ items: data.docs.map(({ name, shortName, href }) => ({
          title: en && !href.endsWith('?lang=en') ? name + ' · 中文' : name,
          href, eyebrow: shortName !== name ? shortName : undefined,
        })) }],
      }} />
    </main>
  </div>
}
