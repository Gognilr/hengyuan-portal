/**
 * N2 本地确定性规则。输入限已解码的向导字段和获准的结构枚举。
 * 返回的 plan 仍须经 SitePlan 共用校验器和服务端授权检查。这里不建站、不保存、不发布。
 */
type Starter = 'blank' | 'brand' | 'catalog' | 'services'
type Theme = 'enterprise-navy' | 'industrial-blue-dark' | 'modern-chemical' | 'editorial-gallery' | 'precision-carbon'

export type OfflineBrief = {
  name: string
  shortName?: string
  slug: string
  brief: string
  starterKey?: string
  theme?: string
  /** 必需能力由操作者列出，不能从一句话推定全部需求已实现。 */
  requirements?: readonly string[]
  referenceKey?: string
}

export type LayoutArea = 'tone' | 'index'
export const layoutAreas: readonly LayoutArea[] = ['tone', 'index']
export function validAreas(value: unknown): value is LayoutArea[] {
  return Array.isArray(value) && value.length > 0 && value.length <= layoutAreas.length &&
    new Set(value).size === value.length && value.every(area => layoutAreas.includes(area))
}

export type LayoutReference = {
  key: string
  active: boolean
  scope: 'layout'
  device: 'desktop' | 'mobile'
  expiresAt: number
  areas?: readonly LayoutArea[]
  /** 人工标注。没有图片、地址、源文件或访问远程站点的接口。 */
  layout: { tone: 'dark' | 'light'; index: 'rows' | 'gallery' }
}

type ReferenceContext = {
  now: number
  device: LayoutReference['device']
  areas?: readonly LayoutArea[]
  /** 由调用方限定为当前操作者、当前站点获授权的本地记录。 */
  grants: readonly LayoutReference[]
}

type Link = { label: string; to: string }
type Block =
  | { type: 'intro'; key: string; variant: 'text'; title: string; motion: 'off'; target?: string }
  | { type: 'richText'; key: string; variant: 'reading'; body: string }
  | { type: 'contentList'; key: string; variant: 'rows' | 'gallery'; title: string; source: 'manual'; limit: number; items: Link[] }
  | { type: 'contentList'; key: string; variant: 'rows'; title: string; source: 'products'; limit: number }

type Page = {
  key: string
  slug: string
  title: string
  role: 'home' | 'standard' | 'contact'
  leadMode: 'none' | 'story' | 'finder'
  blocks: Block[]
}

/** SitePlan v1 输出子集，不用于反向转换已有站点。 */
export type OfflinePlan = {
  schemaVersion: '1.0'
  site: {
    name: string
    shortName: string
    slug: string
    starterKey: Starter
    theme: Theme
    primaryLocale: 'zh'
    locales: ['zh']
    catalogMode: 'standard'
    modules: 'products'[]
  }
  pages: Page[]
  navigation: Link[]
}

type Pending = {
  code: 'FORMAT' | 'CHOOSE_STARTER' | 'CHOOSE_THEME' | 'UNSUPPORTED' | 'REFERENCE_SCOPE'
  path: string
  reason: string
}

const themes: readonly Theme[] = [
  'enterprise-navy', 'industrial-blue-dark', 'modern-chemical', 'editorial-gallery', 'precision-carbon',
]
const defaults: Record<Starter, Theme> = {
  blank: 'enterprise-navy',
  brand: 'modern-chemical',
  catalog: 'industrial-blue-dark',
  services: 'editorial-gallery',
}

function starterFor(brief: string, explicit?: string): Starter | undefined {
  if (explicit !== undefined) {
    if (explicit === 'blank' || explicit === 'brand' || explicit === 'catalog' || explicit === 'services') return explicit
    return
  }
  const hints: [Starter, RegExp][] = [
    ['blank', /空白|只要首页/],
    ['brand', /品牌|企业介绍|关于我们/],
    ['catalog', /产品目录|按用途找|查找产品|查找部件/],
    ['services', /项目|案例|服务展示/],
  ]
  const matches = hints.filter(([, pattern]) => pattern.test(brief))
  return matches.length === 1 ? matches[0][0] : undefined
}

function text(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && Array.from(value).length <= limit
}

function validKey(key: unknown): key is string {
  return text(key, 48) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key)
}

function referenceFor(key: string, context?: ReferenceContext): Partial<LayoutReference['layout']> | undefined {
  if (!context || !validKey(key) || !Number.isSafeInteger(context.now) || context.now < 0) return
  if (context.device !== 'desktop' && context.device !== 'mobile') return
  const found = context.grants.filter(grant => grant.key === key)
  if (found.length !== 1) return
  const grant = found[0]
  if (grant.active !== true || grant.scope !== 'layout' || grant.device !== context.device ||
    !Number.isSafeInteger(grant.expiresAt) || grant.expiresAt <= context.now) return
  // 先验授权，再读描述。只提取枚举，不把参考记录、原文和素材带入计划。
  const layout = grant.layout
  if (!layout || !['dark', 'light'].includes(layout.tone) || !['rows', 'gallery'].includes(layout.index)) return
  const granted = grant.areas ?? layoutAreas
  const selected = context.areas ?? granted
  if (!validAreas(granted) || !validAreas(selected) || selected.some(area => !granted.includes(area))) return
  return {
    ...(selected.includes('tone') && { tone: layout.tone }),
    ...(selected.includes('index') && { index: layout.index }),
  }
}

function draftFor(site: OfflinePlan['site'], index: 'rows' | 'gallery') {
  const home: Page = {
    key: 'home', slug: 'home', title: site.name, role: 'home', leadMode: 'none', blocks: [],
  }
  const plan: OfflinePlan = {
    schemaVersion: '1.0', site, pages: [home], navigation: [{ label: '首页', to: 'home' }],
  }
  const unverified = ['/site/name', '/site/shortName', '/site/slug']
  const starter = site.starterKey
  if (starter === 'blank') return { plan, unverified }

  home.leadMode = starter === 'catalog' ? 'finder' : 'story'
  const intro: Extract<Block, { type: 'intro' }> = {
    key: 'lead', type: 'intro', variant: 'text', title: site.name, motion: 'off',
  }
  home.blocks.push(intro)

  function addPage(key: string, title: string, prompt: string, role: 'standard' | 'contact') {
    const page: Page = {
      key, slug: key, title, role, leadMode: 'none',
      blocks: [{ key: 'text', type: 'richText', variant: 'reading', body: prompt }],
    }
    unverified.push('/pages/' + plan.pages.length + '/blocks/0/body')
    plan.pages.push(page)
    plan.navigation.push({ label: title, to: key })
  }

  if (starter === 'catalog') {
    // /products 是模块专页，不造普通页面，不拿专页路径充当导航的 page key。
    home.blocks.push({
      key: 'catalog', type: 'contentList', variant: 'rows', title: '产品目录', source: 'products', limit: 6,
    })
    unverified.push('/pages/0/blocks/1/source')
  } else if (starter === 'services') {
    addPage('work', '项目档案', '待核：补充可公开的项目介绍。', 'standard')
    intro.target = 'work'
    home.blocks.push({
      key: 'projects', type: 'contentList', variant: index, title: '项目索引',
      source: 'manual', limit: 3, items: [{ label: '查看项目档案', to: 'work' }],
    })
  } else {
    addPage('about', '关于我们', '待核：补充经确认的企业介绍。', 'standard')
    intro.target = 'about'
  }
  addPage('contact', '联系', '待核：补充可公开的联系方式。', 'contact')
  return { plan, unverified }
}

function waiting(...issues: Pending[]) {
  return { state: 'waiting' as const, issues, estimatedCost: 0, candidates: [] as const }
}

export function planOffline(input: OfflineBrief, context?: ReferenceContext) {
  const issues: Pending[] = []
  if (!text(input.name, 80)) issues.push({ code: 'FORMAT', path: '/name', reason: '请填写站名，最多 80 字。' })
  if (input.shortName !== undefined && !text(input.shortName, 32)) {
    issues.push({ code: 'FORMAT', path: '/shortName', reason: '请填写简称，最多 32 字。' })
  }
  if (!validKey(input.slug)) issues.push({ code: 'FORMAT', path: '/slug', reason: '请填写英文小写、数字和短横线组成的站点路径。' })
  if (!text(input.brief, 2000)) issues.push({ code: 'FORMAT', path: '/brief', reason: '请用不超过 2000 字说明主要任务。' })
  if (input.requirements !== undefined && (!Array.isArray(input.requirements) || input.requirements.length > 32)) {
    issues.push({ code: 'FORMAT', path: '/requirements', reason: '请提供不超过 32 项的能力清单。' })
  }
  if (issues.length) return waiting(...issues)

  const starter = starterFor(input.brief, input.starterKey)
  if (!starter) {
    return waiting({ code: 'CHOOSE_STARTER', path: '/starterKey', reason: '请确认空白、品牌、产品目录或项目服务；其他模板暂未定义。' })
  }
  const reference = input.referenceKey === undefined ? undefined : referenceFor(input.referenceKey, context)
  if (input.referenceKey !== undefined && !reference) {
    issues.push({ code: 'REFERENCE_SCOPE', path: '/referenceKey', reason: '需有效的本设备布局授权，或移除参考后手工继续。' })
  }
  const preferred = themes.find(theme => theme === input.theme)
  if (input.theme !== undefined && !preferred) {
    issues.push({ code: 'CHOOSE_THEME', path: '/theme', reason: '请从四种已定义的主题中选择。' })
  }
  const supported = ['text', 'no-image']
  if (starter !== 'blank') supported.push('contact')
  if (starter === 'catalog') supported.push('products')
  if (starter === 'services') supported.push('project-index')
  for (const [i, item] of (input.requirements ?? []).entries()) {
    if (!supported.includes(item)) {
      issues.push({ code: 'UNSUPPORTED', path: '/requirements/' + i, reason: '当前结构未覆盖此能力，请确认替代方案。' })
    }
  }
  if (issues.length) return waiting(...issues)

  const name = input.name.trim()
  const theme = preferred ?? (reference?.tone === 'dark' ? 'industrial-blue-dark'
    : reference?.tone === 'light' ? 'modern-chemical' : defaults[starter])
  const alternative = theme === 'enterprise-navy' ? 'editorial-gallery' : 'enterprise-navy'
  const choices: Theme[] = [theme, alternative]
  const candidates = choices.map(choice => {
    const draft = draftFor({
      starterKey: starter, name, shortName: input.shortName?.trim() ?? Array.from(name).slice(0, 32).join(''),
      slug: input.slug, primaryLocale: 'zh', locales: ['zh'], theme: choice, catalogMode: 'standard',
      modules: starter === 'catalog' ? ['products'] : [],
    }, reference?.index ?? 'rows')
    return {
      ...draft,
      diff: choice === theme ? [] : [{ path: '/site/theme', before: theme, after: choice }],
    }
  })
  return {
    state: 'review' as const,
    estimatedCost: 0,
    issues,
    candidates,
    rationale: {
      starter: input.starterKey === undefined ? 'brief-hint' as const : 'explicit' as const,
      layoutSource: reference ? input.referenceKey : undefined,
      usedTone: Boolean(reference?.tone && !preferred),
      usedIndex: Boolean(reference?.index && starter === 'services'),
      notice: '仅比较同一内容的主题，不解析其余自然语言承诺。请核对需求、授权和全部待核内容。尚未创建或发布站点。',
    },
  }
}
