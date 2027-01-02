import { resolveImage, slotsOf, validImageBlock } from '../builder/image-slots'
import { resolveBlockMotion, type MotionConfig } from '../motion/options'
import { catalogueView } from '../site/catalogue-contract'
import { displayOf, editorialVariants, hasItems } from './showcase'
import { readingLines, record, words } from './text'
import type { BlockType as StandardType, StandardBlock } from './block-contracts'
import type { DesignV1 } from './resolve'
import type { Showcase } from './showcase'
export { pageTemplates } from './page-templates'

const roles = ['home', 'standard', 'contact', 'feature'] as const
const leadModes = ['auto', 'story', 'finder', 'split', 'gallery', 'none'] as const
export type PageRole = typeof roles[number]
export type LeadMode = typeof leadModes[number]
export type Dependency = 'media' | 'pages' | 'products' | 'news' | 'procurement' | 'customForms' | 'certificates' | 'footprint' | 'careers' | 'downloads'
export type LayoutIssue = { path: string; code: string; message: string; severity: 'error' | 'warning' }
export type LayoutRequest = {
  layout: readonly unknown[]
  pageRole: PageRole
  locale?: 'zh' | 'en'
  leadMode?: LeadMode
  /** Resolved from the site, never from a block's editable fields. */
  catalogStarter?: boolean
  /** Visitor rows have already been projected to display-only bindings. */
  projected?: boolean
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
  contentList: describe('contentList', '内容索引', ['rows', 'gallery', 'featuredAndList', 'threeColEditorial', 'minimalDateRows', 'procurementSplit', 'precisionTwoCol', 'categoryFourCol'], ['title', 'source', 'limit', 'items', 'catalogView'], '推荐收起，目录提供重置'),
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

// P03 describes contracts. Their executors are the same allow-listed layouts,
// site shell and contact placement that preview, release and restore already use.
// A read-only historical executor never becomes a new studio write permission.
export const blockCategories = ['首屏与导语','产品与数据','行业与叙事','动态内容联动','转化与联络','页眉与页脚'] as const
export type StandardVariant<T extends StandardType> = Extract<StandardBlock, {type:T}>['variant']
type NewsVariant = Extract<StandardVariant<'newsFeed'>,'featuredAndList'|'threeColEditorial'|'minimalDateRows'>
export function newsLayoutFor(variant:unknown) {
  return variant === 'featuredAndList' ? 'lead' as const : variant === 'threeColEditorial' ? 'cards' as const :
    variant === 'minimalDateRows' ? 'list' as const : undefined
}
export type ProductGrid = Extract<StandardVariant<'productCatalog'>,'precisionTwoCol'|'categoryFourCol'>
export function isProductGrid(variant:unknown):variant is ProductGrid {
  return variant === 'precisionTwoCol' || variant === 'categoryFourCol'
}
export function listVariantIssue(variant:unknown,source?:unknown) {
  if (newsLayoutFor(variant) && source !== 'news') return '头条与列表、三列画报、日期行只能使用本站新闻。'
  if (variant === 'procurementSplit' && source !== 'procurement') return '招采双栏只能使用本站招采与公示。'
  if (isProductGrid(variant) && source !== 'products') return '精密双列卡、四列分类索引只能使用本站产品与服务档案。'
}
type Runtime =
  | { blockType:'intro'; variant:'split'|'text'|'locations'; showcase?:Showcase; tone?:'dark'|'light' }
  | { blockType:'contentList'; variant:'rows'|'gallery'; source:'products'|'news'|'procurement'; limit:number; catalogView?:{order:'category'|'recommended'} }
  | { blockType:'contentList'; variant:'procurementSplit'; source:'procurement'; limit:number }
  | { blockType:'contentList'; variant:NewsVariant; source:'news'; limit:number }
  | { blockType:'contentList'; variant:ProductGrid; source:'products'; limit:number; catalogView?:{order:'category'} }
  | { blockType:'mediaFigure'; variant:'wide' }
  | { original:BlockType }
  | { intakePlacement:'contact' }
  | { header:DesignV1['shell']['header'] } | { footer:DesignV1['shell']['footer'] }
export type StandardLayout = { label:string; runtime:Runtime }

export function standardModule(runtime:Runtime) {
  if (!('blockType' in runtime)) return
  if (runtime.blockType==='contentList') return runtime.source
  if (runtime.blockType!=='intro') return
  switch (runtime.showcase?.kind) {
    case 'usageFinder':
    case 'samples':
    case 'specComparison': return 'products'
    case 'resourceSearch': return 'downloads'
    case 'honorsCredentials': return 'certificates'
  }
}
type StandardDescriptor<K extends StandardType> = {
  type:K
  label:string
  category:typeof blockCategories[number]
  variants:Record<StandardVariant<K>,StandardLayout>
  sources:readonly string[]
  fields:readonly (keyof Extract<StandardBlock, {type:K}>)[]
  origin:string
}
const intro = (label:string, kind:Showcase['kind'], tone?:'dark'|'light'):StandardLayout =>
  ({label,runtime:{blockType:'intro',variant:'split',showcase:{kind},...(tone && {tone})}})
const editorialSection = (label:string,kind:keyof typeof editorialVariants):StandardLayout =>
  ({label,runtime:{blockType:'intro',variant:'split',showcase:{kind,sectionVariant:editorialVariants[kind],
    ...(kind==='related' && {sourceMode:'enterpriseUnits'})}}})
const list = (label:string,source:'products'|'news'|'procurement',variant:'rows'|'gallery',order?:'category'|'recommended'):StandardLayout =>
  ({label,runtime:{blockType:'contentList',source,variant,limit:source==='products'?8:5,...(order && {catalogView:{order}})}})
const comparison = (label:string,sectionVariant:StandardVariant<'specComparison'>):StandardLayout =>
  ({label,runtime:{blockType:'intro',variant:'split',showcase:{kind:'specComparison',sectionVariant}}})
const credentials = (label:string,sectionVariant:StandardVariant<'honorsCredentials'>):StandardLayout =>
  ({label,runtime:{blockType:'intro',variant:'split',showcase:{kind:'honorsCredentials',sectionVariant,categories:['iso','license','patent','honor']}}})
const documents = (label:string,sectionVariant:StandardVariant<'resourceSearch'>,docCategories:NonNullable<Showcase['docCategories']>):StandardLayout =>
  ({label,runtime:{blockType:'intro',variant:'split',showcase:{kind:'resourceSearch',sectionVariant,docCategories}}})

export const standardBlockRegistry = {
  hero: {
    type:'hero', label:'多形态首屏', category:'首屏与导语', sources:[], fields:['slides','locations'], origin:'恒源股份 GD01',
    variants:{
      fullCarousel:intro('全幅轮播','cover'),
      productFocus:intro('单品图谱','samples'),
      dualLocations:{label:'双城入口',runtime:{blockType:'intro',variant:'locations'}},
      textMasthead:{label:'纯文字刊头',runtime:{blockType:'intro',variant:'text'}},
    },
  },
  specComparison: {
    type:'specComparison', label:'核心指标对照', category:'产品与数据', sources:['products','technical'],
    fields:['productId','sheetId','columnIds'], origin:'恒源碳材料 CD01',
    variants:{dualUsageCards:comparison('双牌号对照卡','dualUsageCards'), fullMatrixLink:comparison('完整参数入口','fullMatrixLink')},
  },
  productCatalog: {
    type:'productCatalog', label:'产品选型矩阵', category:'产品与数据', sources:['products','prices'],
    fields:['sourceMode','productIds','categoryIds'], origin:'产品与服务目录',
    variants:{
      precisionTwoCol:{label:'精密双列卡',runtime:{blockType:'contentList',source:'products',variant:'precisionTwoCol',limit:8}},
      categoryFourCol:{label:'四列分类索引',runtime:{blockType:'contentList',source:'products',variant:'categoryFourCol',limit:8,catalogView:{order:'category'}}},
      compactTable:list('紧凑表','products','rows'),
      usageFinder:intro('用途快查','usageFinder'),
    },
  },
  statsMetrics: {
    type:'statsMetrics', label:'共享指标墙', category:'产品与数据', sources:['enterprise'], fields:['sharedMetricIds','items'],
    origin:'企业资料与文化',
    variants:{dividerWall:intro('分割线数字墙','measurements'),capacityBars:editorialSection('产能标尺','capacities'),sharedEnterpriseRef:intro('共享数据','figures')},
  },
  newsFeed: {
    type:'newsFeed', label:'新闻与招采流', category:'动态内容联动', sources:['posts'], fields:['postTypes','limit'],
    origin:'新闻与公告',
    variants:{
      featuredAndList:{label:'头条与列表',runtime:{blockType:'contentList',source:'news',variant:'featuredAndList',limit:5}},
      threeColEditorial:{label:'三列画报',runtime:{blockType:'contentList',source:'news',variant:'threeColEditorial',limit:5}},
      minimalDateRows:{label:'日期行',runtime:{blockType:'contentList',source:'news',variant:'minimalDateRows',limit:5}},
      procurementSplit:{label:'招采双栏',runtime:{blockType:'contentList',source:'procurement',variant:'procurementSplit',limit:5}},
    },
  },
  editorialSplit: {
    type:'editorialSplit', label:'图文分栏', category:'首屏与导语', sources:['enterprise','media'], fields:['body','mediaSlotKey','enterpriseSectionKey'],
    origin:'企业概况与文化',
    variants:{mediaLeft:editorialSection('左图右文','overview'),mediaRight:editorialSection('右图左文','chapter'),textColumn:intro('阅读专栏','prose'),cultureStrip:intro('文化方针条','values')},
  },
  processTimeline: {
    type:'processTimeline', label:'工艺与历程', category:'产品与数据', sources:['enterprise'], fields:['steps','milestoneIds'],
    origin:'生产工艺与发展历程',
    variants:{topologyTrack:intro('工艺轨道','sequence'),milestoneTimeline:intro('历程时间轴','timeline')},
  },
  industryShowcase: {
    type:'industryShowcase', label:'产业与应用专题', category:'行业与叙事', sources:['enterprise','special'], fields:['sourceMode','items'],
    origin:'产业布局与行业应用',
    variants:{horizontalAccordion:editorialSection('产业手风琴','disclosure'),applicationStories:intro('应用故事卡','feature'),memberDirectory:editorialSection('成员单位名录','related')},
  },
  mediaGallery: {
    type:'mediaGallery', label:'图片与影像', category:'行业与叙事', sources:['media','footage'], fields:['assetIds','footageCollectionId'],
    origin:'媒体库与厂区导览',
    variants:{singleFigure:{label:'单图与题注',runtime:{blockType:'mediaFigure',variant:'wide'}},plantSwitcher:intro('厂区多图切换','album'),footageArchive:intro('影像相册','footageArchive')},
  },
  honorsCredentials: {
    type:'honorsCredentials', label:'荣誉与资质', category:'行业与叙事', sources:['certificates'], fields:['categories','showValidity'],
    origin:'资质与证书',
    variants:{fourColGrid:credentials('四列资质卡','fourColGrid'),certBadgeStrip:credentials('认证徽章条','certBadgeStrip')},
  },
  resourceSearch: {
    type:'resourceSearch', label:'资料快捷检索', category:'动态内容联动', sources:['documents'], fields:['docCategories','pinnedDocIds'],
    origin:'瑞来新材料 RD01',
    variants:{quickSearchBar:documents('快捷搜索条','quickSearchBar',['tds','msds']),categoryEntryCards:documents('分类入口卡','categoryEntryCards',['brochure','compliance'])},
  },
  contactHub: {
    type:'contactHub', label:'联络与渠道', category:'转化与联络', sources:['sites.contacts','channels','faqs'], fields:['displayScope','departmentIds'],
    origin:'联系页与官方渠道',
    variants:{hqAndDepartments:intro('总部与部门目录','departments'),procurementChannels:intro('采购合作通道','routes'),officialQrLinks:intro('官方渠道','officialQrLinks')},
  },
  intakeForm: {
    type:'intakeForm', label:'商务咨询与表单', category:'转化与联络', sources:['intake','custom-forms'], fields:['mode','customFormId'],
    origin:'联系页受理入口',
    variants:{businessInquiry:{label:'商务询盘',runtime:{intakePlacement:'contact'}},customFormEmbed:{label:'自定义表单',runtime:{original:'embeddedForm'}},localChecklist:intro('本地咨询清单','localChecklist')},
  },
  ctaBanner: {
    type:'ctaBanner', label:'行动横幅', category:'转化与联络', sources:['page-routes'], fields:['title','primaryAction','secondaryAction'],
    origin:'页面导航与引导',
    variants:{navyFullWidth:intro('深底全幅','banner','dark'),subtleDividerStrip:intro('浅色引导条','message','light')},
  },
  siteHeader: {
    type:'siteHeader', label:'站点页眉', category:'页眉与页脚', sources:['sites.navigation','brandIdentity'], fields:['navigationSource','showLanguageSwitch','showSearch'],
    origin:'站点外观与导航',
    variants:{top:{label:'顶部',runtime:{header:'top'}},overlay:{label:'叠加',runtime:{header:'overlay'}},
      masthead:{label:'刊头',runtime:{header:'masthead'}},side:{label:'侧边',runtime:{header:'rail'}}},
  },
  siteFooter: {
    type:'siteFooter', label:'站点页脚', category:'页眉与页脚', sources:['sites.filing','channels'], fields:['showFiling','showOfficialChannels','showFriendLinks'],
    origin:'备案、版权与官方渠道',
    variants:{compact:{label:'简洁',runtime:{footer:'simple'}},directory:{label:'目录',runtime:{footer:'directory'}}},
  },
} satisfies { [K in StandardType]:StandardDescriptor<K> }

export function standardLayout(type:unknown, variant:unknown): StandardLayout | undefined {
  if (typeof type !== 'string' || !Object.hasOwn(standardBlockRegistry,type)) return
  const layouts:Record<string,StandardLayout> = standardBlockRegistry[type as StandardType].variants
  if (typeof variant === 'string' && Object.hasOwn(layouts,variant)) return layouts[variant]
}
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
  let archivePlaced = false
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
    const sourceIssue = type === 'contentList' && listVariantIssue(f.variant,f.source)
    if (sourceIssue) {
      report(path + '/variant', 'BAD_SOURCE', sourceIssue)
      continue
    }
    const show = displayOf(f.showcase)
    if (f.showcase!=null && (!show || type!=='intro' || f.variant==='locations')) {
      report(path+'/showcase','FORMAT','该区段的展示方式或引用无效。')
      continue
    }
    if (f.hidden === true) continue
    if (show?.sectionVariant==='capacityBars' && !request.projected && !show.facts?.length) {
      report(path+'/showcase','FORMAT','请为产能标尺选择至少一项已发布的共享企业数据。')
      continue
    }
    if (show?.kind==='footageArchive') {
      if (archivePlaced) { report(path+'/showcase','FORMAT','本页的影像和选帧相册已放置，请移动已有版块。'); continue }
      archivePlaced = true
    }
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
    if (show?.kind==='honorsCredentials') {
      if (!enabled('certificates')) { report(path+'/showcase','MODULE_OFF','请先开启资质与证书。'); continue }
      dependencies.add('certificates')
    }
    if (show?.kind==='resourceSearch') {
      if (!enabled('downloads')) { report(path+'/showcase','MODULE_OFF','请先开启资料下载。'); continue }
      dependencies.add('downloads')
    }
    if (show?.kind==='specComparison' && !show.specification && !request.projected) {
      report(path+'/showcase','FORMAT','请选择本站核准的技术指标表和 2 至 4 个对照列。')
      continue
    }
    if (show?.kind==='samples' || show?.kind==='specComparison' || show?.kind==='usageFinder') {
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
