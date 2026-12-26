import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { moduleEnabled } from '@/access/publicSite'
import { InquirySection } from '@/components/InquirySection'
import { catalogue, Catalogue } from '@/components/site/Catalogue'
import { operationSite, OperationFrame } from '@/components/site/OperationFrame'
import type { SiteRequest } from '@/components/site/operation-paths'
import { QuoteLedger } from '@/components/site/QuoteLedger'
import { isLegacySite, usesComparison } from '@/lib/builder/legacy'
import { getSitePrices, getSiteProducts, parseLocale } from '@/lib/portal-data'
import { readIndustryCatalogue } from '@/lib/site/industry-read'
import { getThemeTokens } from '@/lib/themes'
import { publicIntake } from '@/lib/intake/public'
import { inquirySite, visitorIntake } from '@/lib/site/intake'
import '@/components/site/portal.css'

export const dynamic = 'force-dynamic'

function heading(site: Parameters<typeof usesComparison>[0], en: boolean) {
  if (!moduleEnabled(site, 'products')) return en ? 'Reference prices' : '参考报价'
  if (usesComparison(site)) return en ? 'Find a material' : '按用途选材'
  return moduleEnabled(site, 'prices') ? (en ? 'Products and prices' : '产品与报价')
    : (en ? 'Product directory' : '产品目录')
}

export async function generateMetadata({ params, searchParams }: SiteRequest): Promise<Metadata> {
  const lang = parseLocale((await searchParams).lang)
  const site = await operationSite((await params).slug, lang, '/products')
  if (!site) return { title: lang === 'en' ? 'Not found' : '未找到页面', description: null }
  return { title: [heading(site, lang === 'en'), site.shortName || site.name].filter(Boolean).join(' | '),
    description: site.tagline || site.overview || null }
}

export default async function SiteProductsPage({ params, searchParams }: SiteRequest) {
  const { slug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const en = lang === 'en'
  const site = await operationSite(slug, lang, '/products')
  if (!site) notFound()

  const path = '/sites/' + slug + '/products'
  const hasProducts = moduleEnabled(site, 'products')
  const compare = hasProducts && usesComparison(site)
  const eligible = isLegacySite(site) && hasProducts && !compare && moduleEnabled(site, 'inquiries')
  // Independent gates. A prices-only listing must not fetch products/categories (or vice versa).
  const [inventory, prices, channel] = await Promise.all([
    hasProducts ? getSiteProducts(site.id, lang) : null,
    moduleEnabled(site, 'prices') ? getSitePrices(site.id, lang) : null,
    eligible ? publicIntake(site.id, lang, 'catalogue') : null,
  ])
  const intake = channel?.kind === 'inquiry' ? visitorIntake(channel) : null
  const canInquire = !!intake?.open && intake.optional.includes('productInterest')
  const targets = inventory && await readIndustryCatalogue(site,lang,inventory.products)
  const data = inventory && catalogue(site.id, inventory.categories, inventory.products, path, sp,targets ?? [])

  return <OperationFrame site={site} lang={lang} route="/products" title={heading(site, en)}
    filters={data?.filters ?? {}} page={data?.result.page ?? 1} finder={compare}
    lead={compare ? (en ? 'Select an application, then open a material to compare its grades.' :
      '选择所需用途，再进入材料档案并排核对牌号。') : undefined}
    afterLegacy={intake && <InquirySection site={inquirySite(site)} intake={intake} lang={lang} sourcePage={path} />}>
    {data && <Catalogue data={data} lang={lang} compare={compare} siteSlug={slug} path={path}
      downloads={moduleEnabled(site, 'downloads')} />}
    {prices && <QuoteLedger prices={prices} siteId={site.id} lang={lang} standalone={!hasProducts}
      canInquire={canInquire} primary={getThemeTokens(site.theme).primary} />}
  </OperationFrame>
}
