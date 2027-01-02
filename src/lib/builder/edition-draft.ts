import { createHmac } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { can, pageHistoryAccess, scopes } from '../../access/policy'
import { withStudioAction } from '../../access/tenantAccess'
import { spaceAsciiControls } from '../ascii-controls'
import { editableType, editableVariant } from '../design/registry'
import { supportedThemeVersion } from '../design/resolve'
import { pageRouteEnabled, specialPage, validSlug } from '../site/routes'
import {
  canonical, CommandError, documentById, fail, id, needsBilingualGuard, positive, record, requireGrant, save,
  scoped, type Issue, type Obj,
} from './command-utils'
import { checkReferences, pageDraft, pageIssues, siteDraft } from './draft'
import { byType, canArrange, editableLayout, shared } from './editable-layout'
import { editionOption, editionOptions } from './edition-catalog'
import type { EditionPage, EditionSpec, EditionTarget } from './edition-contract'
import { confirmAppearanceRecovery } from './history-restore'
import { placementsOf, slotsOf } from './image-slots'
import { readImageRevisions, readSiteImageMap } from './media-picker'
import { validateCatalogueViews } from './page-catalogue'
import { confirmPageWrite, planPageWrite } from './page-draft-effect'
import { imageIds } from './page-images'
import { firstPageLanguageIssues } from './publication-language'
import { getRevision } from './store'

type Choice = Omit<EditionPage,'locked'|'version'>
type Inspection = {
  value:string; revision:number; siteRevision:number; stamp:string; conflicts:string[]; details:string[]
}

// Shared layout is not language-specific. A single-language preview cannot
// authorize an inspection of the other translation or a shared change.
function pageAccess(req:PayloadRequest, siteId:string, pageId:string) {
  return canArrange(req.user,siteId,pageId) && can(req.user,'preview',siteId,'pages',pageId)
}

function authorize(req:PayloadRequest, spec:EditionSpec, target:EditionTarget, restore:boolean) {
  const siteId = id(target.siteId)
  requireGrant(req,siteId,'site','configure')
  if (spec.kind === 'theme' || spec.kind === 'module') {
    if (target.pageId != null || target.blockKey != null) fail('FORMAT')
    if (restore) requireGrant(req,siteId,'site','restore')
    return
  }
  const pageId = id(target.pageId)
  if (spec.kind === 'component' ? !validSlug(target.blockKey) : target.blockKey != null) fail('FORMAT')
  if (!pageAccess(req,siteId,pageId) || restore && !pageHistoryAccess(req.user,siteId,pageId).restore) fail('DENIED')
  return pageId
}

function compatiblePage(site:Obj, page:Obj) {
  return !specialPage(page) && pageRouteEnabled(site,page.slug,!!page.isHome) &&
    (page.pageRole === 'home') === !!page.isHome &&
    editionOptions.some(option => option.kind === 'template' && option.subject === page.pageRole)
}

export async function editionChoices(req:PayloadRequest, siteId:string):Promise<Choice[]> {
  requireGrant(req,id(siteId),'site','configure')
  if (!(['edit','arrange','preview'] as const).every(action =>
    scopes(req.user,action,'pages').some(g => g.site === +siteId && !g.locale))) return []
  const site = await documentById(req,'site',siteId)
  const choices:Choice[] = []
  for (let page = 1; ; page++) {
    const result = await req.payload.find({
      ...scoped(req), collection:'pages', draft:true, where:{site:{equals:+siteId}}, sort:'id', page, limit:64,
      select:{site:true,title:true,slug:true,pageRole:true,isHome:true,featureKind:true,tourStops:true,layout:true},
    })
    for (const doc of result.docs) {
      const pageId = String(doc.id)
      if (doc.site !== +siteId || !pageAccess(req,siteId,pageId) || !compatiblePage(site,record(doc))) continue
      const layout = editableLayout(doc.layout)
      if (!layout) continue
      const blocks = layout.flatMap(row => {
        const type = row.blockType
        if (!editableType(type) || !validSlug(row.blockKey)) return []
        const entry = editionOptions.find(option => option.kind === 'component' && option.subject === type)
        if (!entry?.values.some(v => v.value !== row.variant &&
            isDeepStrictEqual(slotsOf(row),slotsOf({...row,variant:v.value})))) return []
        return [{blockKey:row.blockKey,type}]
      })
      const name = typeof doc.title === 'string' ? spaceAsciiControls(doc.title).trim() : ''
      choices.push({pageId,name:name || '页面 ' + pageId,role:String(doc.pageRole),blocks})
    }
    if (!result.hasNextPage) break
  }
  return choices
}

// Derive the patch from the native row, never the studio projection. The
// projection intentionally lacks other languages and restricted references.
function pagePatch(page:Obj, spec:EditionSpec, target:EditionTarget):Obj {
  if (spec.kind === 'template') return {leadMode:spec.to}
  if (!Array.isArray(page.layout)) fail('INVALID_PLAN')
  return {layout:page.layout.map(record).map(row =>
    row.blockKey === target.blockKey ? {...row,variant:spec.to} : row)}
}

function draftInput(patch:Obj) {
  if (!Array.isArray(patch.layout)) return patch
  return {layout:patch.layout.map(record).map(block => {
    if (!editableType(block.blockType)) fail('INVALID_PLAN')
    const keys = [...shared,...byType[block.blockType]]
    return Object.fromEntries(keys.filter(key => Object.hasOwn(block,key)).map(key => [key,block[key]]))
  })}
}

function issuesForLanguage(issues:Issue[], locale:'zh'|'en', conflicts:string[]) {
  for (const issue of issues) {
    if (issue.severity === 'error') conflicts.push((locale === 'zh' ? '中文稿' : '英文稿') + ' · ' + issue.message)
  }
}

async function pageProposal(req:PayloadRequest, site:Obj, page:Obj, spec:EditionSpec, target:EditionTarget,
  binding:Obj, conflicts:string[], details:string[]) {
  const {siteId} = target
  const pageId = id(target.pageId)
  const layout = editableLayout(page.layout)
  if (!compatiblePage(site,page) || !layout) {
    fail('INVALID_PLAN','/layout','页面入口或旧区段不兼容，请在本站页面中核对。')
  }
  binding.role = page.pageRole
  binding.slug = page.slug
  const block = spec.kind === 'template' ? layout.find(row => !row.hidden) :
    layout.find(row => row.blockKey === target.blockKey)
  if (spec.kind === 'template') {
    if (page.pageRole !== spec.subject) fail('INVALID_PLAN','/pageRole','页面用途与模板要求不同。')
    binding.lead = block ? [block.id,block.blockType,block.variant,block.version] : null
    details.push('只更换首屏规则，不新增或改名图位，不移动区段。')
    if (spec.to === 'finder') details.push('检索首屏依赖产品模块，不能与图片主视觉叠用。')
    if (spec.to === 'gallery') details.push('沿用现有图文索引和连续图片，无可用图片时保留文字排版。')
    if ([spec.from,spec.to].some(mode => mode === 'split' || mode === 'story')) {
      if (block?.blockType !== 'intro' || block.variant === 'locations') {
        conflicts.push('该首屏需要普通引言区段，请保留原版或在本站单独调整。')
      } else details.push('沿用首个引言区段的标题、正文和配图。')
    }
  } else {
    if (!block || block.blockType !== spec.subject || !editableVariant(block.blockType,spec.to)) {
      fail('INVALID_PLAN','/layout','所选区段已移动到其他页面、已删除或类型不同，请重新选择。')
    }
    if (!isDeepStrictEqual(slotsOf(block),slotsOf({...block,variant:spec.to}))) {
      fail('SCOPE_VIOLATION','/layout','原图位与目标版式不同，请在本站画布单独处理。')
    }
    binding.row = [block.id,block.version]
    details.push('只调整区段「' + target.blockKey + '」的版式，不新增或改名图位，保留原文和顺序。')
    if (block.blockType === 'mediaFigure') details.push('三端需有可用图片及相应语言的替代文字。')
    if (block.blockType === 'contentList') details.push('保留本站索引来源、筛选规则与数量限制。')
  }
  const patch = pagePatch(page,spec,target)
  const draft = await pageDraft(req,site,page,draftInput(patch),'zh')
  if (draft.imageChanges.length || draft.recovered.size) fail('SCOPE_VIOLATION','/layout','本次变更不能重建区段或替换图片。')
  const next = {...page,...draft.changes}
  const rows = Array.isArray(next.layout) ? next.layout.map(record) : []
  await validateCatalogueViews(req,site,rows,'zh')
  issuesForLanguage([...draft.issues,...firstPageLanguageIssues(next,'zh')],'zh',conflicts)
  const bilingual = await needsBilingualGuard(req,site)
  binding.bilingual = bilingual
  if (bilingual) {
    const english = await documentById(req,'page',pageId,'en')
    if (String(english.site) !== siteId) fail('NOT_FOUND')
    const translated = {...english,...pagePatch(english,spec,target)}
    const photos = await checkReferences(req,siteId,translated,false,site,'publish','en')
    issuesForLanguage([...pageIssues(translated,site,'en'),...firstPageLanguageIssues(translated,'en'),...photos],
      'en',conflicts)
    details.push('中英文共用版式，保留各自的译文。')
  } else {
    // Inactive English placements still occupy addresses in the same array.
    const ids = new Set(rows.flatMap(row => placementsOf(row).flatMap(p => p.scope === 'en' && p.media ? [p.media] : [])))
    if (ids.size && (await readSiteImageMap(req,siteId,'en',ids)).size !== ids.size) {
      conflicts.push('英文图位的原件或许可不可用，请在本站核对。')
    }
  }
  // All references above must be usable. Only the affected block's files
  // belong to the binding, so a revision on an unrelated photo does not pin it.
  const references = imageIds(block ? [block] : [])
  const clocks = await readImageRevisions(req,siteId,references)
  if (clocks.size !== references.size) conflicts.push('页面图片的版本已不可用，请在本站核对。')
  binding.images = [...clocks].sort(([a],[b]) => a-b)
  return async (base:number) => {
    // Use the exact requested one-field change as the expectation. Even a
    // normalization of an unrelated field must not expand the write scope.
    const plan = await planPageWrite(req,pageId,'zh',patch,draft.recovered)
    const revision = await save(req,'page',pageId,base,plan.localized ?? draft.changes,plan.localized ? 'all' : 'zh')
    await confirmPageWrite(req,pageId,plan,spec.kind === 'component')
    return revision
  }
}

async function siteProposal(req:PayloadRequest, site:Obj, spec:EditionSpec, target:EditionTarget,
  binding:Obj, details:string[]) {
  const {siteId} = target
  const theme = spec.kind === 'theme'
  if (theme) {
    if (!supportedThemeVersion(site.themeVersion)) fail('INVALID_PLAN','/themeVersion','原主题的渲染版本不兼容。')
    binding.themeVersion = site.themeVersion
    binding.identity = site.brandIdentity ?? null
    details.push('只更换主题，保留本站标识、品牌色和页眉页脚设置。')
  } else {
    if (record(site.enabledModules).products !== true) fail('INVALID_PLAN','/catalogMode','本站未启用产品与服务。')
    details.push('只调整产品目录的展示方式，保留业务开关和产品资料。')
  }
  const {changes,issues} = await siteDraft(req,site,theme ? {theme:spec.to} : {catalogMode:spec.to})
  for (const issue of issues) details.push(issue.message)
  return async (base:number) => {
    const before = await documentById(req,'site',siteId,'all')
    const live = await documentById(req,'site',siteId,'all',false)
    const revision = await save(req,'site',siteId,base,changes)
    await confirmAppearanceRecovery(req,siteId,before,live,changes)
    return revision
  }
}

export async function prepareEdition(req:PayloadRequest, input:EditionSpec, selected:EditionTarget, restore:boolean) {
  const transaction = req.transactionID
  const actor = req.user?.id
  const option = editionOption(input)
  const spec = {...input}
  const target = {...selected}
  const pageId = authorize(req,spec,target,restore)
  const {siteId} = target
  const site = await documentById(req,'site',siteId)
  const page = pageId ? await documentById(req,'page',pageId) : undefined
  if (page && String(page.site) !== siteId) fail('NOT_FOUND')
  const siteRevision = positive(await getRevision(req,'site',siteId))
  const revision = pageId ? positive(await getRevision(req,'page',pageId)) : siteRevision
  const row = page && Array.isArray(page.layout) ? page.layout.find(item => item?.blockKey === target.blockKey) : undefined
  const raw = spec.kind === 'theme' ? site.theme : spec.kind === 'module' ? site.catalogMode :
    spec.kind === 'template' ? page?.leadMode : row?.variant
  const current = option.values.find(entry => entry.value === raw)
  const value = current?.value ?? ''
  const name = (key:string) => option.values.find(entry => entry.value === key)?.label
  const details = [option.label + ' · 发行基准「' + name(spec.from) + '」，本站「' +
    (current?.label ?? '无法识别') + '」，目标「' + name(spec.to) + '」。']
  const conflicts:string[] = []
  // Revision CAS and the three-way value comparison are independent of this
  // binding. The same target can be compared after applying the inverse spec.
  const binding:Obj = {siteId,pageId:pageId ?? null,blockKey:target.blockKey ?? null,kind:spec.kind,subject:spec.subject}
  let write:((base:number) => Promise<number>) | undefined
  try {
    if (site.primaryLocale !== 'zh' || (site.siteStatus !== 'active' && site.siteStatus !== 'staging')) {
      fail('INVALID_PLAN','/site','请先核对站点状态和主语言。')
    }
    write = page ? await pageProposal(req,site,page,spec,target,binding,conflicts,details)
      : await siteProposal(req,site,spec,target,binding,details)
  } catch (error) {
    if (!(error instanceof CommandError) || !['FORMAT','INVALID_PLAN','SCOPE_VIOLATION'].includes(error.code)) throw error
    conflicts.push(error.issues[0]?.message ?? '原稿、资源或版式不兼容，请在本站核对后重新预检。')
  }
  if (value === spec.to) details.push('本站已采用目标设置，无需重复写入。')
  else if (value !== spec.from) conflicts.push('本站设置与发行基准不同，请先核对本地改版。')
  const stamp = createHmac('sha256',req.payload.secret).update('qy/edition-draft/v1').update(canonical(binding)).digest('hex')
  const report:Inspection = {value,revision,siteRevision,stamp,conflicts:[...new Set(conflicts)],details}
  // Keep the validated proposal inside its transaction. A receipt, edited
  // report or later request cannot serve as the authority for a draft write.
  async function commit(base:number):Promise<number> {
    if (!transaction || req.transactionID !== transaction || req.user?.id !== actor) fail('DENIED')
    authorize(req,spec,target,restore)
    if (revision !== positive(base) || value !== spec.from) fail('STALE','/revision','本站草稿已变化，请重新预检。')
    const apply = write
    if (!apply || conflicts.length) fail('INVALID_PLAN','/target',conflicts[0])
    const saved = restore ? await withStudioAction(req,'restore',() => apply(base)) : await apply(base)
    if (saved !== base + 1) fail('RETRY_LATER')
    authorize(req,spec,target,restore)
    return saved
  }
  return {report,commit}
}

export async function inspectEdition(req:PayloadRequest, spec:EditionSpec, target:EditionTarget):Promise<Inspection> {
  return (await prepareEdition(req,spec,target,false)).report
}
