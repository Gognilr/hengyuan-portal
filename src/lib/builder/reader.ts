import { displayChoices } from './display-options'
import { projectFeature } from './page-feature'
import { canReadCatalogue, readCatalogueDisplay } from './page-catalogue'
import { omitFields } from './omit-fields'
import type { PayloadRequest } from 'payload'
import { canReadPage, canWriteSite, libraryPermissions, moduleKeys, monitorPermissions, studioPlatform, studioSites, transferPermissions } from '../site/context'
import { can, hasAction, hasPlatform, pageHistoryAccess, scopes, siteHistoryAccess } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { withHistoryRead } from '../../access/tenantAccess'
import { encodeRouteSlug, readablePageSlug, validSlug } from '../site/routes'
import { registeredType } from '../design/registry'
import { resolveDesign } from '../design/resolve'
import { canArrange, editableLayout } from './editable-layout'
import { getRevision } from './store'
import { documentById, fail, id, language, record, scoped, type Obj } from './command-utils'
import { previousAdoption, translationStatus } from './offline/assist-history'
import { assistAvailable } from './offline/config'
import { history } from './history'
import { footerHistory } from './footer-release'
import { releasePermissions } from './publication-access'
import { projectAccess } from './project-access'
import { proofAvailable } from './proof-command'
import { redesignAccess } from './redesign-access'
import { checkReferences } from './draft'
import { mediaPickerPage, readSiteImages } from './media-picker'
import { imageUsage, projectPageImages } from './page-images'
import { navigationEditor } from './navigation-tree'
import { pageRouteSummaries } from './page-routes'
import { projectSiteTranslation } from './site-english-draft'
import { readPreferences } from './site-preferences'
import { platformSites } from './site-lifecycle'
import { canCopyStructure, readStructure, structureSources } from './site-structure'
import { positionVersion } from './workbench-marks'
import { assignedDesignPack, brandEditor } from './brand-identity'
import { channelFlags, type ChannelFlags } from './channel-access'
import { newsSummary } from './news-reader'
import { marketFlags } from './market-records'
import type { NewsSummary } from './news-contract'

export { editableLayout, editableText } from './editable-layout'

function directoryGroupKey(value: unknown) {
  // A missing optional group is unset; an invalid stored key is not authoritative.
  return value == null ? null : validSlug(value) ? value : undefined
}

export async function studioContext(req: PayloadRequest, site: Obj, publishedSite?: Obj, flags?: ChannelFlags,
  workbench?: { news?: NewsSummary; market?:Awaited<ReturnType<typeof marketFlags>> }) {
  const siteId = id(String(site.id))
  const manager = canWriteSite(req.user, siteId, 'site')
  const channels = flags ?? (await channelFlags(req,[+siteId])).get(+siteId)
  const live = publishedSite ?? await documentById(req, 'site', siteId, 'zh', false)
  if (String(live.id) !== siteId) fail('NOT_FOUND')
  const published = live._status === 'published' && live.siteStatus === 'active'
  const listed = live._status === 'published' && live.listed === true
  const directory = manager && hasPlatform(req.user, 'directory')
  const currentGroup = directoryGroupKey(live.directoryGroup)
  const draftGroup = directoryGroupKey(site.directoryGroup)
  const directoryGroupChange = directory && published && site._status === 'draft' &&
    currentGroup !== undefined && draftGroup !== undefined && currentGroup !== draftGroup
    ? { current: currentGroup, draft: draftGroup }
    : undefined
  const mods = record(site.enabledModules ?? {})
  const news = workbench ? workbench.news : mods.news === true ? await newsSummary(req,siteId) : undefined
  const locales = mods.bilingual === true ? ['zh','en'] : ['zh']
  const edit = hasAction(req.user, 'edit', siteId, 'pages')
  const readScopes = scopes(req.user, 'read', 'pages').filter(s => s.site === +siteId)
  const readLocale = locales.find(locale => readScopes.some(s => !s.locale || s.locale === locale))
  const previewScopes = scopes(req.user, 'preview', 'pages').filter(s => s.site === +siteId)
  const previewLocale = locales.find(locale => previewScopes.some(s => !s.locale || s.locale === locale))
  const pagePublish = scopes(req.user, 'publish', 'pages').filter(s => s.site === +siteId)
  const publish = can(req.user, 'publish', siteId, 'sites', siteId)
  const versions = siteHistoryAccess(req.user,siteId)
  const releases = releasePermissions(req.user,siteId)
  const monitoring = monitorPermissions(req.user,siteId)
  const transfer = transferPermissions(req.user,siteId)
  const restore = versions.restoreAppearance || can(req.user,'restore',siteId,'pages')
  const withdraw = manager && hasAction(req.user, 'withdraw', siteId, 'pages')
  const libraries = libraryPermissions(req.user,+siteId)
  const technical = libraries.technical && moduleEnabled(site,'products')
  const market = workbench?.market ?? await marketFlags(req,siteId,site,live)
  const {prices,procurement,disclosures} = market.flags
  return {
    id: siteId, name: site.name, slug: site.slug,
    locales, previewLocale, readLocale,
    liveEnglish: live._status === 'published' && record(live.enabledModules ?? {}).bilingual === true,
    state: live.siteStatus, published,
    // Directory draft values are not proof that the visitor directory changed.
    listed, hasDrafts: site._status === 'draft' || !!channels?.pending || !!news?.drafts || market.pending, updatedAt: site.updatedAt,
    ...(news && { news }),
    ...(directory && site._status === 'draft' &&
      typeof site.listed === 'boolean' && site.listed !== listed ? { draftListed: site.listed } : {}),
    ...(directoryGroupChange ? { directoryGroupChange } : {}),
    permissionLabel: [manager && '站点管理', edit && '内容编辑', can(req.user,'upload',siteId,'media') && '素材管理', (publish || pagePublish.length > 0) && '发布',
      channels?.links && can(req.user,'edit',siteId,'links') && '链接编辑',
      channels?.accounts && can(req.user,'edit',siteId,'accounts') && '渠道编辑',
      news && hasAction(req.user,'edit',siteId,'posts') && '新闻编辑',
      news?.translate && '翻译与校对',
      news && hasAction(req.user,'publish',siteId,'posts') && '新闻发布',
      can(req.user,'edit',siteId,'profiles') && '企业资料维护',
      can(req.user,'edit',siteId,'units') && '单位维护',
      can(req.user,'read',siteId,'sharing') && '资源负责人',
      hasAction(req.user,'edit',siteId,'delivery') && '形态维护',
      hasAction(req.user,'publish',siteId,'delivery') && '形态发布',
      technical && hasAction(req.user,'edit',siteId,'technical') && '技术维护',
      technical && hasAction(req.user,'publish',siteId,'technical') && '技术指标发布',
      prices && '报价管理', procurement && '招采公告', disclosures && '公示与披露',
      hasAction(req.user,'edit',siteId,'supply') && '供应登记',
      hasAction(req.user,'publish',siteId,'supply') && '供应核实',
      withdraw && '下架', versions.history && (restore ? '恢复' : '查看版本'),
      monitoring.quality && '体验与关键路径', monitoring.incident && '故障值守', monitoring.runAudit && '运行审计',
      transfer.exchange && '数据交换', transfer.offboard && '站点移交与退出',
      releases.releaseAudit && '发布记录'].filter(Boolean).join(' · ') || (previewLocale ? '预览' : '只读'),
    permissions: {
      ...releases, ...monitoring, ...transfer,
      project:projectAccess(req.user,siteId), proof:await proofAvailable(req,siteId),
      redesign:live._status === 'published' && redesignAccess(req.user,siteId),
      ...libraries, technical, prices, procurement, disclosures,
      links:!!channels?.links, accounts:!!channels?.accounts,
      edit, createPage: canWriteSite(req.user, siteId, 'page'), preview: !!previewLocale,
      configure: manager, publish, singlePage: pagePublish.length > 0, withdraw,
      first: publish && can(req.user, 'publish', siteId, 'pages'), ...versions,
      ...(pagePublish.some(grant => !grant.objectId) ? {} : { publishIds: pagePublish.map(grant => String(grant.objectId)) }),
      upload: can(req.user, 'upload', siteId, 'media'),
      copy: canCopyStructure(req.user, siteId) && resolveDesign(site).kind === 'v1',
    },
    revision: await getRevision(req, 'site', siteId), theme: site.theme, themeVersion: site.themeVersion,
    modules: moduleKeys.filter(k => k !== 'bilingual' && mods[k] === true),
  }
}

/** Called after login/role refresh and within the same transaction as revision reads. */
export async function readStudio(req: PayloadRequest, parts: string[]) {
  if (parts[0] === 'sites' && parts.length === 2 && parts[1] === 'structure-sources') return structureSources(req)
  if (parts[0] === 'sites' && parts.length === 3 && parts[2] === 'structure') return readStructure(req, id(parts[1]))
  if (parts.length === 1 && parts[0] === 'sites') {
    const platform = studioPlatform(req.user)
    const allowed = studioSites(req.user)
    const docs = allowed.length ? await req.payload.find({ ...scoped(req), collection: 'sites', draft: true,
      where: { and: [{ designVersion: { equals: 'v1' } }, { id: { in: allowed } }] },
      pagination: false, limit: 0, sort: 'id' }) : { docs: [] }
    // Do not let a published site hide a saved but unpublished page on the list.
    const withDrafts = new Set<string>()
    const zhSites = new Set(scopes(req.user, 'read', 'pages')
      .filter(scope => !scope.locale || scope.locale === 'zh').map(scope => scope.site))
    const pageSites = docs.docs.filter(site => zhSites.has(site.id)).map(site => site.id)
    if (pageSites.length) {
      const pages = await req.payload.find({ ...scoped(req), collection: 'pages', draft: true,
        where: { and: [{ site: { in: pageSites } }, { _status: { equals: 'draft' } }] },
        select: { site: true, _status: true }, pagination: false, limit: 0 })
      for (const page of pages.docs) {
        if (page._status === 'draft' && canReadPage(req.user, String(page.site), page.id, 'zh')) withDrafts.add(String(page.site))
      }
    }
    const sites = []
    const flags = await channelFlags(req,docs.docs.map(site => site.id))
    for (const site of docs.docs) {
      const summary = await studioContext(req, record(site),undefined,flags.get(site.id))
      sites.push({ ...summary, hasDrafts: summary.hasDrafts || withDrafts.has(summary.id) })
    }
    // The directory duty cannot enumerate additional tenants. All eligible
    // sites already appear in the account's own management list.
    const management = platform.lifecycle ? await platformSites(req) : {}
    return { sites, directorySites: [], platform, ...management,
      actorId: String(req.user!.id), account: req.user!.displayName, role: req.user!.role }
  }
  if (parts[0] === 'sites' && parts[2] === 'images' && parts.length === 5) {
    return readSiteImages(req,id(parts[1]),language(parts[3]),mediaPickerPage(parts[4]))
  }
  if (parts[0] === 'sites' && parts[2] === 'images' && parts.length === 6 && parts[4] === 'usage') {
    return imageUsage(req,id(parts[1]),language(parts[3]),Number(id(parts[5])))
  }
  if (parts[0] === 'sites' && parts[2] === 'history' && parts.length === 5) {
    if (parts[3] === 'footer') return footerHistory(req,id(parts[1]),id(parts[4]))
    return history(req, id(parts[1]), parts[3], id(parts[4]))
  }
  const catalogue = parts.length === 6 && parts[4] === 'catalogue'
  if (parts[0] !== 'sites' || parts[2] !== 'pages' || !catalogue && ![4,5].includes(parts.length)) fail('NOT_FOUND')
  const siteId = id(parts[1])
  if (!studioSites(req.user).includes(+siteId)) fail('NOT_FOUND')
  const locale = language(parts.at(-1))
  const site = await documentById(req, 'site', siteId)
  if (locale === 'en' && record(site.enabledModules).bilingual !== true) fail('NOT_FOUND')
  if (parts.length === 5 || catalogue) {
    const pageId = id(parts[3])
    if (!canReadPage(req.user, siteId, pageId, locale)) fail('NOT_FOUND')
    const page = await documentById(req, 'page', pageId, locale)
    if (String(page.site) !== siteId) fail('NOT_FOUND')
    const layout = editableLayout(page.layout)
    const designPack = layout && await assignedDesignPack(req,site)
    if (catalogue) {
      if (!layout) fail('NOT_FOUND')
      return readCatalogueDisplay(req,site,page,locale)
    }
    if (layout) await checkReferences(req, siteId, page, false, undefined, 'read',locale)
    const { layout: editable, ...photos } = layout ? await projectPageImages(req,site,page,layout,locale) : { layout:[] }
    const catalogueAccess = !!layout && canReadCatalogue(req,site,page,locale)
    const feature = await projectFeature(req, site, page, locale)
    const hero = record(page.pageHero ?? {})
    const revision = await getRevision(req, 'page', pageId)
    const review = locale === 'en' ? await translationStatus(req, pageId, revision, locale) : undefined
    const edit = can(req.user, 'edit', siteId, 'pages', pageId, locale)
    const arrange = canArrange(req.user, siteId, pageId)
    const source = edit && review !== undefined && canReadPage(req.user, siteId, pageId, 'zh')
      ? await documentById(req, 'page', pageId, 'zh') : undefined
    if (source && String(source.site) !== siteId) fail('NOT_FOUND')
    const projects = locale === 'zh' && arrange && page.isHome === true ?
      layout?.find(b => b.blockKey === 'projects' && b.blockType === 'contentList' && b.version === 1) : undefined
    const eligible = locale === 'en' ? canReadPage(req.user, siteId, pageId, 'zh') && (!page.title || review === true) :
      projects?.variant === 'rows' || projects?.variant === 'gallery'
    const assistant = edit && eligible && await assistAvailable(req)
    const undoable = locale === 'en' ? !!source && !!page.title : projects?.variant === 'gallery'
    const undo = assistant && undoable
      ? await previousAdoption(req, { siteId, pageId, mode: locale === 'en' ? 'translate' : 'revise' }, revision) : undefined
    const starterKey = layout && !designPack && page.isHome === true && site.designVersion === 'v1' && site.starterVersion === 1
      ? site.starterKey : undefined
    return { id: pageId, siteId, locale, revision, englishReviewRequired: review === true,
      assistAvailable: assistant && (!undoable || !!undo),
      ...(source && typeof source.title === 'string' && { englishSourceTitle: source.title }),
      ...(undo && { assistUndo: undo.requestId }),
      ...(edit && { positionVersion: await positionVersion(req, siteId, pageId, locale) }),
      ...(page.pageRole === 'contact' && Array.isArray(page.layout) &&
        page.layout.some(block => block?.blockType === 'embeddedForm' && block.hidden !== true) && { embeddedIntake: true }),
      ...(layout && arrange && {displayChoices:await displayChoices(req,site,locale,Number(pageId))}),
      canArrange: arrange, featureChoices: feature.featureChoices,
      ...(starterKey === 'blank' || starterKey === 'brand' || starterKey === 'catalog' || starterKey === 'services'
        ? {starterKey} : {}),
      ...(designPack === 'group' && {groupDesign:true}),
      ...(designPack === 'carbon' && {carbonDesign:true}),
      ...(designPack === 'ruilai' && {ruilaiDesign:true}),
      ...(catalogueAccess && {canReadCatalogue:true}),
      ...(!layout && Array.isArray(page.layout) && { lockedBlocks: page.layout.slice(0,24).map(row => ({
        type: registeredType(row?.blockType) ? row.blockType : null,
        version: Number.isSafeInteger(row?.version) && row.version > 0 ? row.version : null,
        hidden: row?.hidden === true,
      })) }),
      ...photos,
      fields: { title: page.title ?? '', slug: page.slug, leadMode: page.leadMode,
        layout: catalogueAccess ? editable : editable.map(row => omitFields(row,'catalogView')),
        ...(page.pageRole === 'contact' && { intakePlacement: page.intakePlacement ?? 'none' }),
        ...feature.fields, ...(!page.isHome && { pageHero: {
          ...(typeof hero.eyebrow === 'string' && { eyebrow: hero.eyebrow }),
          ...(typeof hero.summary === 'string' && { summary: hero.summary }),
        } }) },
      editableLayout: !!layout }
  }
  const navIds = new Set<string>()
  if (Array.isArray(site.navigation)) for (const row of site.navigation) {
    if (row.hidden === true) continue
    if (row.targetKind === 'page') navIds.add(String(row.pageId))
    if (Array.isArray(row.children)) for (const link of row.children) {
      if (link.hidden !== true && link.targetKind === 'page') navIds.add(String(link.pageId))
    }
  }
  const configure = canWriteSite(req.user,siteId,'site')
  const canList = configure || hasAction(req.user,'history',siteId,'pages') || scopes(req.user, 'read', 'pages')
    .some(scope => scope.site === +siteId && (!scope.locale || scope.locale === locale))
  const result = canList ? await withHistoryRead(req,siteId,'pages',() => req.payload.find({ ...scoped(req, locale), collection: 'pages', draft: true,
    select: { site: true, slug: true, title: true, pageRole: true, _status: true },
    where: { site: { equals: +siteId } }, pagination: false, limit: 0, sort: 'id' })) : { docs: [] }
  const pages = []
  for (const page of result.docs) {
    if (String(page.site) !== siteId) fail('NOT_FOUND')
    const pageId = String(page.id)
    const readable = canReadPage(req.user, siteId, pageId, locale)
    const versions = pageHistoryAccess(req.user,siteId,pageId)
    if (!readable && !configure && !versions.history) continue
    const locales = record(site.enabledModules).bilingual === true ? ['zh','en'] : ['zh']
    const previewLocales = locales.filter(lang => can(req.user, 'preview', siteId, 'pages', pageId, lang))
    pages.push({ id: pageId, siteId, slug: page.slug, title: page.title ?? '', role: page.pageRole,
      permissions: {
        readable, edit: can(req.user, 'edit', siteId, 'pages', pageId, locale), previewLocales,
        readLocales: locales.filter(lang => canReadPage(req.user, siteId, pageId, lang)),
        publish: can(req.user, 'publish', siteId, 'pages', pageId),
        withdraw: configure && can(req.user, 'withdraw', siteId, 'pages', pageId),
        ...versions,
      },
      revision: await getRevision(req, 'page', pageId), draft: page._status === 'draft',
      untranslated: !page.title, inNavigation: (readable || configure) && navIds.has(pageId) })
  }
  const summary = await studioContext(req, site)
  const paths = new Map<number,string>()
  for (const page of pages) {
    if (readablePageSlug(page.slug, page.role === 'home')) {
      paths.set(+page.id, page.role === 'home' ? '/' : '/' + encodeRouteSlug(page.slug))
    }
  }
  const all = configure ? await documentById(req,'site',siteId,'all') : undefined
  const editor = all ? await navigationEditor(req,all,await documentById(req,'site',siteId,'all',false)) : undefined
  const titles = new Map(editor?.navigationChoices.filter(row => row.pageId).map(row => [row.pageId,row]))
  const routes = await pageRouteSummaries(req,siteId,pages.filter(page => configure || page.permissions.readable).map(page => page.id))
  const summaries = pages.map(page => {
    const choice = titles.get(+page.id)
    const publicLocales = editor ? [
      ...(editor.publicPages.has(+page.id) ? ['zh'] : []),
      ...(editor.englishPages.has(+page.id) ? ['en'] : []),
    ] : undefined
    return {...page,...routes.get(page.id),publicLocales,...(choice && {titleZh:choice.title,titleEn:choice.titleEn})}
  })
  const design = resolveDesign(site)
  const shell = site.shell ? record(site.shell) : {}
  const appearance = configure && design.kind === 'v1' && !design.issues.some(issue => issue.code !== 'low-contrast')
    ? {
        colorMode: site.colorMode, brandPrimary: site.brandPrimary, brandAccent: site.brandAccent,
        shell: { ...design.shell, fontPreset: shell.fontPreset ?? 'inherit' },
        ...await brandEditor(req,site),
      } : undefined
  const siteTranslation = all && record(site.enabledModules).bilingual === true
    ? { ...projectSiteTranslation(all,locale,summary.revision,new Set(paths.keys())),
        ...(locale === 'en' ? { terms: (await readPreferences(req,siteId)).terms } : {}) }
    : undefined
  return { site: { ...summary, hasDrafts: summary.hasDrafts || pages.some(page => page.draft) },
    pages:summaries, appearance, navigationChoices:editor?.navigationChoices,
    navigation:editor && 'navigation' in editor ? editor.navigation : undefined,
    navigationWarning:editor && 'navigationWarning' in editor ? editor.navigationWarning : undefined,
    siteTranslation }

}
