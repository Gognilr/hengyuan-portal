import type { BrandKey } from './brand-assets'
import type { PortalSite } from './public-model'

// Paths are build inputs, never derived from a request or a CMS field.
export const portalSheets = {
  news: ['news.css'],
  showcase: ['showcase/display.css', 'showcase/catalogue.css', 'showcase/editorial.css'],
  starter: ['starter.css'],
  group: ['group-d/access.css', 'group-d/group.css'],
  'group-home': ['group-d/home.css'],
  'group-corporate': ['group-d/corporate.css', 'group-d/careers.css'],
  'group-pages': ['group-d/industries.css', 'group-d/journal.css', 'group-d/services.css'],
  'group-news': ['group-d/news.css'],
  // The search dialog and sitemap reuse the resources layout.
  carbon: ['carbon-d/carbon.css', 'carbon-d/navigation.css', 'carbon-d/resources.css'],
  'carbon-home': ['carbon-d/home.css', 'carbon-d/homeHero.css'],
  'carbon-pages': ['carbon-d/corporate.css', 'carbon-d/services.css'],
  'carbon-products': ['carbon-d/catalogue.css'],
  'carbon-detail': ['carbon-d/detail.css', 'carbon-d/detail-table.css'],
  'carbon-modules': ['carbon-d/credentials.css', 'carbon-d/news.css', 'carbon-d/careers.css'],
  ruilai: ['ruilai-d/base.css', 'ruilai-d/navigation.css', 'ruilai-d/search.css', 'ruilai-d/service.css'],
  'ruilai-home': ['ruilai-d/home.css'],
  'ruilai-products': ['ruilai-d/catalogue.css', 'ruilai-d/detail.css'],
  'ruilai-applications': ['ruilai-d/applications.css'],
  'ruilai-corporate': ['ruilai-d/corporate.css', 'ruilai-d/tour.css', 'ruilai-d/research.css'],
  'ruilai-pages': ['ruilai-d/procurement.css', 'ruilai-d/responsibility.css', 'ruilai-d/contact.css'],
  'ruilai-modules': ['ruilai-d/news.css', 'ruilai-d/careers.css'],
} as const

export type PortalSheet = keyof typeof portalSheets
export type PortalSurface = 'home' | 'page' | 'products' | 'detail' | 'module'

const surfaces: Record<BrandKey, Record<PortalSurface, PortalSheet[]>> = {
  group: {
    home: ['group-home'], page: ['group-corporate', 'group-pages'],
    products: [], detail: [], module: ['group-corporate', 'group-news'],
  },
  carbon: {
    home: ['carbon-home'], page: ['carbon-products', 'carbon-pages'],
    products: ['carbon-products'], detail: ['carbon-detail'], module: ['carbon-modules'],
  },
  ruilai: {
    // The text-only RD48 home view shares its product rows with RD05.
    home: ['ruilai-home', 'ruilai-products'],
    page: ['ruilai-products', 'ruilai-applications', 'ruilai-corporate', 'ruilai-pages'],
    products: ['ruilai-products', 'ruilai-applications'], detail: ['ruilai-products'],
    module: ['ruilai-corporate', 'ruilai-modules'],
  },
}

export function portalStyles(site: Pick<PortalSite, 'identity' | 'displayMode' | 'fullCover' | 'enabledModules'>,
  surface: PortalSurface, starter?: PortalSite['starterKey']): PortalSheet[] {
  const sheets: PortalSheet[] = []
  if (site.enabledModules?.news) sheets.push('news')
  if (site.displayMode || site.fullCover) sheets.push('showcase')
  const pack = site.identity?.key
  if (pack && Object.hasOwn(surfaces, pack)) sheets.push(pack, ...surfaces[pack][surface])
  if (starter && !pack && !site.fullCover) sheets.push('starter')
  return sheets
}
