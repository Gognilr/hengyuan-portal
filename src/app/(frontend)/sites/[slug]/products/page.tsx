import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { moduleEnabled } from '@/access/publicSite'
import { InquirySection } from '@/components/InquirySection'
import { catalogue, Catalogue } from '@/components/site/Catalogue'
import { operationSite, OperationFrame } from '@/components/site/OperationFrame'
import { listingHref, type SiteRequest } from '@/components/site/operation-paths'
import { QuoteLedger } from '@/components/site/QuoteLedger'
import { priceDirectory, RuilaiQuotes } from '@/components/site/RuilaiQuotes'
import { isLegacySite, usesComparison } from '@/lib/builder/legacy'
import { getSitePage, getSitePrices, getSiteProducts, parseLocale } from '@/lib/portal-data'
import { readIndustryCatalogue } from '@/lib/site/industry-read'
import { catalogueTerms, readCatalogueTerms } from '@/lib/site/catalogue-contract'
import { getThemeTokens } from '@/lib/themes'
import { publicIntake } from '@/lib/intake/public'
import { inquirySite, visitorIntake } from '@/lib/site/intake'
import '@/components/site/portal.css'

export const dynamic = 'force-dynamic'

function heading(site: NonNullable<Awaited<ReturnType<typeof operationSite>>>, en: boolean, hasServices = false) {
  if (!moduleEnabled(site, 'products')) return en ? 'Reference prices' : '参考报价'
  const lang = en ? 'en' : 'zh'
  const title = readCatalogueTerms(site.catalogTerms)?.[lang]?.title
  return title || (moduleEnabled(site, 'prices') && !hasServices ? (en ? 'Products and prices' : '产品与报价')
    : catalogueTerms(site,lang,hasServices).title)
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
  const ruilaiPrices = moduleEnabled(site,'prices') && site.identity?.key === 'ruilai'
  // Only the catalogue switch grants product choices, details and categories.
  // The independent quote projection checks its own product stamps privately.
  const [inventory, prices, channel, contact] = await Promise.all([
    hasProducts ? getSiteProducts(site.id, lang) : null,
    moduleEnabled(site, 'prices') ? getSitePrices(site.id, lang) : null,
    eligible ? publicIntake(site.id, lang, 'catalogue') : null,
    ruilaiPrices && hasProducts ? getSitePage(site.id,'contact',lang,undefined,slug,true) : null,
  ])
  const intake = channel?.kind === 'inquiry' ? visitorIntake(channel) : null
  const canInquire = !!intake?.open && intake.optional.includes('productInterest')
  const targets = inventory && await readIndustryCatalogue(site,lang,inventory.products)
  const data = inventory && catalogue(site.id, inventory.categories, inventory.products, path, sp,targets ?? [],lang)
  const copy = catalogueTerms(site,lang,data?.hasServices)
  const directory = ruilaiPrices ? priceDirectory(inventory?.products ?? [],'/sites/'+slug,
    listingHref(path,lang,data?.filters,data?.result.page),lang,sp,
    contact?.pageRole==='contact' && !!contact.title?.trim()) : undefined

  return <OperationFrame site={site} lang={lang} route="/products" title={heading(site, en,data?.hasServices)}
    filters={data?.filters ?? {}} page={data?.result.page ?? 1} finder={compare}
    lead={compare && data?.selectedOptions.length && !data.hasServices ? copy.lead : undefined}
    afterLegacy={intake && <InquirySection site={inquirySite(site)} intake={intake} lang={lang} sourcePage={path} />}>
    {data && <Catalogue data={data} lang={lang} compare={compare} siteSlug={slug} path={path} copy={copy}
      downloads={moduleEnabled(site, 'downloads')} />}
    {prices && <QuoteLedger prices={prices} siteId={site.id} lang={lang} standalone={!hasProducts}
      canInquire={canInquire} primary={getThemeTokens(site.theme).primary}
      ruilai={directory && {directory,Component:RuilaiQuotes}} />}
  </OperationFrame>
}
