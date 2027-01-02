import { currentThemeVersion, resolveDesign } from '../design/resolve'
import { routeCollisionKey, validOrdinarySlug } from '../site/routes'
import { resolveBlockMotion } from '../motion/options'
import { PlanFormatError, readPlanJson } from './site-plan-input'
import { checkPlanShape, type SitePlanV1 } from './site-plan-schema'

export type { SitePlanV1 } from './site-plan-schema'
export { SITE_PLAN_MAX_BYTES } from './site-plan-input'

type IssueCode =
  | 'FORMAT' | 'HOME_COUNT' | 'DUPLICATE_KEY' | 'PATH_TAKEN' | 'RESERVED_PATH'
  | 'BAD_TARGET' | 'BAD_REFERENCE' | 'MODULE_OFF' | 'MEDIA_SCOPE'

export type SitePlanIssue = { path: string; code: IssueCode; message: string; severity: 'error' }
export type SitePlanResult =
  | { ok: false; issues: [SitePlanIssue] }
  | { ok: true; plan: SitePlanV1; issues: []; summary: {
      pages: number; topLevelNavigation: number; modules: SitePlanV1['site']['modules']; canCreate: true
    } }

function issue(path: string, code: IssueCode, message: string): SitePlanIssue {
  return { path, code, message, severity: 'error' }
}

// A starter plan allocates the home page and ordinary pages only. Existing
// industry landing pages keep their own paths outside the starter contract.
function checkIdentity(pages: SitePlanV1['pages']) {
  const homes = pages.filter(page => page.role === 'home')
  const homePaths = pages.filter(page => page.slug === 'home')
  if (homes.length !== 1 || homePaths.length !== 1 || homes[0] !== homePaths[0]) {
    const i = pages.findIndex(page => (page.role === 'home') !== (page.slug === 'home'))
    const path = i < 0 ? '/pages' : '/pages/' + i + (pages[i].slug === 'home' ? '/role' : '/slug')
    return issue(path, 'HOME_COUNT', '必须恰有一个首页，且首页角色和 home 路径必须属于同一页')
  }

  const keys = new Set<string>()
  for (const [i, page] of pages.entries()) {
    if (keys.has(page.key)) return issue('/pages/' + i + '/key', 'DUPLICATE_KEY', '页面标识重复')
    keys.add(page.key)
    const blocks = new Set<string>()
    for (const [j, block] of page.blocks.entries()) {
      if (blocks.has(block.key)) {
        return issue('/pages/' + i + '/blocks/' + j + '/key', 'DUPLICATE_KEY', '本页区块标识重复')
      }
      blocks.add(block.key)
    }
  }
  const paths = new Set<string>()
  for (const [i, page] of pages.entries()) {
    const key = routeCollisionKey(page.role === 'home' ? '/' : '/' + page.slug)
    if (paths.has(key)) return issue('/pages/' + i + '/slug', 'PATH_TAKEN', '方案内页面路径重复')
    paths.add(key)
  }
  for (const [i, page] of pages.entries()) {
    if (page.role !== 'home' && !validOrdinarySlug(page.slug)) {
      return issue('/pages/' + i + '/slug', 'RESERVED_PATH', '该路径属于业务或系统入口，关闭模块后也不能占用')
    }
  }
}

function* planBlocks(pages: SitePlanV1['pages']) {
  for (const [i, page] of pages.entries()) {
    for (const [j, block] of page.blocks.entries()) {
      yield { block, path: '/pages/' + i + '/blocks/' + j }
    }
  }
}

// Use one projection for the design preview, preflight and the persisted site.
export function planAppearance(site: Pick<SitePlanV1['site'], 'theme' | 'brand' | 'shell'>) {
  return {
    theme: site.theme, themeVersion: currentThemeVersion, designVersion: 'v1',
    ...(site.brand ? {colorMode: 'custom', brandPrimary: site.brand.primary, brandAccent: site.brand.accent} as const
      : {colorMode: 'inherit'} as const),
    ...(site.shell && {shell: site.shell}),
  } as const
}

// P06 priority applies across the whole plan, not separately inside each page.
function firstSemanticIssue({ pages, navigation, site }: SitePlanV1, grants: ReadonlySet<string>) {
  if (site.brand || site.shell) {
    const design = resolveDesign(planAppearance(site))
    const problem = design.issues[0]
    if (problem) {
      const field = problem.field === 'brandPrimary' ? 'brand/primary' : problem.field === 'brandAccent' ? 'brand/accent' : problem.field
      return issue('/site/' + field, 'FORMAT', problem.code === 'low-contrast' ? '品牌主色与主题背景对比度不足' : '请核对品牌色和外观设置')
    }
  }
  const conflict = checkIdentity(pages)
  if (conflict) return conflict
  if (site.starterKey === 'blank' && pages.length !== 1) {
    return issue('/pages', 'FORMAT', '空白建站只创建首页，其他页面可在建站后添加。')
  }

  const keys = new Set(pages.map(page => page.key))
  for (const [i, nav] of navigation.entries()) {
    const path = '/navigation/' + i
    if (!keys.has(nav.to)) return issue(path + '/to', 'BAD_TARGET', '导航须指向方案内页面')
    for (const [j, child] of (nav.children ?? []).entries()) {
      if (!keys.has(child.to)) return issue(path + '/children/' + j + '/to', 'BAD_TARGET', '子导航须指向方案内页面')
    }
  }
  for (const { block, path } of planBlocks(pages)) {
    if (block.type === 'intro' && block.target && !keys.has(block.target)) {
      return issue(path + '/target', 'BAD_REFERENCE', '区块目标须指向方案内页面')
    }
    if (block.type === 'contentList' && block.source === 'manual') {
      for (const [j, item] of block.items.entries()) {
        if (!keys.has(item.to)) return issue(path + '/items/' + j + '/to', 'BAD_REFERENCE', '手工列表须指向方案内页面')
      }
    }
  }

  const enabled = new Set(site.modules)
  if (!enabled.has('products')) {
    if (site.catalogMode === 'compare') return issue('/site/catalogMode', 'MODULE_OFF', '对比模式需要启用产品模块')
    const finder = pages.findIndex(page => page.leadMode === 'finder')
    if (finder >= 0) return issue('/pages/' + finder + '/leadMode', 'MODULE_OFF', '选材入口需要启用产品模块')
  }
  for (const { block, path } of planBlocks(pages)) {
    if (block.type === 'contentList' && block.source !== 'pages' && block.source !== 'manual' &&
        !enabled.has(block.source)) {
      return issue(path + '/source', 'MODULE_OFF', '列表依赖的模块未启用')
    }
  }
  for (const { block, path } of planBlocks(pages)) {
    if ('mediaKey' in block && block.mediaKey && !grants.has(block.mediaKey)) {
      return issue(path + '/mediaKey', 'MEDIA_SCOPE', '媒体不在本次可用范围内')
    }
  }
  for (const { block, path } of planBlocks(pages)) {
    const source = block.type === 'contentList' ? block.source : undefined
    if (resolveBlockMotion(block.motion,block.type,block.variant,source).issue) {
      return issue(path + '/motion', 'FORMAT', '当前区块不支持此动效，请选择适用的效果或静态画面。')
    }
  }
}

/**
 * Offline P06 preflight only. Pass original JSON, not a reserialized request object.
 * Grants must come from this operation's trusted context, never the plan. API-01's
 * canCreate describes plan validity, not permission, a path reservation or publication.
 */
export function parseSitePlan(
  raw: string | Uint8Array, grantedMediaKeys: ReadonlySet<string> = new Set(),
): SitePlanResult {
  let plan: SitePlanV1
  try {
    plan = checkPlanShape(readPlanJson(raw), '')
  } catch (error) {
    if (!(error instanceof PlanFormatError)) throw error
    return { ok: false, issues: [issue(error.path, 'FORMAT', error.message)] }
  }
  const problem = firstSemanticIssue(plan, grantedMediaKeys)
  if (problem) return { ok: false, issues: [problem] }
  return {
    ok: true, plan, issues: [],
    summary: {
      pages: plan.pages.length, topLevelNavigation: plan.navigation.length,
      modules: [...plan.site.modules], canCreate: true,
    },
  }
}
