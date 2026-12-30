import {EditionProducts} from '@/components/site/showcase/EditionProducts'
import React from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { moduleEnabled } from '@/access/publicSite'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import { InquirySection } from '@/components/InquirySection'
import { catalogue, Catalogue } from '@/components/site/Catalogue'
import { CarbonCatalogue } from '@/components/site/carbon-d/Catalogue'
import { carbonUse } from '@/components/site/carbon-d/detail-model'
import { RuilaiCatalogue } from '@/components/site/ruilai-d/Catalogue'
import { ApplicationDirectory, SelectionGuide, selectionPage } from '@/components/site/ruilai-d/Applications'
import { ApplicationSupply } from '@/components/site/ruilai-d/ApplicationSupply'
import { readRuilaiCovers } from '@/lib/site/ruilai-products'
import { carbonDirectory } from '@/lib/site/carbon-read'
import { getPublicSiteShell } from '@/lib/site/queries'
import { PortalFrame } from '@/components/site/PortalPage'
import { field } from '@/components/site/operation-paths'
import { operationSite, OperationFrame } from '@/components/site/OperationFrame'
import { listingHref, type SiteRequest } from '@/components/site/operation-paths'
import { QuoteLedger } from '@/components/site/QuoteLedger'
import { priceDirectory, RuilaiQuotes } from '@/components/site/RuilaiQuotes'
import { isLegacySite, usesComparison } from '@/lib/builder/legacy'
import { getSitePage, getSitePrices, getSiteProducts, parseLocale } from '@/lib/portal-data'
import { readIndustryCatalogue, readIndustryPage } from '@/lib/site/industry-read'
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
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const site = await operationSite((await params).slug, lang, '/products')
  if (!site) return hiddenMetadata(lang)
  return siteMetadata(site,sp,'/products')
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
    ruilaiPrices && hasProducts && site.designVersion!=='v1' ? getSitePage(site.id,'contact',lang,undefined,slug,true) : null,
  ])
  const intake = channel?.kind === 'inquiry' ? visitorIntake(channel) : null
  const canInquire = !!intake?.open && intake.optional.includes('productInterest')
  const targets = inventory && await readIndustryCatalogue(site,lang,inventory.products)
  const data = inventory && catalogue(site.id, inventory.categories, inventory.products, path, sp,targets ?? [],lang)
  const copy = catalogueTerms(site,lang,data?.hasServices)
  if (site.designVersion==='v1'&&!en&&hasProducts&&!data?.hasServices&&!moduleEnabled(site,'prices')) {
    const shell=await getPublicSiteShell(slug,lang,'/products')
    if(shell?.fullCover&&shell.enabledModules?.products) return <PortalFrame lang={lang} site={shell}>
      <EditionProducts owner={site} site={shell} sp={sp} title={copy.title}/>
    </PortalFrame>
  }
  if (site.identity?.key==='ruilai' && site.designVersion==='v1') {
    const shell = await getPublicSiteShell(slug,lang,'/products')
    if (shell?.identity?.key!=='ruilai' || !shell.ruilaiLinks) notFound()
    const links = shell.ruilaiLinks
    const tab = field(sp.tab)
    const directory = prices && links.prices ? priceDirectory(inventory?.products ?? [],'/sites/'+slug,
      listingHref(path,lang,{tab:'prices'}),lang,sp,false,links) : undefined
    const ledger = prices && directory && <QuoteLedger prices={prices} siteId={site.id} lang={lang}
      standalone={!!directory.standalone || !inventory} canInquire={false} primary={getThemeTokens(site.theme).primary}
      ruilai={{directory,Component:RuilaiQuotes}}/>
    if (!inventory || !data || tab==='prices' || sp.quoteProduct!==undefined || sp.quoteForm!==undefined) {
      if (!directory || !ledger) notFound()
      const other = en?'zh':'en'
      let alternate = shell.alternate && {...shell.alternate,href:listingHref(path,other,{tab:'prices'})+'#pricing'}
      if (alternate && directory.requested!==undefined) {
        const selected = directory.requested
        const translated = selected && (await getSiteProducts(site.id,other)).products
        const match = translated && priceDirectory(translated,'/sites/'+slug,listingHref(path,other,{tab:'prices'}),
          other,sp,false).requested
        alternate = selected && match && match.id===selected.id && match.revision===selected.revision
          ? {...alternate,href:match.tab} : undefined
      }
      return <PortalFrame site={{...shell,alternate}} lang={lang}>{ledger}</PortalFrame>
    }
    if (!links.products) notFound()
    const applications = tab==='applications'
    const selection = !en && tab==='selection'
    const supply = !en && tab==='supply'
    const step = field(sp.step)
    const guide = selection && selectionPage(links,step)
    const entry = guide && await readIndustryPage(site,guide.slug,lang)
    const application = guide && entry && entry.kind==='application' && entry.data.id===guide.id &&
      entry.data.href===guide.href ? entry.data : undefined
    const filters = {...data.filters,tab}
    const alternate = !selection && !supply && shell.alternate ? {...shell.alternate,
      href:listingHref(path,en?'zh':'en',filters,data.result.page)} : undefined
    const content = applications ? <ApplicationDirectory links={links} lang={lang}/> :
      selection ? <SelectionGuide links={links} step={step} application={application}/> :
      supply ? <ApplicationSupply links={links}/> :
      <RuilaiCatalogue data={data} lang={lang} path={path} sp={sp} links={links}
        images={await readRuilaiCovers(site,lang,inventory.products)}/>
    return <PortalFrame site={{...shell,alternate}} lang={lang}>
      {content}
      {!applications && !selection && !supply && ledger}
    </PortalFrame>
  }
  if (data && inventory && site.identity?.key==='carbon' && site.designVersion==='v1') {
    const shell = await getPublicSiteShell(slug,lang,'/products')
    if (shell?.identity?.key!=='carbon' || !shell.carbonLinks) notFound()
    const tab = field(sp.tab)
    const ledger = prices && <QuoteLedger prices={prices} siteId={site.id} lang={lang} standalone={false}
      canInquire={canInquire} primary={getThemeTokens(site.theme).primary}/>
    if (tab==='prices') {
      if (!ledger) notFound()
      const alternate = shell.alternate && {...shell.alternate,href:listingHref(path,en?'zh':'en',{tab})+'#pricing'}
      return <PortalFrame site={{...shell,alternate}} lang={lang}>{ledger}</PortalFrame>
    }
    // C1 names the three uses independently of the published catalogue's
    // local application IDs. Never replace a real ID, label or explicit app.
    const use = field(sp.use)
    const key = use==='body' ? 'electrode' : use==='joint' ? 'nipple' : use==='anode' ? 'anode' : undefined
    const choices = key && tab==='filter' && !data.label && !field(sp.app)
      ? data.selectedOptions.filter(item=>!item.value.startsWith('page:') && carbonUse(item.label)===key) : []
    const selection = choices.length===1 ? catalogue(site.id,inventory.categories,inventory.products,path,
      {...sp,use:choices[0].value},targets ?? [],lang) : data
    const {records} = await carbonDirectory(site,lang)
    const filters = {...selection.filters,tab,process:field(sp.process),size:field(sp.size)}
    const alternate = shell.alternate && {...shell.alternate,
      href:listingHref(path,en?'zh':'en',filters,selection.result.page)}
    return <PortalFrame site={{...shell,alternate}} lang={lang}>
      <CarbonCatalogue data={selection} lang={lang} path={path} sp={sp} links={shell.carbonLinks}
        records={records.filter(r=>selection.rows.some(row=>Number(row.id)===r.id && row.updatedAt===r.revision))}
        compare={compare} siteSlug={slug} downloads={moduleEnabled(site,'downloads')}/>
      {ledger && <div className="cd-quote-destination">{ledger}</div>}
    </PortalFrame>
  }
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
