import type { PayloadRequest } from 'payload'
import { isDeepStrictEqual } from 'node:util'
import { randomBytes } from 'node:crypto'
import { planLayout } from '../design/registry'
import { resolveDesign } from '../design/resolve'
import { moduleKeys } from '../site/context'
import { encodeRouteSlug, pageRouteEnabled, readablePageSlug, reservedRoots, validOrdinarySlug, validSlug } from '../site/routes'
import { assertPagePathAvailable, BuilderStoreError } from './store'
import { paragraphs } from './compile'
import { appearanceKeys } from './operation-scope'
import { brandIssues } from './brand-identity'
import { imageIds, imageIssues, prepareImageWrite, type ImageChange } from './page-images'
import { recoverDraftRows } from './page-draft-effect'
import { readSiteImageMap } from './media-picker'
import { slotsOf } from './image-slots'
import { supportedNavigationDraft } from './draft-effects'
import { byType, canArrange, editableLayout, requireContentOnly, shared } from './editable-layout'
import { validateFeature } from './page-feature'
import {
  fail, fields, needsBilingualGuard, positive, record, scoped, type Issue, type Language, type Obj,
} from './command-utils'

const pageKeys = ['title','slug','pageRole','leadMode','layout','pageHero','seo','intakePlacement']
// API-05, C02. Shared feature metadata has its own checks. It is outside
// the original history-restore field set.
const featureKeys = ['featureKind','relatedProducts','relatedDocuments']
const short = (v: unknown, n: number) => {
  if (v != null && (typeof v !== 'string' || Array.from(v).length > n || /[\uD800-\uDFFF]/u.test(v))) fail('FORMAT')
}
function rows(v: unknown, max: number) {
  if (!Array.isArray(v) || v.length > max) fail('FORMAT')
  return v.map(record)
}
function retainId(entry: Obj, old: Obj[], used: Set<unknown>) {
  if (entry.id == null) return
  if (typeof entry.id !== 'string' || used.has(entry.id) || !old.some(row => row.id === entry.id)) fail('FORMAT')
  used.add(entry.id)
}

/** Scope every relationship, even when a read by a multi-site administrator succeeds. */
export async function checkReferences(req: PayloadRequest, siteId: string, page: Obj, publicOnly = false,
  site?: Obj, mode: 'read'|'draft'|'publish' = 'publish', locale: Language = 'zh') {
  const pages = new Set<number>()
  const layout = rows(page.layout ?? [], 24)
  const media = imageIds(layout)
  for (const item of layout) {
    if (item.targetPageId != null) pages.add(positive(item.targetPageId))
    if (item.blockType === 'intro' && item.variant === 'locations') {
      for (const location of rows(item.locations,2)) if (location.targetPageId != null) pages.add(positive(location.targetPageId))
    }
    if (item.blockType === 'contentList') {
      for (const child of rows(item.items ?? [], 12)) pages.add(positive(child.pageId))
    }
    if (!slotsOf(item).length) for (const field of ['media','mobileMedia']) if (item[field] != null) media.add(positive(item[field]))
  }
  if (page.seo && record(page.seo).ogImage != null) media.add(positive(record(page.seo).ogImage))
  if (pages.size) {
    const docs = await req.payload.find({
      ...scoped(req,locale), collection: 'pages', draft: !publicOnly,
      where: { and: [{ site: { equals: +siteId } }, { id: { in: [...pages] } },
        ...(publicOnly ? [{ _status: { equals: 'published' } }] : [])] }, limit: pages.size,
    })
    if (docs.docs.length !== pages.size || docs.docs.some(target =>
      String(target.site) !== siteId || !pages.has(target.id) || (site &&
        (!pageRouteEnabled(site,target.slug,!!target.isHome) || (target.pageRole === 'home') !== !!target.isHome)))) {
      fail('INVALID_PLAN', '/layout', '目标页面不在本站可用范围内，或所属模块已关闭')
    }
  }
  if (mode === 'read') return []
  const available = await readSiteImageMap(req, siteId, locale, media)
  const issues = imageIssues(layout,available,locale)
  const og = page.seo && record(page.seo).ogImage
  if (og != null && !available.has(positive(og))) fail('INVALID_PLAN','/seo/ogImage','分享图片不可用，请重新选择。')
  if (mode === 'publish' && available.size !== media.size && !issues.length) {
    issues.push({ code:'IMAGE_UNAVAILABLE', path:'/layout', message:'页面仍有失效图片，请核对其他语言与隐藏区段。', severity:'error' })
  }
  return issues
}

function normalizeLayout(input: unknown, old: Obj[], restore: boolean, reinserts: Map<string, unknown>) {
  const used = new Set<unknown>()
  const keys = new Set<string>()
  function bind(row: Obj, prior: Obj[]) {
    if (restore) return
    retainId(row, prior, used)
    if (row.id == null) {
      const id = randomBytes(12).toString('hex')
      if (Object.hasOwn(row,'reinsert')) reinserts.set(id, row.reinsert)
      delete row.reinsert
      row.id = id
      used.add(id)
    } else if (Object.hasOwn(row, 'reinsert')) fail('FORMAT')
  }
  return rows(input, 24).map(b => {
    const type = b.blockType
    if (typeof type !== 'string' || !Object.hasOwn(byType, type) || !validSlug(b.blockKey) ||
        keys.has(b.blockKey) || b.version !== 1) fail('FORMAT')
    keys.add(b.blockKey)
    const allowed = [...shared,...byType[type]]
    const row = restore ? Object.fromEntries(Object.entries(b).filter(([k]) => allowed.includes(k))) : { ...fields(b, [...allowed,'reinsert']) }
    const prior = old.find(o => o.blockKey === row.blockKey)
    if (!restore && prior && prior.blockType !== type) fail('FORMAT')
    // Payload includes blockName even when the inspector does not expose it.
    // Keep the stored label on this exact block; a move is not a rename.
    if (!restore && row.blockName != null && row.blockName !== prior?.blockName) fail('FORMAT')
    if (!restore && prior?.blockName != null) row.blockName = prior.blockName
    if (prior?.id && row.id == null) row.id = prior.id
    bind(row, prior ? [prior] : [])
    if (row.motion != null) {
      const motion = fields(row.motion, ['key','version','mobile','intensity','periodMs'])
      if (motion.key !== 'ribbon' && motion.periodMs != null) fail('FORMAT')
      if (motion.intensity != null && (typeof motion.intensity !== 'number' || motion.intensity < 0 || motion.intensity > 1)) fail('FORMAT')
    }
    if (row.hidden != null && typeof row.hidden !== 'boolean') fail('FORMAT')
    short(row.title, type === 'contactInfo' || type === 'contentList' ? 80 : 120)
    short(row.alt, 160)
    if (type === 'richText') {
      if (typeof row.body === 'string') {
        short(row.body, 6000)
        row.body = paragraphs(row.body)
      } else if (!restore && !isDeepStrictEqual(row.body, prior?.body)) fail('FORMAT')
    } else short(row.body, type === 'mediaFigure' ? 240 : 600)
    if (row.items != null) {
      const oldItems = rows(prior?.items ?? [], 12)
      row.items = rows(row.items, 12).map(value => {
        const item = { ...fields(value, ['id','label','pageId',...(restore ? [] : ['reinsert'])]) }
        bind(item, oldItems)
        short(item.label, 24)
        return item
      })
    }
    return row
  })
}

export function pageIssues(page: Obj, site: Obj, locale: Language = 'zh'): Issue[] {
  const r = planLayout({
    layout: rows(page.layout ?? [], 24), enabledModules: record(site.enabledModules), locale,
    pageRole: page.pageRole as 'home'|'standard'|'feature'|'contact',
    leadMode: page.leadMode as 'auto'|'story'|'finder'|'gallery'|'none'|'split',
  })
  const issues: Issue[] = [...r.issues]
  if (typeof page.title !== 'string' || !page.title.trim()) {
    issues.push({ path: '/title', code: 'MISSING_TRANSLATION', message: '请填写当前语言标题', severity: 'error' })
  }
  if (!readablePageSlug(page.slug, page.pageRole === 'home') || Boolean(page.isHome) !== (page.pageRole === 'home')) {
    issues.push({ path: '/slug', code: 'INVALID_PATH', message: '请核对首页身份、页面路径和系统保留入口', severity: 'error' })
  } else if (!pageRouteEnabled(site,page.slug,!!page.isHome)) {
    issues.push({ path: '/slug', code: 'MODULE_OFF', message: '此地址属于已关闭的业务模块，访客无法打开', severity: 'error' })
  }
  return issues
}

export async function pageDraft(
  req: PayloadRequest, site: Obj, page: Obj, input: unknown, locale: Language, restore = false, imageBasis?: unknown,
) {
  const changes = { ...fields(input, restore ? pageKeys : [...pageKeys,...featureKeys]) }
  const reinserts = new Map<string, unknown>()
  let recovered = new Map<string, Obj>()
  let imageChanges: ImageChange[] = []
  if (!Object.keys(changes).length) fail('FORMAT')
  if (locale === 'en' && record(site.enabledModules).bilingual !== true) fail('DENIED')
  short(changes.title, 120)
  if (!restore && 'title' in changes && (typeof changes.title !== 'string' || !changes.title.trim())) {
    fail('INVALID_PLAN','/title','请填写当前语言的页面标题。')
  }
  const contentOnly = !restore && page.id != null && !canArrange(req.user, String(site.id), String(page.id))
  if (contentOnly && ['leadMode','intakePlacement'].some(k => k in changes && changes[k] !== page[k])) {
    fail('SCOPE_VIOLATION','/leadMode','调整首屏和受理位置需要页面设计权限。')
  }
  if (page.id != null && ['slug','pageRole',...featureKeys].some(k => k in changes)) {
    await validateFeature(req, site, page, changes, locale)
  }
  if (('layout' in changes || 'leadMode' in changes && changes.leadMode !== page.leadMode) &&
      !editableLayout(page.layout)) fail('INVALID_PLAN','/layout','原页面含无法无损转换的区段，已保留原布局。')
  if ('layout' in changes) {
    const previous = rows(page.layout ?? [], 24)
    const next = normalizeLayout(changes.layout, previous, restore, reinserts)
    recovered = await recoverDraftRows(req,page,locale,reinserts,next)
    imageChanges = await prepareImageWrite(req,site,page,next,locale,restore,imageBasis,!contentOnly,recovered)
    if (contentOnly) requireContentOnly(previous, next)
    changes.layout = next
  }
  if (!restore && ('pageHero' in changes && changes.pageHero == null || 'seo' in changes && changes.seo == null)) fail('FORMAT')
  if (changes.pageHero != null) {
    const group = fields(changes.pageHero, ['eyebrow','summary'])
    short(group.eyebrow, 120); short(group.summary, 600)
  }
  if (changes.seo != null) {
    const group = fields(changes.seo, ['metaTitle','metaDescription','metaKeywords','ogImage'])
    for (const k of ['metaTitle','metaDescription','metaKeywords']) short(group[k], 600)
  }
  const merged = { ...page, ...changes }
  // A partial SEO translation does not detach the existing shared image.
  if (changes.seo != null) merged.seo = { ...record(page.seo ?? {}), ...record(changes.seo) }
  const isHome = merged.pageRole === 'home'
  const unchangedLegacy = page.intakePlacement === 'legacy' && !('intakePlacement' in changes)
  if (typeof merged.pageRole !== 'string' || !['home','feature','contact','standard'].includes(merged.pageRole) ||
      typeof merged.leadMode !== 'string' || !['auto','story','finder','split','gallery','none'].includes(merged.leadMode) ||
      (!unchangedLegacy && ![undefined,null,'none','contact'].some(v => v === merged.intakePlacement)) ||
      (merged.intakePlacement === 'contact' && merged.pageRole !== 'contact')) fail('FORMAT')
  if (page.id != null && (isHome !== !!page.isHome || isHome !== (page.pageRole === 'home'))) {
    fail('INVALID_PLAN','/pageRole','不能通过修改页面角色或恢复历史版本更换首页')
  }
  const moving = page.id == null || page.slug !== merged.slug
  // An edit to unrelated text must not rewrite a historical address. Only a
  // newly allocated path, including one restored from history, uses new syntax.
  if (isHome && merged.slug !== 'home') fail('INVALID_PLAN','/slug','首页路径固定为 home，不能改作其他地址')
  if (moving && !isHome && typeof merged.slug === 'string' && reservedRoots.has(merged.slug.split('/')[0])) {
    fail('INVALID_PLAN','/slug','此路径由系统或业务模块保留，关闭模块后也不能占用')
  }
  if (!readablePageSlug(merged.slug,isHome) || (moving && !isHome && !validOrdinarySlug(merged.slug))) {
    fail('INVALID_PLAN','/slug','请选择未保留的普通路径，最多四段，每段限 1 至 48 位小写英数和单个连接短横线')
  }
  if (moving || restore) {
    if (!pageRouteEnabled(site,merged.slug,isHome)) fail('INVALID_PLAN','/slug','此地址所属的业务模块已关闭')
    try {
      await assertPagePathAvailable(req,positive(site.id),page.id == null ? null : positive(page.id),merged.slug)
    } catch (error) {
      if (!(error instanceof BuilderStoreError) || error.code !== 'PATH_TAKEN') throw error
      fail('PATH_TAKEN','/slug','此地址已由本站页面或跳转规则占用')
    }
  }
  if ('pageRole' in changes || 'slug' in changes) merged.isHome = changes.isHome = isHome
  const photos = await checkReferences(req, String(site.id), merged, false, site, 'draft',locale)
  const issues = [...pageIssues(merged, site,locale),...photos]
  if ('layout' in changes || 'leadMode' in changes) {
    const conflict = issues.find(issue => issue.code === 'LEAD_CONFLICT' ||
      issue.severity === 'error' && /^\/layout\/\d+\/title$/.test(issue.path))
    if (conflict) fail('INVALID_PLAN', conflict.path, conflict.message)
  }
  return { changes, issues, recovered, imageChanges }
}

export async function siteDraft(req: PayloadRequest, site: Obj, input: unknown) {
  const changes = { ...fields(input, [...appearanceKeys, 'catalogMode','enabledModules','navigation']) }
  if (!Object.keys(changes).length) fail('FORMAT')
  for (const k of ['brandPrimary','brandAccent']) {
    if (changes[k] != null && (typeof changes[k] !== 'string' || !/^#[0-9a-f]{6}$/i.test(changes[k]))) fail('FORMAT')
  }
  if (changes.shell != null) fields(changes.shell, ['header','footer','density','fontPreset'])
  if ('enabledModules' in changes) {
    const mods = fields(changes.enabledModules, moduleKeys)
    if (moduleKeys.some(k => typeof mods[k] !== 'boolean')) fail('FORMAT')
  }
  if ('navigation' in changes) {
    if ((changes.enabledModules != null && record(changes.enabledModules).bilingual === true) ||
        await needsBilingualGuard(req, site)) {
      fail('INVALID_PLAN','/navigation','双语导航共享顺序与入口，当前不能单独保存中文版导航')
    }
    if (!supportedNavigationDraft(site.navigation)) {
      fail('INVALID_PLAN','/navigation','原有导航含非本站页面入口或缺少稳定键，未覆盖原记录')
    }
    const old = rows(site.navigation ?? [], 12)
    const used = new Set<unknown>()
    async function links(value: unknown, originals: Obj[], child: boolean): Promise<Obj[]> {
      const result: Obj[] = []
      for (const item of rows(value, child ? 8 : 12)) {
        fields(item, ['id','label','href','targetKind','pageId',...(child ? ['description'] : ['badge','children'])])
        retainId(item, originals, used)
        if (item.targetKind !== 'page' || typeof item.label !== 'string' || !item.label.trim()) fail('FORMAT')
        short(item.label, 24); short(item.badge, 24); short(item.description, 240)
        const page = await req.payload.findByID({ ...scoped(req), collection: 'pages',
          id: positive(item.pageId), draft: true, disableErrors: true })
        if (!page || String(page.site) !== String(site.id) ||
            !pageRouteEnabled({ ...site,...changes },page.slug,!!page.isHome) ||
            (page.pageRole === 'home') !== !!page.isHome) fail('INVALID_PLAN','/navigation','导航指向了不可访问的页面')
        const row: Obj = { ...item, href: page.isHome ? '/' : '/' + encodeRouteSlug(page.slug) }
        if (!child) row.children = await links(item.children ?? [], rows(originals.find(r => r.id === item.id)?.children ?? [], 8), true)
        result.push(row)
      }
      return result
    }
    changes.navigation = await links(changes.navigation, old, false)
  }
  const combined = { ...site, ...changes }
  if ((combined.catalogMode !== 'standard' && combined.catalogMode !== 'compare') ||
      (combined.catalogMode === 'compare' && record(combined.enabledModules).products !== true)) fail('INVALID_PLAN')
  const design = resolveDesign(combined)
  if (design.kind !== 'v1' || design.issues.some(i => i.code !== 'low-contrast')) fail('INVALID_PLAN')
  if (appearanceKeys.some(key => Object.hasOwn(changes,key))) {
    if (design.issues.length) fail('INVALID_PLAN','/brandPrimary','主色与当前背景对比不足，请调整原色或选择其他背景。')
    const [issue] = await brandIssues(req,combined)
    if (issue) fail('INVALID_PLAN',issue.path,issue.message)
  }
  return { changes, issues: design.issues.map(i => ({
    path: '/' + i.field, code: 'CONTRAST', severity: 'warning', message: '当前品牌色对比不足，请在品牌与页眉页脚中调整。',
  })) }
}

export function pageRestoreData(historical: Obj): Obj {
  const changes = Object.fromEntries(pageKeys.filter(k => Object.hasOwn(historical, k)).map(k => [k, historical[k]]))
  for (const [k, names] of [['seo', ['metaTitle','metaDescription','metaKeywords','ogImage']], ['pageHero',['eyebrow','summary']]] as const) {
    if (changes[k] != null) changes[k] = Object.fromEntries(Object.entries(record(changes[k])).filter(([name]) =>
      names.some(n => n === name)))
  }
  return changes
}
