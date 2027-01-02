import React, { type ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { SiteHeader } from '@/components/SiteHeader'
import { SiteFooter } from '@/components/SiteFooter'
import { isLegacySite } from '@/lib/builder/legacy'
import type { Locale, PortalImage, PortalLink, PortalSite } from '@/lib/design/public-model'
import { words } from '@/lib/design/text'
import { getAllSites, getPostBySlug, getProductBySlug, getSiteBySlug, siteSwitches } from '@/lib/portal-data'
import { publicModuleDetailHref, publicModulePath } from '@/lib/site/module-path'
import { publicFormNames } from '@/lib/site/applications'
import { productFormHref } from '@/lib/site/product-routes'
import { validFormKey } from '@/lib/trust/document-policy'
import { getPublicSiteShell } from '@/lib/site/queries'
import { getThemeTokens } from '@/lib/themes'
import { PortalFrame } from './PortalPage'
import { PublicFigure } from './builder-primitives'
import { validLink } from './links'
import './portal.css'

type Site = NonNullable<Awaited<ReturnType<typeof getSiteBySlug>>>
type Heading = { title: string; summary?: string; eyebrow?: string; meta?: string; image?: PortalImage; crumbs?: readonly PortalLink[] }

export async function PublicModuleFrame({ site, lang, path, publicHeading, legacyHero, children, detail, carbonContent, carbonAlternate,
  ruilaiContent, ruilaiAlternate }: {
  site: Site
  lang: Locale
  path: string
  publicHeading?: Heading
  legacyHero?: ReactNode
  children: ReactNode
  ruilaiContent?: (shell:PortalSite)=>ReactNode
  ruilaiAlternate?: (href:string)=>string|undefined
  carbonContent?: (shell:PortalSite)=>ReactNode
  carbonAlternate?: (href:string)=>string
  // The route has already read this exact published detail under its existing
  // content policy. An English link must not be inferred from a matching slug.
  detail?: { id: number; revision: string; filters?: Record<string, unknown> }
}) {
  const selection = detail?.filters?.form
  const form = path.startsWith('/products/') && validFormKey(selection) ? selection : undefined
  if (isLegacySite(site)) {
    const allSites = siteSwitches(site, await getAllSites(lang))
    const tokens = getThemeTokens(site.theme)
    const grades = path.startsWith('/products/') && detail?.filters?.grade
    let headerSite = site
    if (form && detail && site.enabledModules?.bilingual) {
      const translated = await getProductBySlug(site.id,path.slice('/products/'.length),lang === 'zh' ? 'en' : 'zh',true)
      if (!translated || translated.id !== detail.id || translated.updatedAt !== detail.revision ||
          !publicFormNames(translated.forms).has(form)) {
        headerSite = {...site,enabledModules:{...site.enabledModules,bilingual:false}}
      }
    }
    if (detail && path.startsWith('/news/') && site.enabledModules?.bilingual) {
      const translated = await getPostBySlug(site.id,path.slice('/news/'.length),lang === 'zh' ? 'en' : 'zh')
      if (!translated || translated.id !== detail.id || translated.updatedAt !== detail.revision) {
        headerSite = {...site,enabledModules:{...site.enabledModules,bilingual:false}}
      }
    }
    return <div className="min-h-screen" style={{ backgroundColor: tokens.pageBg, color: tokens.pageText }}>
      <SiteHeader site={headerSite} allSites={allSites} lang={lang} overlayHero={Boolean(legacyHero)} selectedForm={form}
        technicalSelection={path.startsWith('/products/') && detail?.filters?.sheet ?
          {sheet:detail.filters.sheet,column:detail.filters.column,diff:detail.filters.diff} : undefined}
        selectedGrades={Array.isArray(grades) ? grades.filter((code): code is string => typeof code === 'string') : undefined} />
      <main>{legacyHero}{children}</main>
      <SiteFooter site={site} allSites={allSites} lang={lang} />
    </div>
  }
  const route = publicModulePath(path)
  if (!route || (route.kind === 'detail') !== Boolean(detail)) notFound()
  const shell = await getPublicSiteShell(site.slug, lang, path)
  if (!shell) notFound()
  const en = lang === 'en'
  let alternate = shell.alternate
  let missingTranslation = shell.enabledModules?.bilingual === true && !alternate
  if (route.kind === 'detail') {
    alternate = undefined
    if (shell.alternate && detail && Number.isSafeInteger(detail.id) && detail.id > 0) {
      const otherLanguage: Locale = en ? 'zh' : 'en'
      const read = route.module === 'products' ? getProductBySlug : getPostBySlug
      const row = await read(site.id, route.slug, otherLanguage)
      if (row?.id === detail.id && row.slug === route.slug && row._status === 'published' &&
          detail.revision && row.updatedAt === detail.revision &&
          words(route.module === 'products' ? row.name : row.title) &&
          (!form || publicFormNames(row.forms).has(form))) {
        alternate = { label: shell.alternate.label,
          href: productFormHref(publicModuleDetailHref(site.slug, route, otherLanguage, detail.filters),form) }
      } else {
        missingTranslation = true
      }
    }
  }

  if (shell.identity?.key==='carbon' && alternate && carbonAlternate) {
    alternate = {...alternate,href:carbonAlternate(alternate.href)}
  }
  if (shell.identity?.key==='ruilai' && alternate && ruilaiAlternate) {
    const href = ruilaiAlternate(alternate.href)
    alternate = href ? {...alternate,href} : undefined
    if (!href) missingTranslation = true
  }
  const ruilai = site.identity?.key==='ruilai' && shell.identity?.key==='ruilai' && ruilaiContent
    ? ruilaiContent({...shell,alternate}) : undefined
  const carbon = site.identity?.key==='carbon' && shell.identity?.key==='carbon' && carbonContent
    ? carbonContent({...shell,alternate}) : undefined
  return <PortalFrame lang={lang} site={{ ...shell, alternate }}
    surface={route.module === 'products' ? route.kind === 'detail' ? 'detail' : 'products' : 'module'}>
    {!ruilai && !carbon && publicHeading && <>
      <nav className="hyb-wrap hyp-crumbs" aria-label={en ? 'Breadcrumbs' : '面包屑'}>
        <a href={shell.home}>{en ? 'Home' : '首页'}</a>
        {publicHeading.crumbs?.filter(validLink).map((link, i) => <a key={i} href={link.href}>{link.label}</a>)}
        <span aria-current="page">{publicHeading.title}</span>
      </nav>
      <header className="hyb-wrap hyp-title">
        {publicHeading.eyebrow && <p className="hyp-eyebrow">{publicHeading.eyebrow}</p>}
        <h1>{publicHeading.title}</h1>
        {publicHeading.meta && <p className="hyp-meta">{publicHeading.meta}</p>}
        {publicHeading.summary && <p>{publicHeading.summary}</p>}
        {publicHeading.image && <PublicFigure image={publicHeading.image} lead />}
      </header>
    </>}
    {missingTranslation && <p className="hyb-wrap hyp-notice" role="status">
      {en ? 'This page is not available in Chinese yet.' : '该页面的英文版尚未发布。'}
    </p>}
    {ruilai ?? carbon ?? children}
  </PortalFrame>
}
