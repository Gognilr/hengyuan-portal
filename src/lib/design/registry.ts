import { resolveImage, slotsOf, validImageBlock } from '../builder/image-slots'
import { resolveBlockMotion, type MotionConfig } from '../motion/options'
import { catalogueView } from '../site/catalogue-contract'
import { displayOf, hasItems } from './showcase'
import { readingLines, record, words } from './text'

const roles = ['home', 'standard', 'contact', 'feature'] as const
const leadModes = ['auto', 'story', 'finder', 'split', 'gallery', 'none'] as const
export type PageRole = typeof roles[number]
export type LeadMode = typeof leadModes[number]
export type Dependency = 'media' | 'pages' | 'products' | 'news' | 'procurement' | 'customForms' | 'certificates' | 'footprint' | 'careers'
export type LayoutIssue = { path: string; code: string; message: string; severity: 'error' | 'warning' }
export type LayoutRequest = {
  layout: readonly unknown[]
  pageRole: PageRole
  locale?: 'zh' | 'en'
  leadMode?: LeadMode
  /** Resolved from the site, never from a block's editable fields. */
  catalogStarter?: boolean
  enabledModules?: Readonly<Record<string, unknown>> | null
  /** For diagnostics on historic documents only. Production legacy routing stays separate. */
  legacy?: boolean
}

function describe<K extends string>(
  key: K, label: string, variants: readonly string[], fields: readonly string[],
  empty: string, dependency?: Dependency, allowed: readonly PageRole[] = roles,
) {
  return { key, label, version: 1, variants, roles: allowed, fields, empty, dependency }
}

/** Safe to give to the editor. Fields describe controls, not permission to write arbitrary properties. */
export const blockRegistry = {
  intro: describe('intro', '引言', ['text', 'split', 'locations'], ['title', 'body', 'media', 'targetPageId', 'locations', 'imageSlots', 'showcase'], '无图按文字排版'),
  richText: describe('richText', '正文', ['reading'], ['title', 'body'], '不输出空段落'),
  mediaFigure: describe('mediaFigure', '图片与题注', ['wide', 'portrait'], ['media', 'alt', 'body', 'imageSlots'], '撤图保留核准题注'),
  contentList: describe('contentList', '内容索引', ['rows', 'gallery'], ['title', 'source', 'limit', 'items', 'catalogView'], '推荐收起，目录提供重置'),
  contactInfo: describe('contactInfo', '联系说明', ['inline', 'columns'], ['title', 'body'], '不补默认联系方式'),
  heroSlider: describe('heroSlider', '首屏专题', ['story'], ['slides'], '无图保留索引和标题'),
  editorialSplit: describe('editorialSplit', '图文分栏', ['split'], ['eyebrow', 'heading', 'body', 'image', 'imagePosition', 'bullets', 'ctaLabel', 'ctaHref'], '正文独立成栏'),
  ctaBanner: describe('ctaBanner', '行动横幅', ['banner'], ['eyebrow', 'heading', 'description', 'image', 'primaryLabel', 'primaryHref', 'secondaryLabel', 'secondaryHref'], '隐藏无目标操作'),
  featuredProducts: describe('featuredProducts', '精选产品', ['gallery'], ['eyebrow', 'heading', 'description', 'maxItems', 'ctaLabel', 'ctaHref'], '无产品时隐藏', 'products'),
  industryAccordion: describe('industryAccordion', '产业索引', ['index'], ['eyebrow', 'heading', 'description', 'items'], '无图保留文字索引'),
  timeline: describe('timeline', '时间轴', ['rows'], ['eyebrow', 'heading', 'milestones'], '无节点时隐藏'),
  honors: describe('honors', '资质', ['rows'], ['eyebrow', 'heading', 'description', 'items'], '不补发证或下载信息', 'certificates'),
  statsWall: describe('statsWall', '指标', ['figures'], ['eyebrow', 'heading', 'description', 'items', 'styleVariant'], '无核准指标时隐藏'),
  dataAnalytics: describe('dataAnalytics', '数据分析', ['table'], ['eyebrow', 'heading', 'description', 'barChartTitle', 'barChartUnit', 'capacityBars', 'radarTitle', 'radarAxes'], '无依据时不画图'),
  processChain: describe('processChain', '流程', ['steps'], ['eyebrow', 'heading', 'description', 'steps'], '无节点时隐藏'),
  rdInnovation: describe('rdInnovation', '研发专题', ['split'], ['eyebrow', 'heading', 'description', 'image', 'highlights', 'capabilities'], '缺指标保留说明'),
  globalFootprint: describe('globalFootprint', '地区目录', ['rows'], ['eyebrow', 'heading', 'description', 'locations'], '以文字目录替代地图', 'footprint'),
  embeddedForm: describe('embeddedForm', '本站表单', ['contact'], ['eyebrow', 'heading', 'form'], '未核准或关闭则无入口', 'customForms', ['contact']),
} as const

export type BlockType = keyof typeof blockRegistry
export interface PlannedBlock {
  key: string
  type: BlockType
  index: number
  variant: string
  /** Server-bound input; don't pass this object across a client boundary. */
  fields: Readonly<Record<string, unknown>>
  motion: MotionConfig | null
}
export interface LayoutPlan {
  blocks: PlannedBlock[]
  issues: LayoutIssue[]
  dependencies: Dependency[]
  finder: boolean
  finderIndexKey?: string
  leadKey?: string
}
// A visitor renderer alone never makes a row safe for a studio write.
export const editableTypes = ['intro', 'richText', 'contentList', 'mediaFigure', 'contactInfo'] as const satisfies readonly BlockType[]
export type EditableType = typeof editableTypes[number]
export function editableType(type: unknown): type is EditableType {
  return editableTypes.some(key => key === type)
}
export function registeredType(type: unknown): type is BlockType {
  return typeof type === 'string' && Object.hasOwn(blockRegistry, type)
}
export function editableVariant(type: unknown, variant: unknown) {
  return editableType(type) && blockRegistry[type].variants.some(value => value === variant)
}
const listSources = ['manual', 'products', 'news', 'procurement', 'pages'] as const
function member<T extends string>(keys: readonly T[], value: unknown): value is T {
  return keys.some(key => key === value)
}
function hasRef(v: unknown) {
  return !!words(v) || (Number.isSafeInteger(v) && Number(v) > 0) || !!record(v)?.id
}
const screens = ['desk', 'tablet', 'phone'] as const
function visibleMedia(fields: PlannedBlock['fields'], locale: 'zh' | 'en') {
  const slots = slotsOf(fields)
  if (slots.length) return slots.some(slot => screens.some(device => !!resolveImage(fields, slot, locale, device).media))
  // Import plans still refer to a key. Older modules have their own binding fields.
  return hasRef(fields.media) || hasRef(fields.mediaKey) || hasRef(fields.image)
}

/** Non-mutating dependency preflight. Run *before* building a query, not after fetching every collection.
 * Authority, publication, valid relations and scoped links are verified separately by the server. */
export function planLayout(request: LayoutRequest): LayoutPlan {
  const { pageRole, leadMode = 'auto', locale = 'zh', enabledModules, legacy = false } = request
  const issues: LayoutIssue[] = []
  const blocks: PlannedBlock[] = []
  const dependencies = new Set<Dependency>()
  const seen = new Set<string>()
  const enabled = (name: string) => enabledModules?.[name] === true
  function report(path: string, code: string, message: string, warning = false) {
    issues.push({ path, code, message, severity: warning ? 'warning' : 'error' })
  }
  if (!member(roles, pageRole)) report('/pageRole', 'FORMAT', '页面角色不受支持。')
  if (!member(leadModes, leadMode)) report('/leadMode', 'FORMAT', '首屏模式不受支持。')
  const finder = leadMode === 'finder' && enabled('products')
  if (leadMode === 'finder') {
    if (finder) dependencies.add('products')
    else report('/leadMode', 'MODULE_OFF', '目录检索入口需要启用产品与服务。')
  }
  if (!Array.isArray(request.layout)) {
    report('/layout', 'FORMAT', '区块列表格式错误。')
    return { blocks, issues, dependencies: [], finder: false }
  }
  let hero: PlannedBlock | undefined
  for (const [index, input] of request.layout.entries()) {
    const path = '/layout/' + index
    const f = record(input)
    if (!f) { report(path, 'FORMAT', '区块格式错误。'); continue }
    const name = f.blockType ?? f.type
    if (!registeredType(name)) {
      report(path + '/blockType', 'UNKNOWN_BLOCK', legacy ? '未识别的历史区块保留原值。' : '未知区块不能发布。', legacy)
      continue
    }
    const type = name
    const descriptor = blockRegistry[type]
    const native = f.blockType != null
    const ref = f.blockKey ?? f.key ?? f.id
    const key = words(ref) || (typeof ref === 'number' && Number.isSafeInteger(ref) ? String(ref) : '')
    if (!key && editableType(type) && !legacy) { report(path + '/blockKey', 'FORMAT', '区块缺少稳定标识。'); continue }
    const stable = key || 'legacy:' + index
    if (seen.has(stable)) { report(path + '/blockKey', 'DUPLICATE_KEY', '区块标识重复。'); continue }
    seen.add(stable)
    if (f.hidden != null && typeof f.hidden !== 'boolean') {
      report(path + '/hidden', 'FORMAT', '隐藏状态需为布尔值。')
      continue
    }
    if (f.version != null && f.version !== 1) {
      report(path + '/version', 'UNSUPPORTED_VERSION', '区块版本不受支持。', legacy)
      continue
    }
    if (f.catalogView != null && (type !== 'contentList' || f.source !== 'products' || !catalogueView(f.catalogView))) {
      report(path + '/catalogView', 'FORMAT', '产品与服务的展示规则无效，请核对来源和筛选条件。')
      continue
    }
    const show = displayOf(f.showcase)
    if (f.showcase!=null && (!show || type!=='intro' || f.variant==='locations')) {
      report(path+'/showcase','FORMAT','该区段的展示方式或引用无效。')
      continue
    }
    if (f.hidden === true) continue
    const required = show?.kind==='hiring' ? 'careers' : show?.kind==='notices'||show?.kind==='tenders' ? 'procurement' :
      show?.destination
    if (required) {
      if (!enabled(required)) { report(path+'/showcase','MODULE_OFF','请启用对应的业务模块或更换展示方式。'); continue }
      dependencies.add(required)
    }
    if(show?.kind==='matrix') {
      const matrix=show.matrix
      if(!matrix?.rows.length || matrix.columns.some(c=>!c.trim()) ||
          new Set(matrix.columns.map(c=>c.trim())).size!==matrix.columns.length ||
          matrix.rows.some(row=>!row.name.trim()||!row.values.some(v=>v.trim()))) {
        report(path+'/showcase','FORMAT','请填写互不重复的列名、指标名和对应数据。')
        continue
      }
    }
    if (show?.kind==='samples') {
      if (!enabled('products')) { report(path+'/showcase','MODULE_OFF','请先开启产品与服务。'); continue }
      dependencies.add('products')
    }
    if (show?.article) {
      if (!enabled('news')) report(path+'/showcase','MODULE_OFF','请先开启新闻模块或解除关联。')
      else dependencies.add('news')
    }
    if (show?.kind==='item') {
      const parent = request.layout.map(record).find(b=>b?.blockKey===show.parent)
      if (parent?.blockType!=='intro' || !hasItems(displayOf(parent.showcase)?.kind)) {
        report(path+'/showcase','BAD_REFERENCE','请先移除关联内容项或将它们移到其他相册、流程或图文专题中。')
        continue
      }
      if (parent.hidden===true) continue
    }
    if (!descriptor.roles.includes(pageRole)) {
      report(path + '/blockType', 'BAD_PLACEMENT', '受理表单仅可放在联系页。')
      continue
    }
    if (f.variant != null && !member(descriptor.variants, f.variant)) {
      report(path + '/variant', 'FORMAT', '此区块不支持该布局。')
      continue
    }
    const variant = words(f.variant) || descriptor.variants[0]
    if (!validImageBlock(f)) {
      report(path + '/imageSlots', 'FORMAT', '图片位置或取景设置无效，请检查后重新选择。')
    }
    if (type === 'intro' && variant === 'locations') {
      if (hero || leadMode === 'finder') {
        report(path + '/blockType', 'LEAD_CONFLICT', '整页仅允许一个主视觉，请检查首屏模式和轮播。')
        continue
      }
      if (pageRole !== 'home' || blocks.length || leadMode === 'none') {
        report(path + '/variant', 'BAD_PLACEMENT', '双城图位只能用于首页首屏。')
        continue
      }
      const rows = Array.isArray(f.locations) ? f.locations.map(record) : []
      if (rows.length !== 2 || !['left', 'right'].every(key => rows.some(row => row?.key === key))) {
        report(path + '/locations', 'FORMAT', '请分别配置左侧和右侧位置。')
      } else for (const [i, row] of rows.entries()) {
        if (!words(record(row?.title)?.[locale])) report(path + '/locations/' + i + '/title', 'FORMAT', '请填写当前语言的位置标题。')
        if (row?.targetPageId != null) {
          if (typeof row.targetPageId === 'number' && Number.isSafeInteger(row.targetPageId) && row.targetPageId > 0) dependencies.add('pages')
          else report(path + '/locations/' + i + '/targetPageId', 'BAD_REFERENCE', '目标页无效。')
        }
      }
    }
    const flag = descriptor.dependency
    if (flag && !enabled(flag)) {
      report(path + '/blockType', 'MODULE_OFF', '关联模块未开启。')
      continue
    }
    if (descriptor.dependency) dependencies.add(descriptor.dependency)
    if (f.tone != null && !member(['inherit', 'light', 'dark'], f.tone)) {
      report(path + '/tone', 'FORMAT', '无效的区块色面。')
    }
    if (f.density != null && !member(['inherit', 'airy', 'normal', 'compact'], f.density)) {
      report(path + '/density', 'FORMAT', '无效的区块密度。')
    }
    for (const field of ['focalX', 'focalY', 'mobileFocalX', 'mobileFocalY']) {
      const v = f[field]
      if (v != null && (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1)) {
        report(path + '/' + field, 'FORMAT', '图片焦点必须在 0 和 1 之间。')
      }
    }
    const effect = resolveBlockMotion(f.motion, type, variant, f.source)
    if (effect.issue) {
      report(path + '/motion/' + effect.issue, 'INVALID_MOTION', '动效配置不可用，预览改用静帧。', legacy)
    }
    const data: PlannedBlock = { key: stable, type, index, variant, fields: f, motion: effect.motion }
    if (type === 'heroSlider' || type === 'intro' && variant === 'locations') {
      if (hero || leadMode === 'finder') {
        report(path + '/blockType', 'LEAD_CONFLICT', '整页仅允许一个主视觉，请检查首屏模式和轮播。')
      }
      hero ??= data
    }
    if (type === 'intro' || type === 'contentList' || type === 'contactInfo') {
      if (!words(f.title)) report(path + '/title', 'FORMAT', '请输入区块标题。')
    }
    if (type === 'intro' && (f.targetPageId != null || f.target != null)) {
      if (!hasRef(f.targetPageId ?? f.target)) report(path + (native ? '/targetPageId' : '/target'), 'BAD_REFERENCE', '目标页无效。')
      else dependencies.add('pages')
    }
    if (type === 'richText' && !readingLines(f.body).length || type === 'contactInfo' && !words(f.body)) {
      report(path + '/body', 'FORMAT', '请填写可阅读的正文。')
    }
    if (type === 'mediaFigure') {
      const views = native ? screens.map(device => resolveImage(f, 'media', locale, device)) : undefined
      if (views ? views.some(view => !view.media) : !visibleMedia(f, locale)) {
        report(path + (native ? '/media' : '/mediaKey'), 'BAD_REFERENCE', '需要有效的图片。')
      }
      if (views ? views.some(view => !words(view.alt)) : !words(f.alt)) {
        report(path + '/alt', 'FORMAT', '请填写图片的替代文字。')
      }
    }
    if (type === 'contentList') {
      if (!member(listSources, f.source)) { report(path + '/source', 'BAD_SOURCE', '未知内容来源。'); continue }
      if (typeof f.limit !== 'number' || !Number.isInteger(f.limit) || f.limit < 1 || f.limit > 12) {
        report(path + '/limit', 'FORMAT', '索引数量应为 1 至 12 的整数。')
        continue
      }
      if (f.source === 'manual') {
        if (!Array.isArray(f.items) || !f.items.length || f.items.length > 12) report(path + '/items', 'FORMAT', '手工索引需要 1 至 12 条记录。')
        else for (const [i, row] of f.items.entries()) {
          const item = record(row)
          if (!words(item?.label) || !hasRef(item?.pageId ?? item?.to)) report(path + '/items/' + i, 'BAD_REFERENCE', '手工索引需含标题与目标页。')
        }
        dependencies.add('pages')
      } else if (f.source === 'pages' || enabled(f.source)) dependencies.add(f.source)
      else { report(path + '/source', 'MODULE_OFF', '列表来源未开启。'); continue }
    }
    if (visibleMedia(f, locale) || ['slides', 'items'].some(k => Array.isArray(f[k]) &&
      f[k].some((row: unknown) => visibleMedia(record(row) ?? {}, locale)))) dependencies.add('media')
    blocks.push(data)
  }
  const first = blocks[0]
  // The catalogue split is one finder with an illustration in its own media
  // slot. It needs the adjacent product index, never another lead or a legacy
  // image binding. Standalone finders retain the text-only rule.
  const firstTitle = first?.type === 'intro' && !!words(first.fields.title)
  const index = blocks[1]
  const finderIndexKey = request.catalogStarter && !legacy && finder && pageRole === 'home' &&
    firstTitle && first.variant === 'split' && first.fields.blockType === 'intro' && first.fields.version === 1 &&
    !hasRef(first.fields.mediaKey) && !hasRef(first.fields.image) &&
    index?.type === 'contentList' && index.fields.source === 'products'
    ? index.key : undefined
  if (firstTitle && leadMode === 'finder' && !finderIndexKey && (first.variant === 'split' || visibleMedia(first.fields, locale))) {
    report('/layout/' + first.index + '/variant', 'LEAD_CONFLICT', '目录检索首屏不能再叠加图片主视觉。')
  }
  const leadKey = leadMode !== 'none' && (firstTitle || first?.type === 'heroSlider') ? first.key : undefined
  return { blocks, issues, dependencies: Array.from(dependencies), finder, leadKey,
    ...(finderIndexKey && { finderIndexKey }) }
}
