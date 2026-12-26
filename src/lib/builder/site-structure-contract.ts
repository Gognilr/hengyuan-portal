import type { SitePlanV1 } from './site-plan-contract'

type Site = SitePlanV1['site']
type Page = SitePlanV1['pages'][number]
type Module = Site['modules'][number]
type Link = { to: string; label: string }
export type CopyFrom = { siteId: string; basis: string; expiresAt: number }
export type StructureBlock = {
  hidden: boolean
  tone: 'inherit' | 'light' | 'dark'
  density: 'inherit' | 'normal' | 'airy' | 'compact'
  motion: 'off' | 'reveal' | 'strata' | 'ribbon'
} & (
  | { type: 'intro'; variant: 'split' | 'text' | 'locations'; target?: string; left?: string; right?: string }
  | { type: 'richText'; variant: 'reading' }
  | { type: 'mediaFigure'; variant: 'wide' | 'portrait' }
  | { type: 'contactInfo'; variant: 'inline' | 'columns' }
  | { type: 'contentList'; variant: 'rows' | 'gallery'; limit: number
      source: 'pages' | 'manual' | 'products' | 'news' | 'procurement'; items: Link[] }
)
export type SiteStructure = {
  copyFrom: CopyFrom
  revision: number
  starter: Site['starterKey']
  theme: Site['theme']
  pages: (Omit<Page, 'blocks'> & { blocks: StructureBlock[] })[]
  navigation: SitePlanV1['navigation']
  excluded: number
}

export function requiredModules(structure: SiteStructure, omit: string[]) {
  const required = new Set<Module>()
  for (const page of structure.pages) {
    if (omit.includes(page.key)) continue
    if (page.leadMode === 'finder') required.add('products')
    for (const block of page.blocks) {
      if (block.type === 'contentList' && block.source !== 'manual' && block.source !== 'pages') required.add(block.source)
    }
  }
  return [...required]
}

// The ordinary plan carries the destination and selected shells only. The
// server resolves empty slots independently of the browser and P06 media keys.
export function structurePlan(structure: SiteStructure, site: Site, omit: string[]): SitePlanV1 {
  const included = (link: Link) => !omit.includes(link.to)
  const pages = structure.pages.filter(page => !omit.includes(page.key)).map(page => ({ ...page, blocks: [] }))
  const modules = [...new Set([...site.modules, ...requiredModules(structure, omit)])]
  return {
    schemaVersion: '1.0', site: { ...site, starterKey: structure.starter, modules }, pages,
    navigation: structure.navigation.filter(included).map(link => ({
      label: link.label, to: link.to, children: (link.children ?? []).filter(included),
    })),
  }
}
