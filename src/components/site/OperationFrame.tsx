import React, { cache, type ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { moduleEnabled } from '@/access/publicSite'
import { SiteHeader } from '@/components/SiteHeader'
import { SiteFooter } from '@/components/SiteFooter'
import { isLegacySite } from '@/lib/builder/legacy'
import type { Locale, PortalSite } from '@/lib/design/public-model'
import { resolveDesign } from '@/lib/design/resolve'
import { records, words } from '@/lib/design/text'
import { getAllSites, getSiteBySlug, siteSwitches } from '@/lib/portal-data'
import { memberTargets } from '@/lib/site/operation-lists'
import { getPublicSiteShell } from '@/lib/site/queries'
import { listingPresentation } from '@/lib/site/portal-presentation'
import { routeEnabled, validSlug } from '@/lib/site/routes'
import { resolveSiteHref } from '@/lib/themes'
import { isPublicPath } from './links'
import { listingHref, type ListingFilters } from './operation-paths'
import { PortalFrame } from './PortalPage'
import { palette } from './surface'

type ModulePath = '/products' | '/news'
type Site = NonNullable<Awaited<ReturnType<typeof getSiteBySlug>>>

/** Public mode only. Neither request cookies nor arbitrary preview parameters enter a listing. */
export const operationListing = cache(async (slug: string, lang: Locale, route: ModulePath) => {
  if (!validSlug(slug)) return null
  const site = await getSiteBySlug(slug, lang)
  if (!site || site.slug !== slug || site._status !== 'published' || site.siteStatus !== 'active' ||
    !routeEnabled(site, route.slice(1)) || resolveDesign(site).kind === 'unsupported') return null
  if (isLegacySite(site)) return { site, shell: null, presentation: null }
  // Metadata, listing and the generic frame must use the same published shell.
  const shell = await getPublicSiteShell(slug, lang, route)
  const presentation = shell && listingPresentation(site, shell)
  return shell && presentation ? { site, shell, presentation } : null
})

export function legacyHeader(site: Site, lang: Locale) {
  const root = '/sites/' + site.slug
  function item(row: Readonly<Record<string, unknown>>) {
    const label = words(row.label)
    const raw = words(row.href)
    if (raw === '#inquiry' && !moduleEnabled(site, 'inquiries')) return []
    // An old home anchor must not target a non-existent form on an archive.
    // External links still require an explicit, verified destination type (P04/D3).
    const href = raw === '#inquiry' ? root + raw : raw
    const target = resolveSiteHref(site.slug, href, lang)
    const path = target.split(/[?#]/, 1)[0]
    if (!label || !href || !isPublicPath(target) ||
      (path !== root && !path.startsWith(root + '/') && !target.startsWith('#'))) return []
    return [{ label, href, description: words(row.description) }]
  }
  const navigation = records(site.navigation).flatMap(row =>
    item(row).map(link => ({ ...link, children: records(row.children).flatMap(item) })))
  return {
    slug: site.slug, shortName: words(site.shortName) || words(site.name), domain: words(site.domain),
    logo: isPublicPath(site.logo?.url) ? { url: site.logo.url, background: site.logo.background } : null,
    theme: site.theme, navigation,
    enabledModules: { search: moduleEnabled(site, 'search'), bilingual: moduleEnabled(site, 'bilingual') },
  }
}

export async function OperationFrame({ site, shell, lang, route, title, filters, page, children, lead, finder, afterLegacy }: {
  site: Site; shell: PortalSite | null; lang: Locale; route: ModulePath; title: string; children: ReactNode
  filters: ListingFilters; page: number; lead?: string; finder?: boolean; afterLegacy?: ReactNode
}) {
  const root = '/sites/' + site.slug
  const en = lang === 'en'
  const starterFinder = !finder && route === '/products' && site.designVersion === 'v1' && !site.identity?.key &&
    site.starterVersion === 1 && site.starterKey === 'catalog' && moduleEnabled(site,'products')
  const body = <>
    <nav className="hyb-wrap hyp-crumbs" aria-label={en ? 'Breadcrumbs' : '面包屑'}>
      <a href={listingHref(root, lang)}>{en ? 'Home' : '首页'}</a>
      <span aria-current="page">{title}</span>
    </nav>
    <header className="hyb-wrap hyp-title" id={finder || starterFinder ? 'material-finder' : undefined}
      tabIndex={starterFinder ? -1 : undefined}>
      <h1 id={finder ? 'material-finder-title' : undefined}>{title}</h1>
      {lead && <p>{lead}</p>}
    </header>
    {children}
  </>
  if (!isLegacySite(site)) {
    if (!shell) notFound()
    const alternate = shell.alternate && {
      ...shell.alternate, href: listingHref(root + route, en ? 'zh' : 'en', filters, page),
    }
    return <PortalFrame lang={lang} site={{ ...shell, alternate }}
      surface={route === '/products' ? 'products' : 'module'}>{body}</PortalFrame>
  }

  // Keep legacy chrome. Its client island receives only public navigation and display fields.
  const design = resolveDesign(site)
  if (design.kind !== 'legacy') notFound()
  const t = design.tokens
  const all = await getAllSites(lang)
  const members = new Set(memberTargets(site, all, lang).map(row => row.slug))
  const targets = siteSwitches(site, all.filter(row => members.has(row.slug) || row.slug === site.slug))
  const header = legacyHeader(site, lang)
  return <>
    <SiteHeader site={header} allSites={targets} lang={lang} overlayHero={false}
      selectedGrades={route === '/products' ? filters.grade : undefined} />
    <main className="hyb-frame hyp-portal hyp-legacy-list" lang={en ? 'en' : 'zh-CN'}
      style={palette({ paper: t.pageBg, ink: t.pageText, action: t.primary, onAction: '#fff', accent: t.accent })}>
      {body}
    </main>
    {afterLegacy}
    <SiteFooter site={{ ...site, navigation: header.navigation }} allSites={targets} lang={lang} />
  </>
}
