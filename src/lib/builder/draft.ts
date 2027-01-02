import type { PayloadRequest } from 'payload'
import { isDeepStrictEqual } from 'node:util'
import { randomBytes } from 'node:crypto'
import { editableVariant, listVariantIssue, planLayout } from '../design/registry'
import { resolveBlockMotion } from '../motion/options'
import { resolveDesign } from '../design/resolve'
import { moduleKeys } from '../site/context'
import { validateDisplayChanges } from './display-options'
import { displayOf } from '../design/showcase'
import { catalogueView } from '../site/catalogue-contract'
import { pageRouteEnabled, readablePageSlug, reservedRoots, specialPage, validOrdinarySlug, validSlug } from '../site/routes'
import { assertPagePathAvailable, BuilderStoreError } from './store'
import { paragraphs } from './compile'
import { appearanceKeys } from './operation-scope'
import { assignedDesignPack, brandIssues } from './brand-identity'
import { imageIds, imageIssues, prepareImageWrite, type ImageChange } from './page-images'
import { recoverDraftRows } from './page-draft-effect'
import { readSiteImageMap } from './media-picker'
import { slotsOf } from './image-slots'
import { planNavigationDraft } from './navigation-tree'
import { byType, canArrange, editableLayout, requireContentOnly, shared } from './editable-layout'
import { validateFeature } from './page-feature'
import { validateCatalogueViews } from './page-catalogue'
import {
  fail, fields, documentById, positive, record, scoped, type Issue, type Language, type Obj,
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
  if (mode === 'publish' && site) await validateCatalogueViews(req,site,layout,locale)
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
  return rows(input, 24).map((b,index) => {
    const type = b.blockType
    if (typeof type !== 'string' || !Object.hasOwn(byType, type) || !validSlug(b.blockKey) ||
        keys.has(b.blockKey) || b.version !== 1 || !editableVariant(type,b.variant)) fail('FORMAT')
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
      // Validate hidden rows too. An unrecognized historical effect can pass
      // through an unrelated edit on the same row, never move onto a new one.
      const result = resolveBlockMotion(motion,type,row.variant,row.source)
      const oldMotion = prior?.motion == null ? {} : record(prior.motion)
      const filled = (value: Obj) => Object.fromEntries(Object.entries(value).filter(([,v]) => v != null))
      const unchanged = prior && prior.blockType === type && prior.variant === row.variant &&
        prior.source === row.source && isDeepStrictEqual(filled(motion),filled(oldMotion))
      if (!unchanged && (result.issue || motion.key == null)) {
        fail('INVALID_PLAN','/layout/' + index + '/motion/' + (result.issue ?? 'key'),
          '请检查当前区块可用的动效、强度、周期和手机策略。双城首屏仅用静帧。')
      }
      if (!restore && !unchanged && prior?.motion != null) {
        // Payload merges group updates. Explicitly clear optional fields left
        // by the previous effect, especially the period when leaving ribbon.
        row.motion = { intensity:null, periodMs:null, mobile:'reduce', ...motion }
      }
    }
    if (row.hidden != null && typeof row.hidden !== 'boolean') fail('FORMAT')
    if (type === 'contentList') {
      const issue = listVariantIssue(row.variant,row.source)
      if (issue) fail('INVALID_PLAN','/layout/' + index + '/variant',issue)
      if (row.source === 'products' && (typeof row.limit !== 'number' || !Number.isInteger(row.limit) ||
          row.limit < 1 || row.limit > 12)) fail('INVALID_PLAN','/layout/' + index + '/limit','展示数量应为 1 至 12 的整数。')
      // Readers without access to archive details omit the shared rule. Only
      // an explicit clear or a change of source may detach it from this row.
      if (!restore && row.source === 'products' && prior?.source === 'products' &&
          prior.catalogView != null && !Object.hasOwn(row,'catalogView')) row.catalogView = prior.catalogView
      if (row.catalogView != null) {
        const view = catalogueView(row.catalogView)
        if (row.source !== 'products' || !view) fail('INVALID_PLAN','/layout/' + index + '/catalogView',
          '请核对本站档案来源、分类、用途及排序。')
        row.catalogView = view
      } else if (prior?.catalogView != null) row.catalogView = null
    }
    if (row.showcase!=null && (type!=='intro' || row.variant==='locations' || !displayOf(row.showcase))) {
      fail('INVALID_PLAN','/layout/'+index+'/showcase','请检查区段的展示方式、资料和栏目引用。')
    }
    if (!restore && prior?.showcase!=null && !Object.hasOwn(row,'showcase')) row.showcase=prior.showcase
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
    catalogStarter: site.designVersion === 'v1' && site.starterVersion === 1 && site.starterKey === 'catalog',
    pageRole: page.pageRole as 'home'|'standard'|'feature'|'contact',
    leadMode: page.leadMode as 'auto'|'story'|'finder'|'gallery'|'none'|'split',
  })
  const issues: Issue[] = [...r.issues]
  const lead = r.blocks[0]
  if (lead?.key === 'gd01-lead' && lead.variant === 'locations') {
    const cities = rows(lead.fields.locations ?? [],2)
    if (!cities[0]?.targetPageId || !cities[1]?.targetPageId ||
        cities[0].targetPageId === cities[1].targetPageId || cities.some(city => city.targetPageId === page.id)) {
      issues.push({path:'/layout/' + lead.index + '/locations/1/targetPageId',code:'BAD_REFERENCE',
        message:'请为临邑和波德申分别选择不同的站内产业页面。',severity:'error'})
    }
  }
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
  if (specialPage(page) === 'application') {
    fail('SCOPE_VIOLATION','/scope','请在「应用与选型指南」中编辑或恢复本应用。')
  }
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
    for (const row of next) {
      const prior = recovered.get(String(row.id))
      if (row.blockType === 'contentList' && row.source === 'products' && prior?.source === 'products' &&
          prior.catalogView != null && !Object.hasOwn(row,'catalogView')) row.catalogView = prior.catalogView
    }
    imageChanges = await prepareImageWrite(req,site,page,next,locale,restore,imageBasis,!contentOnly,recovered)
    if (contentOnly) requireContentOnly(previous, next)
    if (!restore) await validateDisplayChanges(req,site,locale,next,previous)
    await validateCatalogueViews(req,site,next,locale,previous)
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
  if (moving && page.id != null && (locale !== 'zh' || !canArrange(req.user,String(site.id),String(page.id)))) {
    fail('SCOPE_VIOLATION','/slug','中英文共用访问路径，请由有页面设计权限的人员在中文稿中修改。')
  }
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
  // A three-site design pack cannot opt into the generic catalogue lead via a page edit.
  const brandedFinder = isHome && merged.leadMode === 'finder' && site.starterKey === 'catalog' &&
    await assignedDesignPack(req,site)
  const issues = [...pageIssues(merged, brandedFinder ? {...site,starterKey:undefined} : site,locale),...photos]
  if ('layout' in changes || 'leadMode' in changes) {
    const conflict = issues.find(issue => issue.code === 'LEAD_CONFLICT' || issue.code === 'BAD_PLACEMENT' ||
      issue.code === 'MODULE_OFF' && issue.path !== '/slug' ||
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
    if (Object.keys(changes).length !== 1) fail('SCOPE_VIOLATION','/navigation','请单独保存导航。')
    return planNavigationDraft(req,await documentById(req,'site',String(site.id),'all'),changes.navigation)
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
