import type { DesignInput } from './resolve'
import type { LeadMode, PageRole } from './registry'

export type Locale = 'zh' | 'en'
/** An unavailable preview target has no address. Only the server supplies the reason. */
export type PortalLink = { label: string; href: string; current?: boolean; disabledReason?: string }
export type PortalMenu = PortalLink & {
  children?: readonly PortalMenu[]; contact?: boolean; approvedExternal?: true
  badge?: string; description?: string
}
export type PublicContact = { phone?: string; email?: string; address?: string; hours?: string }
export type ImageView = {
  src: string
  alt: string
  /** Intrinsic pixels from the same approved Media record; never infer a rendition. */
  width?: number
  height?: number
  focalX?: number
  focalY?: number
}
export type PortalImage = ImageView & {
  phone?: { src?: string; width?: number; height?: number; focalX?: number; focalY?: number }
}
/** Server-resolved views are final. A null view keeps the text on that device
 * even when another view of the same slot is available. */
export type PlacedImage = (ImageView | { src: null; alt: '' }) & {
  tablet: ImageView | null
  phone: ImageView | null
}
export interface PortalItem {
  title: string
  bulletinType?: 'procurement' | 'disclosure'
  seriesCode?: string
  href?: string
  disabledReason?: string
  summary?: string
  date?: string
  eyebrow?: string
  image?: PortalImage | null
  caption?: string
  anchor?: string
}
export interface BlockBinding {
  specification?: { name:string; sheet:import('../site/materials/technical-contract').PublicTechnicalSheet; href?:string }
  credentials?: readonly import('../trust/certificate').PublicCertificate[]
  finder?: PortalSearch
  documentLibrary?: string
  citation?:{label:string;href:string}
  highlights?:readonly Omit<import('../builder/enterprise-contract').PublicFact,'id'|'order'>[]
  members?:import('../builder/enterprise-public').PublicUnit[]
  departments?:readonly import('../intake/contract').ContactCard[]
  samples?:readonly PortalItem[]
  categories?: readonly PortalLink[]
  /** Only public, approved references; absence is not an instruction to fall back to the raw ID/URL. */
  image?: PortalImage | PlacedImage | null
  locations?: Readonly<Partial<Record<'left' | 'right', {
    title: string; image?: PlacedImage; action?: PortalLink
  }>>>
  action?: PortalLink
  secondary?: PortalLink
  items?: readonly PortalItem[]
  news?: {layout:import('../builder/news-contract').NewsRules['layout'];brand?:import('./brand-assets').BrandKey}
  /** Asset/target projections indexed by the immutable ID of a legacy slide or item. */
  rows?: Readonly<Record<string, Pick<BlockBinding, 'image' | 'action' | 'secondary'>>>
  /** Optional approved anchor e.g. a department address. */
  anchor?: string
  /** A complete directory shows an empty state. Empty recommendations disappear. */
  directory?: { clear?: PortalLink; message?: string }
  /** Only approved measurements. Do not derive measurements or document links from public images. */
  facts?: readonly { label: string; value: string | number; unit: string; date: string; source: string }[]
}
export interface PortalFilter {
  name: 'category' | 'use' | 'app' | 'tab' | 'grade' | 'year'
  label: string
  value?: string
  options: readonly { value: string; label: string }[]
}
export interface PortalSearch {
  itemLabel?: string
  /** Canonical root-relative path without query. GET replaces query; locale is preserved separately. */
  action: string
  disabledReason?: string
  query?: string
  label?: string
  fields?: readonly PortalFilter[]
  clear?: PortalLink
}
export interface PortalDirectory {
  search?: PortalSearch
  tabs?: readonly PortalLink[]
  groups: readonly { heading?: string; items: readonly PortalItem[]; variant?: 'rows' | 'gallery' }[]
  total?: number
  page?: number
  pageCount?: number
  previous?: PortalLink
  next?: PortalLink
  first?: PortalLink
  empty?: string
}
export interface PortalComparison {
  caption: string
  /** Input order is presentation only. Look up values by code, never by column index. */
  columns: readonly { code: string; label?: string; href?: string }[]
  rows: readonly {
    id?: string
    original?: import('../site/materials/grade-matrix').OriginalValues
    indicator: string
    unit?: string | null
    method?: string | null
    values: Readonly<Record<string, string | number | null | undefined>>
  }[]
}
export interface PortalSite extends DesignInput {
  displayMode?:'preview'|'live'
  fullCover?:boolean
  starterKey?: 'blank' | 'brand' | 'catalog' | 'services'
  tagline?: string
  name: string
  shortName?: string | null
  home: string
  homeDisabledReason?: string
  logo?: PortalImage | null
  identity?: import('./brand-contract').PublicBrand
  ruilaiLinks?:import('../../components/site/ruilai-d/model').RuilaiLinks
  carbonLinks?:import('../../components/site/carbon-d/model').CarbonLinks
  groupLinks?: {
    news?:PortalLink; journal?:PortalLink; gallery?:PortalLink; contact?:PortalLink
    people:PortalMenu[]; services:PortalLink[]; legal:PortalLink[]; compact:boolean
  }
  contact?: PublicContact
  registration?: import('../builder/filing').PublicFiling
  channels?: import('../builder/channels-contract').PublicChannels
  filingPending?: boolean
  navigation?: readonly PortalMenu[]
  footerLinks?: readonly PortalMenu[]
  footerText?: string
  enabledModules?: Readonly<Record<string, unknown>> | null
  alternate?: PortalLink
  /** Scoped only by an authorized anonymous public read. Omit in every draft preview. */
  searchScope?: string
}
export interface PortalPageModel {
  title: string
  /** The remaining public content when the page has placed its units in a section. */
  enterpriseSupplement?:import('../builder/enterprise-public').PublicEnterprise|null
  ruilai?: {scene:string;preview:boolean}
  carbon?: {scene:string;preview:boolean;feature?:import('../../components/site/carbon-d/model').CarbonFeature}
  group?: {
    scene:string
    preview:boolean
    enterprise?:import('../builder/enterprise-public').PublicEnterprise
  }
  /** Read-only, signed preview. Related items have labels but no live actions. */
  special?: {key?:string;title:string;body:string;image?:ImageView;links:string[]}[]
  pageRole: PageRole
  leadMode?: LeadMode
  layout: readonly unknown[]
  /** A placed or intentionally hidden archive replaces the historical page-end slot. */
  positionsFootage?: boolean
  breadcrumbs?: readonly PortalLink[]
  back?: PortalLink
  description?: string
  eyebrow?: string
  source?: string
  date?: string
  finder?: PortalSearch
  directory?: PortalDirectory
  comparison?: PortalComparison
  notice?: string
  state?: 'missing-translation' | 'not-found' | 'unavailable' | 'error'
}
/** SSR only. The calling service must authorize tenant, state, language, modules and attachments first.
 * Project *only* visible localized block data. Never spread records into client components.
 * Use the same entry for signed preview and published pages, without sharing query results between them. */
export interface PortalPageProps {
  lang: Locale
  site: PortalSite
  page: PortalPageModel
  bindings?: Readonly<Record<string, BlockBinding>>
}
