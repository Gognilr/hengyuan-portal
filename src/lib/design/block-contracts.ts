/**
 * 千屿多站管理平台 — 16 个标准化可复用版块强类型契约（Block Schema）
 * 彻底取代三站硬编码中文字符串匹配，提供缺图 / 无数据 / 缺英文的确定性降级工具。
 */

export type Locale = 'zh' | 'en'
export type BlockTone = 'inherit' | 'light' | 'subtle' | 'dark'
export type BlockDensity = 'inherit' | 'compact' | 'normal' | 'relaxed'
export type BlockMotion = 'none' | 'subtle'

export interface LocalizedText {
  zh: string
  en?: string
}

export interface FocalPoint {
  x: number // 0..100
  y: number // 0..100
}

export interface MediaSlotRef {
  mediaId: string
  alt: LocalizedText
  licenseValidUntil?: string
  focal: {
    desk: FocalPoint
    tablet?: FocalPoint
    phone?: FocalPoint
  }
}

export interface ActionLink {
  label: LocalizedText
  targetType: 'page' | 'collection' | 'external'
  targetIdOrUrl: string
}

export interface BlockEnvelope<TType extends BlockType, TVariant extends string> {
  blockKey: string
  type: TType
  variant: TVariant
  tone: BlockTone
  density: BlockDensity
  motion?: BlockMotion
  hidden?: boolean
  heading?: LocalizedText
  subheading?: LocalizedText
  mediaSlots?: Record<string, MediaSlotRef>
}

/* 1. 首屏与导语类 */
export interface HeroBlock extends BlockEnvelope<'hero', 'fullCarousel' | 'productFocus' | 'dualLocations' | 'textMasthead'> {
  slides: Array<{
    id: string
    title: LocalizedText
    subtitle?: LocalizedText
    mediaSlotKey?: string
    cta?: ActionLink
  }>
  locations?: Array<{ id: string; title: LocalizedText; summary?: LocalizedText; target: ActionLink }>
}

export interface EditorialSplitBlock extends BlockEnvelope<'editorialSplit', 'mediaLeft' | 'mediaRight' | 'textColumn' | 'cultureStrip'> {
  body: LocalizedText
  eyebrow?: LocalizedText
  mediaSlotKey?: string
  caption?: LocalizedText
  enterpriseSectionKey?: string
  highlights?: Array<{ label: LocalizedText; value: LocalizedText }>
  cta?: ActionLink
}

/* 2. 产品与数据展示类 */
export interface ProductCatalogBlock extends BlockEnvelope<'productCatalog', 'precisionTwoCol' | 'categoryFourCol' | 'compactTable' | 'usageFinder'> {
  sourceMode: 'all' | 'byCategory' | 'manual'
  categoryIds?: string[]
  productIds?: string[]
  maxItems?: number
  showPriceBadge?: boolean
  showSpecSummary?: boolean
}

export interface SpecComparisonBlock extends BlockEnvelope<'specComparison', 'dualUsageCards' | 'fullMatrixLink'> {
  /** 严禁匹配中文用途名，只认结构化 ID */
  productId: string
  sheetId: string
  columnIds: string[]
  highlightDiffOnly?: boolean
  maxRows?: number
  fullTableRoute?: string
}

export interface StatsMetricsBlock extends BlockEnvelope<'statsMetrics', 'dividerWall' | 'capacityBars' | 'sharedEnterpriseRef'> {
  sharedMetricIds?: string[]
  items?: Array<{ id: string; label: LocalizedText; value: string; unit?: LocalizedText }>
  footnote?: LocalizedText
  showSourceDate?: boolean
}

export interface ProcessTimelineBlock extends BlockEnvelope<'processTimeline', 'topologyTrack' | 'milestoneTimeline'> {
  milestoneIds?: string[]
  steps: Array<{
    id: string
    codeOrYear: string
    title: LocalizedText
    summary?: LocalizedText
    mediaSlotKey?: string
    linkedProductIds?: string[]
  }>
}

/* 3. 行业与专题叙事类 */
export interface IndustryShowcaseBlock extends BlockEnvelope<'industryShowcase', 'horizontalAccordion' | 'applicationStories' | 'memberDirectory'> {
  sourceMode: 'manual' | 'enterpriseUnits' | 'specialApps'
  items?: Array<{
    id: string
    title: LocalizedText
    summary?: LocalizedText
    mediaSlotKey?: string
    linkedProductIds?: string[]
  }>
}

export interface MediaGalleryBlock extends BlockEnvelope<'mediaGallery', 'singleFigure' | 'plantSwitcher' | 'footageArchive'> {
  assetIds?: string[]
  footageCollectionId?: string
  aspectRatio?: '16:9' | '4:3' | '3:4'
  showCaptions?: boolean
  showTranscript?: boolean
}

export interface HonorsCredentialsBlock extends BlockEnvelope<'honorsCredentials', 'fourColGrid' | 'certBadgeStrip'> {
  categories: Array<'iso' | 'license' | 'patent' | 'honor'>
  maxItems?: number
  showCertCode?: boolean
  showValidity?: boolean
}

/* 4. 动态内容联动类 */
export interface NewsFeedBlock extends BlockEnvelope<'newsFeed', 'featuredAndList' | 'threeColEditorial' | 'minimalDateRows' | 'procurementSplit'> {
  postTypes: Array<'company_news' | 'industry_news' | 'procurement' | 'disclosure'>
  limit?: number
  showSummary?: boolean
  showDeadline?: boolean
  moreLink?: ActionLink
}

export interface ResourceSearchBlock extends BlockEnvelope<'resourceSearch', 'quickSearchBar' | 'categoryEntryCards'> {
  docCategories: Array<'tds' | 'msds' | 'batch' | 'journal' | 'esg' | 'brochure' | 'compliance'>
  placeholder?: LocalizedText
  pinnedDocIds?: string[]
  showVersionTag?: boolean
}

/* 5. 转化、联络与壳层容器类 */
export interface ContactHubBlock extends BlockEnvelope<'contactHub', 'hqAndDepartments' | 'procurementChannels' | 'officialQrLinks'> {
  displayScope: 'departments' | 'procurement' | 'channels'
  departmentIds?: string[]
  showMapCoordinates?: boolean
  showFaqLink?: boolean
}

export interface IntakeFormBlock extends BlockEnvelope<'intakeForm', 'businessInquiry' | 'customFormEmbed' | 'localChecklist'> {
  mode: 'inquiry' | 'customForm' | 'localChecklist'
  customFormId?: string
  prefillProductId?: string
  privacyNoticeSlug?: string
}

export interface CtaBannerBlock extends BlockEnvelope<'ctaBanner', 'navyFullWidth' | 'subtleDividerStrip'> {
  title: LocalizedText
  summary?: LocalizedText
  primaryAction: ActionLink
  secondaryAction?: ActionLink
}

export interface SiteHeaderBlock extends BlockEnvelope<'siteHeader', 'top' | 'overlay' | 'masthead' | 'side'> {
  navigationSource: 'siteSharedNav'
  showLanguageSwitch?: boolean
  showSearch?: boolean
  sticky?: boolean
}

export interface SiteFooterBlock extends BlockEnvelope<'siteFooter', 'compact' | 'directory'> {
  showFiling: true
  showOfficialChannels?: boolean
  showFriendLinks?: boolean
  showQuickNav?: boolean
}

export type StandardBlock =
  | HeroBlock
  | EditorialSplitBlock
  | ProductCatalogBlock
  | SpecComparisonBlock
  | StatsMetricsBlock
  | ProcessTimelineBlock
  | IndustryShowcaseBlock
  | MediaGalleryBlock
  | HonorsCredentialsBlock
  | NewsFeedBlock
  | ResourceSearchBlock
  | ContactHubBlock
  | IntakeFormBlock
  | CtaBannerBlock
  | SiteHeaderBlock
  | SiteFooterBlock

export type BlockType = StandardBlock['type']

/* ============================================================================
 * 确定性降级渲染工具（缺英文 / 许可过期 / 缺图 / 空数据）
 * ============================================================================ */

export function resolveLocalizedText(
  text: LocalizedText | undefined,
  locale: Locale,
): { value: string; fallbackLang?: 'zh-CN'; missingTranslation: boolean } {
  if (!text) return { value: '', missingTranslation: false }
  if (locale === 'en') {
    if (text.en && text.en.trim().length > 0) {
      return { value: text.en.trim(), missingTranslation: false }
    }
    return { value: text.zh, fallbackLang: 'zh-CN', missingTranslation: true }
  }
  return { value: text.zh, missingTranslation: false }
}

export function isMediaSlotRenderable(slot: MediaSlotRef | undefined, now: Date = new Date()): boolean {
  if (!slot || !slot.mediaId) return false
  if (!slot.licenseValidUntil) return true
  const expiry = new Date(slot.licenseValidUntil)
  return !Number.isNaN(expiry.getTime()) && expiry.getTime() >= now.getTime()
}

export function shouldRenderBlock(opts: {
  block: StandardBlock
  isStudioPreview: boolean
  hasBoundData: boolean
}): { render: boolean; showStudioEmptyPlaceholder: boolean } {
  if (opts.block.hidden) {
    return { render: false, showStudioEmptyPlaceholder: false }
  }
  if (!opts.hasBoundData) {
    return opts.isStudioPreview
      ? { render: true, showStudioEmptyPlaceholder: true }
      : { render: false, showStudioEmptyPlaceholder: false }
  }
  return { render: true, showStudioEmptyPlaceholder: false }
}
