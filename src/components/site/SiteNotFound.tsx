import React, { type ReactNode } from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'
import { moduleEnabled } from '@/access/publicSite'
import { positiveId } from '@/access/policy'
import { hasVisiblePublicationText } from '@/lib/builder/publication-language'
import type { Locale } from '@/lib/design/public-model'
import { resolveDesign } from '@/lib/design/resolve'
import { words } from '@/lib/design/text'
import { getSiteBySlug } from '@/lib/portal-data'
import { addressableProducts } from '@/lib/site/product-routes'
import { getPublicErrorShell } from '@/lib/site/queries'
import { decodeRoutePath, isDedicated, pageRouteEnabled, validSlug } from '@/lib/site/routes'
import { resolveSiteHref } from '@/lib/themes'
import { relId } from '@/lib/trust/records'
import type { Site } from '@/payload-types'
import { SiteFooter } from '../SiteFooter'
import { SiteHeader } from '../SiteHeader'
import { errorDirectory } from './error-directory'
import { legacyHeader } from './OperationFrame'
import { listingHref } from './operation-paths'
import { PortalFrame } from './PortalPage'
import { CarbonMissing } from './carbon-d/Navigation'
import { RuilaiAccess } from './ruilai-d/Service'
import { SiteNotFoundBody } from './SiteNotFoundBody'
import { palette } from './surface'

async function catalogueNames(site:Site,lang:Locale) {
  const payload = await getPayload({config})
  const {docs} = await payload.find({
    collection:'products',locale:lang,depth:0,fallbackLocale:false,draft:false,overrideAccess:false,
    context:{publicSiteScope:site.id},pagination:false,limit:0,sort:['name','id'],
    where:{and:[{site:{equals:site.id}},{_status:{equals:'published'}}]},
    select:{site:true,_status:true,slug:true,name:true},
  })
  return addressableProducts(docs,site.id).map(row => words(row.name)).filter(hasVisiblePublicationText).slice(0,5)
}

// A legacy menu can contain a stored path after the Page has been unpublished.
// Resolve its ordinary entries in one anonymous read before passing any labels
// to the client header. Detail links have already passed legacyActions.
async function legacyErrorHeader(site:Site,lang:Locale) {
  const header = legacyHeader(site,lang)
  const root = '/sites/' + site.slug
  const path = (item:{href:string}) => {
    const target = resolveSiteHref(site.slug,item.href,lang).split(/[?#]/,1)[0]
    if (target === root) return ''
    if (!target.startsWith(root + '/')) return
    return decodeRoutePath(target.slice(root.length))?.slice(1)
  }
  const requested = new Set(header.navigation.flatMap(item => [item,...item.children]).map(path)
    .filter((value):value is string => !!value && !isDedicated(value) && pageRouteEnabled(site,value,false)))
  const pages = new Set<string>()
  if (requested.size) {
    const payload = await getPayload({config})
    const {docs} = await payload.find({collection:'pages',locale:lang,draft:false,depth:0,overrideAccess:false,
      limit:0,pagination:false,context:{publicSiteScope:site.id},
      where:{and:[{site:{equals:site.id}},{_status:{equals:'published'}},{slug:{in:[...requested]}}]},
      select:{site:true,_status:true,slug:true,isHome:true,pageRole:true,title:true}})
    for (const row of docs) {
      if (relId(row.site) === site.id && row._status === 'published' && requested.has(row.slug) &&
          !row.isHome && row.pageRole !== 'home' && hasVisiblePublicationText(row.title)) pages.add(row.slug)
    }
  }
  const allowed = (item:{href:string}) => {
    const slug = path(item)
    return slug !== undefined && (slug === '' || isDedicated(slug) || pages.has(slug))
  }
  return {...header,navigation:header.navigation.filter(allowed).map(item => ({...item,children:item.children.filter(allowed)}))}
}

export async function SiteNotFound({ slug,lang,directory,query,neutral }: {
  slug:string; lang:Locale; directory:string; query:URLSearchParams; neutral:ReactNode
}) {
  if (!validSlug(slug)) return neutral
  const site = await getSiteBySlug(slug,lang)
  if (!site || !positiveId(site.id) || site.slug !== slug || site._status !== 'published' ||
      site.siteStatus !== 'active' || (lang === 'en' && !moduleEnabled(site,'bilingual'))) return neutral
  const design = resolveDesign(site)
  if (design.kind === 'unsupported') return neutral
  const root = '/sites/' + slug
  const local = (name:string) => listingHref(root + '/' + name,lang)
  const products = moduleEnabled(site,'products') ? local('products') : undefined
  const downloads = moduleEnabled(site,'downloads') ? local('downloads') : undefined
  if (design.kind === 'v1') {
    const shell = await getPublicErrorShell(slug,lang)
    if (!shell) return neutral
    const menu = shell.navigation ?? []
    const targets = menu.flatMap(item => [item,...(item.children ?? [])])
    const contact = targets.find(item => item.contact)?.href
    const sitemap = targets.find(item => item.href === local('sitemap'))?.href ??
      (design.shell.footer === 'directory' && menu.length ? '#site-footer' : undefined)
    const brand = shell.identity?.key
    const [back,productNames] = await Promise.all([
      errorDirectory(site,lang,directory,query,shell),
      brand === 'ruilai' && products ? catalogueNames(site,lang) : undefined,
    ])
    if (brand==='carbon') return <PortalFrame lang={lang} site={shell}>
      <CarbonMissing site={shell} lang={lang} back={back}/>
    </PortalFrame>
    if (brand==='ruilai') return <PortalFrame lang={lang} site={shell}>
      <RuilaiAccess site={shell} lang={lang} status={404} back={back} productNames={productNames}/>
    </PortalFrame>
    return <PortalFrame lang={lang} site={shell}>
      <SiteNotFoundBody lang={lang} brand={brand} name={shell.shortName || shell.name}
        home={shell.home} products={products} downloads={downloads} searchScope={shell.searchScope}
        contact={contact} sitemap={sitemap} back={back} productNames={productNames} />
    </PortalFrame>
  }
  // Legacy home pages can be rendered without a CMS Page. Never switch
  // languages by copying the broken pathname or arbitrary query parameters.
  const [header,back] = await Promise.all([legacyErrorHeader(site,lang),errorDirectory(site,lang,directory,query)])
  const alternate = header.enabledModules.bilingual ? listingHref(root,lang === 'en' ? 'zh' : 'en') : undefined
  const targets = header.navigation.flatMap(item => [item,...item.children])
  const has = (name:string) => targets.some(item => resolveSiteHref(slug,item.href,lang) === local(name))
  const t = design.tokens
  return <>
    <SiteHeader site={header} alternateHref={alternate} lang={lang} allSites={[]} overlayHero={false} />
    <main className="hyb-frame hyp-portal hyp-legacy-list" lang={lang === 'en' ? 'en' : 'zh-CN'}
      style={palette({paper:t.pageBg,ink:t.pageText,action:t.primary,onAction:'#fff',accent:t.accent})}>
      <SiteNotFoundBody lang={lang} name={header.shortName} home={listingHref(root,lang)}
        products={products} downloads={downloads} contact={has('contact') ? local('contact') : undefined}
        sitemap={has('sitemap') ? local('sitemap') : header.navigation.length ? '#site-footer' : undefined}
        back={back} searchScope={header.enabledModules.search ? slug : undefined} />
    </main>
    <SiteFooter site={{...site,navigation:header.navigation}} allSites={[]} lang={lang} />
  </>
}
