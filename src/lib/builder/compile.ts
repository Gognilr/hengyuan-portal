import type { SitePlanV1 } from './site-plan-contract'

import { moduleKeys } from '../site/context'

type Page = SitePlanV1['pages'][number]

/** Never treat imported text as HTML or a serialized editor state. */
export function paragraphs(text: string) {
  const base = { direction: null, format: '', indent: 0, version: 1 }
  return { root: { ...base, type: 'root', children: text.split(/\r\n?|\n/).map(line => ({
    ...base, type: 'paragraph', textFormat: 0, textStyle: '',
    children: line ? [{ type: 'text', version: 1, detail: 0, format: 0, mode: 'normal', style: '', text: line }] : [],
  })) } }
}

export function compileSite({ site }: SitePlanV1) {
  const enabled = new Set<string>(site.modules)
  if (site.locales.length === 2) enabled.add('bilingual')
  return {
    name: site.name, shortName: site.shortName, logoMonogram: site.shortName, slug: site.slug,
    siteStatus: 'staging', _status: 'draft', listed: false,
    theme: site.theme, themeVersion: 1, designVersion: 'v1', colorMode: 'inherit',
    starterKey: site.starterKey, starterVersion: 1, primaryLocale: site.primaryLocale,
    catalogMode: site.catalogMode,
    enabledModules: Object.fromEntries(moduleKeys.map(key => [key, enabled.has(key)])),
  } as const
}

export function compilePage(site: number, page: Page) {
  return {
    site, title: page.title, slug: page.slug, isHome: page.role === 'home',
    pageRole: page.role, leadMode: page.leadMode, intakePlacement: 'none', _status: 'draft',
  } as const
}

function lookup(map: ReadonlyMap<string, number>, key: string) {
  const id = map.get(key)
  if (!id || !Number.isSafeInteger(id) || id < 1) throw new Error('Unresolved builder reference')
  return id
}

export function compileLayout(page: Page, ids: ReadonlyMap<string, number>, media: ReadonlyMap<string, number>) {
  return page.blocks.map(b => {
    const shared = {
      blockType: b.type, blockKey: b.key, variant: b.variant, version: 1, hidden: false,
      motion: { key: b.motion ?? 'off', version: 1, mobile: 'reduce' },
    }
    switch (b.type) {
      case 'intro': return { ...shared, title: b.title, body: b.body,
        targetPageId: b.target && lookup(ids, b.target), media: b.mediaKey && lookup(media, b.mediaKey) }
      case 'richText': return { ...shared, title: b.title, body: paragraphs(b.body) }
      case 'mediaFigure': return { ...shared, media: lookup(media, b.mediaKey), alt: b.alt, body: b.body }
      case 'contentList': return { ...shared, title: b.title, source: b.source, limit: b.limit,
        items: b.source === 'manual' ? b.items.map(item => ({ label: item.label, pageId: lookup(ids, item.to) })) : [] }
      case 'contactInfo': return { ...shared, title: b.title, body: b.body }
    }
  })
}

export function compileNavigation(plan: SitePlanV1, ids: ReadonlyMap<string, number>) {
  const paths = new Map(plan.pages.map(p => [p.key, p.role === 'home' ? '/' : '/' + p.slug]))
  function item({ label, to }: { label: string; to: string }) {
    const href = paths.get(to)
    if (!href) throw new Error('Unresolved builder navigation')
    return { label, pageId: lookup(ids, to), targetKind: 'page', href }
  }
  return plan.navigation.map(n => ({ ...item(n), children: n.children?.map(item) ?? [] }))
}
