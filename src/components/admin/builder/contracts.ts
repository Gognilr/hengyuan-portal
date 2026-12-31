import type { ReactNode } from 'react'
import type { SitePlanV1 } from '../../../lib/builder/site-plan-contract'
import type { NewsSummary } from '../../../lib/builder/news-contract'
import type { TenantUser } from '../../../access/tenantAccess'
import { businessKeys, moduleCatalog } from '../../../lib/site/module-catalog'
import { themeNames } from '../../../lib/builder/workbench-contract'

export type { SitePlanV1 }
export type Locale = 'zh' | 'en'
export type ModuleKey = SitePlanV1['site']['modules'][number]
export type Theme = SitePlanV1['site']['theme']
export type Starter = SitePlanV1['site']['starterKey']
export type Role = NonNullable<TenantUser['role']>
export type BuilderRequest = {
  method: 'POST' | 'PATCH' | 'GET'
  path: string
  body?: unknown
}
export type BuilderReply = { status: number; body: unknown }
export type BuilderTransport = (command: BuilderRequest, signal: AbortSignal) => Promise<BuilderReply>
export type Issue = { path: string; message: string; code: string; severity: 'error' | 'warning' }
export type Enterprise = { id: string; name: string }
export type ManagedSite = Pick<SiteRow, 'id' | 'name' | 'slug' | 'state'> & {
  brandPack?: import('../../../lib/design/brand-assets').BrandKey | null
  enterpriseId: string | null; revision: number
}
export type LifecycleData = { enterprises: Enterprise[]; managedSites: ManagedSite[] }

// Login generation, not the cookie, user ID or bearer token. Change this on every
// identity/access change. No client role or site claims are sent on the wire.
export type Session = {
  scopeKey: string
  roleLabel?: string
  canRecord?: boolean
  tasks?: { hidden: import('../../../lib/builder/workbench-contract').TaskKey[]; version: number }
  // Isolated namespace for the creation wizard. Never store user input.
  publications?: import('./publication-journal').PublicationJournal
  requestNamespace?: string
  draftRedo?: ReturnType<typeof import('./draft-redo').draftRedo>
  account: string
  role: Role
  platform?: {
    superAdmin?: boolean; accounts?: boolean
    create: boolean; directory: boolean; assistant: boolean; lifecycle?: boolean
    editions?: boolean; fleet?: boolean; recovery?: boolean; environment?: boolean
  }
  management?: LifecycleData
  onAccessLost: () => void
}
export type BuilderAccess = {
  session: Session
  request: BuilderTransport
}
export const transferTitles = { exchange:'连接与数据交换', offboard:'站点移交与退出' }
export type TransferKey = keyof typeof transferTitles
export type SiteRow = {
  id: string
  name: string
  slug: string
  locales: Locale[]
  previewLocale?: Locale
  readLocale?: Locale
  state: 'staging' | 'active' | 'paused'
  published: boolean
  listed: boolean
  draftListed?: boolean
  /** An authorized draft difference, not public membership or access. */
  directoryGroupChange?: { current: string | null; draft: string | null }
  hasDrafts: boolean
  permissionLabel: string
  updatedAt: string
  issueCount?: number
  news?: NewsSummary
  // Server-projected capabilities for this exact account + site.
  permissions: {
    links?: boolean
    accounts?: boolean
    footage?: boolean
    documents?: boolean
    qualifications?: boolean
    profiles?: boolean
    units?: boolean
    sharing?: boolean
    journal?: boolean
    tour?: boolean
    application?: boolean
    delivery?: boolean
    technical?: boolean
    prices?: boolean
    procurement?: boolean
    disclosures?: boolean
    supply?: boolean
    edit: boolean
    createPage?: boolean
    withdraw?: boolean
    first?: boolean
    restoreAppearance?: boolean
    historyAppearance?: boolean
    historyNavigation?: boolean
    releaseRules?: boolean
    releaseAudit?: boolean
    quality?: boolean
    runAudit?: boolean
    incident?: boolean
    exchange?: boolean
    offboard?: boolean
    project?: boolean
    proof?: boolean
    redesign?: boolean
    publishIds?: string[]
    preview: boolean
    configure: boolean
    singlePage: boolean
    publish: boolean
    history: boolean
    upload: boolean
    copy: boolean
  }
}
export type DirectorySite = Pick<SiteRow, 'id' | 'name' | 'slug' | 'published' | 'listed'>
export type SiteContext = SiteRow & {
  liveEnglish?: boolean
  revision: number
  theme: Theme
  modules: ModuleKey[]
}
export type PageSummary = {
  id: string
  siteId: string
  slug: string
  title: string
  titleZh?: string
  titleEn?: string
  publishedSlug?: string
  withdrawn?: boolean
  publicLocales?: Locale[]
  oldPaths?: string[]
  role: 'home' | 'standard' | 'contact' | 'feature'
  revision: number
  draft: boolean
  untranslated?: boolean
  references?: string[]
  inNavigation: boolean
  permissions?: {
    readable: boolean; edit: boolean; publish: boolean; withdraw: boolean; restore: boolean; history?: boolean
    previewLocales: Locale[]; readLocales: Locale[]
  }
}
export type MediaChoice = import('../../../lib/builder/media-picker').SiteImageChoice
export type Motion = {
  key: 'off' | 'reveal' | 'strata' | 'ribbon'
  version: 1
  mobile?: 'inherit' | 'reduce' | 'off'
  intensity?: number
  periodMs?: number
}
// A read projection, not a partial Payload record: no hidden joins, business
// records or unapproved files. Existing unknown layouts must remain untouched.
export type EditableBlock = {
  id?: string
  blockKey: string
  blockType: string
  version: number
  variant: string
  hidden: boolean
  title?: string
  body?: string
  targetPageId?: number | null
  alt?: string
  imageSlots?: import('../../../lib/builder/image-slots').ImagePlacement[]
  locations?: import('../../../lib/builder/image-slots').ImageLocation[]
  media?: number | null
  mobileMedia?: number | null
  focalX?: number
  focalY?: number
  mobileFocalX?: number | null
  mobileFocalY?: number | null
  tone?: 'inherit' | 'light' | 'dark'
  density?: 'inherit' | 'normal' | 'airy' | 'compact'
  motion?: Motion
  source?: 'manual' | 'pages' | 'products' | 'news' | 'procurement'
  showcase?: import('../../../lib/design/showcase').Showcase | null
  catalogView?: import('../../../lib/site/catalogue-contract').CatalogueView | null
  limit?: number
  items?: { id?: string; localKey?: string; label?: string | null; pageId: number }[]
}
export type PageFields = {
  title: string
  slug: string
  pageRole?: PageSummary['role']
  intakePlacement?: 'legacy' | 'none' | 'contact'
  pageHero?: { eyebrow?: string; summary?: string }
  featureKind?: 'case' | 'research' | 'application' | 'journalIssue' | null
  relatedProducts?: number[]
  relatedDocuments?: number[]
  leadMode: SitePlanV1['pages'][number]['leadMode']
  layout: EditableBlock[]
}
export type PageSnapshot = {
  displayChoices?:import('../../../lib/design/showcase').DisplayChoices
  groupDesign?:boolean
  starterKey?:Starter
  carbonDesign?:boolean
  ruilaiDesign?:boolean
  positionVersion?: number
  embeddedIntake?: boolean
  id: string
  siteId: string
  revision: number
  locale: Locale
  fields: PageFields
  // The adapter must explicitly attest a lossless v1 round trip. Complex
  // Lexical content and unknown historical rows use the original editor.
  editableLayout: boolean
  // Deliberately outside fields. The draft queue cannot serialize these as a layout.
  lockedBlocks?: { type: import('../../../lib/design/registry').BlockType | null; version: number | null; hidden: boolean }[]
  images?: MediaChoice[]
  imageBasis?: string
  imageIssues?: Issue[]
  canEditShared?: boolean
  canArrange?: boolean
  canReadCatalogue?: boolean
  featureChoices?: import('../../../lib/builder/feature-contract').FeatureChoices
  englishReviewRequired?: boolean
  englishSourceTitle?: string
  assistAvailable?: boolean
  assistUndo?: string
}
export type ReadPage = (target: {
  siteId: string; pageId: string; locale: Locale
}, signal: AbortSignal) => Promise<PageSnapshot | 'denied'>
export type PlanRenderer = (input: { plan: SitePlanV1; theme: Theme; pageKey: string }) => ReactNode
export type BlockRenderer = (input: {
  block: EditableBlock; theme: Theme; locale?: Locale; viewport?: number
  images?: readonly Pick<MediaChoice,'id'|'src'|'alt'>[]
}) => ReactNode
export type CreationReceipt = { siteId: string; enterpriseId?: string; eventId?: string; revision: number; pageIds: Record<string, string> }
export type PageTarget = { kind: 'page' | 'site'; id: string }
export type PublishScope = import('../../../lib/builder/publication-contract').ReleaseScope
export type SelectedTarget = PageTarget & {
  name: string
  slug?: string
  siteId: string
  revision: number
  changes: string[]
}
export type PublicationReceipt = {
  visitorPath: string
  eventId: string
  changeId?: string
  objects: (PageTarget & { state: 'published'; revision: number })[]
}
export type HistoryVersion = {
  versionId: string
  readOnly?: boolean
  restoreLocale?: 'zh'
  restoreImages?: boolean
  siteId: string
  scope: Exclude<PublishScope, 'first'>
  objectId: string
  title: string
  createdAt: string
  author: string
  baseRevision: number
  fields: { label: string; current: string; historical: string; group?: string; blocked?: string }[]
  unavailable: string[]
}

export function canPublish(site: SiteRow, scope: PublishScope, pageId?: string) {
  const grant = site.permissions
  if (scope === 'first') return grant.first === true
  if (scope === 'appearance') return grant.publish
  if (scope === 'navigation' || scope === 'footer') return grant.configure && grant.publish
  return grant.singlePage && !!pageId && (!grant.publishIds || grant.publishIds.includes(pageId))
}
export function canCheckRelease(site: SiteRow, scope: PublishScope, pages: PageSummary[] = [], pageId?: string) {
  if (scope === 'first' ? site.state !== 'staging' || site.published : site.state !== 'active' || !site.published) return false
  if (canPublish(site,scope,pageId)) return true
  if (scope === 'page') return pages.some(p => p.id === pageId && p.siteId === site.id && p.permissions?.edit === true)
  return site.permissions.configure && (scope !== 'first' ||
    pages.length > 0 && pages.every(p => p.siteId === site.id && p.permissions?.edit === true))
}
export function canOpenReleases(site: SiteRow) {
  const p = site.permissions
  return !!(p.publish || p.singlePage || p.first || p.configure || p.edit)
}
export const canRestoreNavigation = (site: SiteRow) =>
  site.permissions.configure && site.permissions.history && site.permissions.restoreAppearance === true
export function canReadHistory(site: SiteRow, scope: HistoryVersion['scope'], page?: PageSummary) {
  const grant = site.permissions
  if (!grant.history) return false
  if (scope === 'page') return page?.siteId === site.id && (page.permissions?.history ?? page.permissions?.restore) === true
  if (scope === 'appearance') return (grant.historyAppearance ?? grant.restoreAppearance) === true
  return grant.historyNavigation ?? canRestoreNavigation(site)
}
export function canRestoreHistory(site: SiteRow, version: HistoryVersion, page?: PageSummary) {
  if (version.readOnly || version.siteId !== site.id || !canReadHistory(site,version.scope,page)) return false
  if (version.scope === 'page') return page?.id === version.objectId && page.permissions?.restore === true
  return version.objectId === site.id && (version.scope === 'appearance' ? site.permissions.restoreAppearance === true : canRestoreNavigation(site))
}
export const language = (locale: Locale) => locale === 'zh' ? '中文' : '英文'
export { themeNames }
export const starterNames: Record<Starter, string> = {
  blank: '空白', brand: '品牌展示', catalog: '产品目录', services: '项目服务',
}
export const moduleNames = Object.fromEntries(businessKeys.map(key => [key, moduleCatalog[key][0]])) as Record<ModuleKey, string>
export const themeKeys = Object.keys(themeNames) as Theme[]
export const moduleKeys: ModuleKey[] = businessKeys
