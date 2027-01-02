import type { BuilderTransport, Enterprise, HistoryVersion, LifecycleData, Locale, ManagedSite, PageSnapshot, PageSummary, ReadPage, Role, SiteContext } from './contracts'
import { moduleNames, themeNames } from './contracts'
import { supportedThemeVersion } from '../../../lib/design/resolve'
import { accessLost, api, isObject, isRevision, makeTransport, numericId, validSegment } from './transport'
import { readablePageSlug, readableSegment } from '../../../lib/site/routes'
import { displayOf } from '../../../lib/design/showcase'
import { catalogueView } from '../../../lib/site/catalogue-contract'
import { openPublicationJournal, publicationSiteIds, type PublicationJournal } from './publication-journal'
import { taskKeys, type TaskKey } from '../../../lib/builder/workbench-contract'
import type { NewsSummary } from '../../../lib/builder/news-contract'
import { hasAsciiControl } from '../../../lib/ascii-controls'
import type { Appearance } from './SiteSettings'
import { destinationKey, destinationKeys, type NavigationChoice, type NavigationRow } from '../../../lib/builder/navigation-contract'
import { isBrandIdentity, isBrandKey, isBrandReview } from '../../../lib/design/brand-contract'
import { pairLanguages, siteTranslation, type SiteLanguages, type SiteTranslation } from './site-translation'
import { validReview, validSettings } from '../../../lib/builder/settings-contract'
import { validFeatureProjection } from '../../../lib/builder/feature-contract'
import { draftRedo } from './draft-redo'
import { workbenchReturn } from './workbench-return'
import { editableLocations, validImageBlock, validPlacement } from '../../../lib/builder/image-slots'
import { editableVariant, registeredType } from '../../../lib/design/registry'

export type Identity = { actorId: string; role: string }
export type SiteBook = {
  site: SiteContext; pages: PageSummary[]; appearance?: Appearance; translation?: SiteTranslation
  navigation?: NavigationRow[]; navigationWarning?: string; navigationChoices?: NavigationChoice[]
}
export class AccessChanged extends Error {}
const malformed = (): never => { throw new Error('Invalid builder projection') }
const unauthorized = (): never => { throw new AccessChanged() }
const oneOf = (value: unknown, ...allowed: string[]) => typeof value === 'string' && allowed.includes(value)
const text = (value: unknown): value is string => typeof value === 'string'
const uniqueIds = (rows: { id: string }[]) => new Set(rows.map(row => row.id)).size === rows.length
const builderRole = (role: string): role is Role =>
  oneOf(role, 'super_admin', 'site_admin', 'site_editor', 'hr', 'business', 'compliance', 'procurement')

async function get(request: BuilderTransport, path: string, signal: AbortSignal) {
  const reply = await request({ method: 'GET', path: api + path }, signal)
  if (accessLost(reply.status)) return unauthorized()
  if (reply.status !== 200 || !isObject(reply.body)) return malformed()
  return reply.body
}

export async function readSettings(request: BuilderTransport, site: SiteContext, signal: AbortSignal) {
  if (!site.permissions.configure) return unauthorized()
  const result = await get(request, '/sites/' + site.id + '/settings', signal)
  if (!validReview(result,site.id) || result.revision !== site.revision || result.state !== site.state) return malformed()
  return result
}

export async function readManagedSettings(request: BuilderTransport, siteId: string, signal: AbortSignal) {
  if (!numericId(siteId)) return unauthorized()
  const { site, settings } = await get(request, '/sites/' + siteId + '/managed-settings', signal)
  if (!isSite(site) || site.id !== siteId || !site.permissions.configure || !validReview(settings,siteId) ||
      settings.revision !== site.revision || settings.state !== site.state) return malformed()
  return { site, settings }
}

export async function readEffectiveSettings(request: BuilderTransport, siteId: string, signal: AbortSignal) {
  if (!numericId(siteId)) return unauthorized()
  const data = await get(request, '/sites/' + siteId + '/effective-settings', signal)
  if (data.siteId !== siteId || (data.current !== null && !validSettings(data.current)) ||
      (data.domain !== null && typeof data.domain !== 'string')) return malformed()
  return { siteId, current: data.current, domain: data.domain }
}

export function validNewsSummary(value: unknown, bilingual: boolean): value is NewsSummary {
  return isObject(value) && [value.create,value.translate,value.design,value.drafts].every(v => typeof v === 'boolean') &&
    (!value.translate || bilingual) && Array.isArray(value.tasks) &&
    value.tasks.every((task): task is NewsSummary['tasks'][number] => isObject(task) && numericId(task.id) &&
      (task.kind === undefined || oneOf(task.kind,'edit','translate','review')) &&
      (task.title === undefined || text(task.title)) &&
      (task.locale === undefined || task.locale === 'zh' || bilingual && task.locale === 'en') &&
      (task.time === undefined || text(task.time) && Number.isFinite(Date.parse(task.time))) &&
      text(task.label) && !!task.label.trim() && !hasAsciiControl(task.label)) && uniqueIds(value.tasks)
}

function isSite(s: unknown): s is SiteContext {
  if (!isObject(s) || !numericId(s.id) || !text(s.name) || !readableSegment(s.slug) ||
      !isRevision(s.revision) || !text(s.permissionLabel) || !text(s.updatedAt) ||
      !oneOf(s.state, 'staging', 'active', 'paused') || !text(s.theme) || !Object.hasOwn(themeNames, s.theme) ||
      (s.themeVersion !== undefined && !supportedThemeVersion(s.themeVersion)) ||
      !Array.isArray(s.modules) || !s.modules.every(m => text(m) && Object.hasOwn(moduleNames, m)) ||
      (s.liveEnglish !== undefined && typeof s.liveEnglish !== 'boolean') ||
      !Array.isArray(s.locales) || s.locales[0] !== 'zh' ||
      !(s.locales.length === 1 || (s.locales.length === 2 && s.locales[1] === 'en')) ||
      (s.news !== undefined && (!s.modules.includes('news') || !validNewsSummary(s.news,s.locales.includes('en')))) ||
      ![s.published, s.listed, s.hasDrafts].every(x => typeof x === 'boolean') ||
      (s.issueCount !== undefined && !(typeof s.issueCount === 'number' && Number.isSafeInteger(s.issueCount) && s.issueCount >= 0))) return false
  const grants = s.permissions
  return (s.previewLocale === undefined || s.locales.includes(s.previewLocale)) &&
    (s.readLocale === undefined || s.locales.includes(s.readLocale)) && isObject(grants) &&
    [grants.links,grants.accounts,grants.footage,grants.documents,grants.qualifications,
      grants.profiles,grants.units,grants.sharing,grants.journal,grants.tour,grants.application,
      grants.delivery,grants.technical,grants.prices,grants.procurement,grants.disclosures,grants.supply,
      grants.project,grants.proof,grants.redesign,grants.exchange,grants.offboard,
      grants.quality,grants.runAudit,grants.incident,grants.releaseRules,grants.releaseAudit,grants.historyAppearance,grants.historyNavigation]
      .every(v => v === undefined || typeof v === 'boolean') &&
    (grants.publishIds === undefined || (Array.isArray(grants.publishIds) && grants.publishIds.every(numericId))) &&
    ['edit','preview','configure','singlePage','publish','history','upload','copy','withdraw','first','createPage','restoreAppearance']
    .every(key => typeof grants[key] === 'boolean')
}

async function studioAccess({ actorId, role }: Identity, signal: AbortSignal) {
  if (!numericId(actorId) || !builderRole(role)) return unauthorized()
  const body = await get(makeTransport(), '/workbench', signal)
  if (body.actorId !== actorId || body.role !== role || !text(body.sessionScope) ||
      !/^[A-Za-z0-9_-]{43}$/.test(body.sessionScope)) return unauthorized()
  const { platform, roleLabel, tasks, expiresIn, canRecord } = body
  if (!isObject(platform) || typeof platform.create !== 'boolean' || typeof platform.directory !== 'boolean' ||
      typeof platform.assistant !== 'boolean' || typeof platform.lifecycle !== 'boolean' || !text(roleLabel) ||
      (platform.superAdmin !== undefined && typeof platform.superAdmin !== 'boolean') ||
      (platform.accounts !== undefined && typeof platform.accounts !== 'boolean') ||
      (platform.editions !== undefined && typeof platform.editions !== 'boolean') ||
      (platform.fleet !== undefined && typeof platform.fleet !== 'boolean') ||
      (platform.recovery !== undefined && typeof platform.recovery !== 'boolean') ||
      (platform.environment !== undefined && typeof platform.environment !== 'boolean') ||
      typeof canRecord !== 'boolean' || !(expiresIn === null || expiresIn === 0 || isRevision(expiresIn)) ||
      !isObject(tasks) || !(tasks.version === 0 || isRevision(tasks.version)) || !Array.isArray(tasks.hidden) ||
      !tasks.hidden.every((k): k is TaskKey => taskKeys.includes(k)) || signal.aborted) return malformed()
  return {
    role, roleLabel, canRecord, assistAvailable: body.assistAvailable === true,
    tasks: { version: tasks.version, hidden: tasks.hidden }, expiresIn, sessionScope: body.sessionScope,
    platform: {
      superAdmin: platform.superAdmin === true, accounts: platform.accounts === true,
      create: platform.create, directory: platform.directory, assistant: platform.assistant, lifecycle: platform.lifecycle === true,
      editions: platform.editions === true, fleet: platform.fleet === true,
      recovery: platform.recovery === true, environment: platform.environment === true,
    },
    account: text(body.account) && body.account.trim() ? body.account : '账号 ' + actorId,
    request: makeTransport({ actorId, role, sessionScope: body.sessionScope }),
  }
}

export async function readManagement(request: BuilderTransport, signal: AbortSignal): Promise<LifecycleData> {
  const { enterprises, managedSites } = await get(request, '/workbench/management', signal)
  if (!Array.isArray(enterprises) || !enterprises.every((row): row is Enterprise =>
    isObject(row) && numericId(row.id) && text(row.name) && !!row.name.trim()) || !uniqueIds(enterprises)) return malformed()
  const ids = new Set(enterprises.map(row => row.id))
  if (!Array.isArray(managedSites) || !managedSites.every((row): row is ManagedSite =>
    isObject(row) && numericId(row.id) && text(row.name) && text(row.slug) &&
    (row.enterpriseId === null || numericId(row.enterpriseId) && ids.has(row.enterpriseId)) &&
    (row.brandPack == null || isBrandKey(row.brandPack)) &&
    isRevision(row.revision) && oneOf(row.state, 'staging', 'active', 'paused')) || !uniqueIds(managedSites)) return malformed()
  return { enterprises, managedSites }
}

export async function bootstrap(identity: Identity, signal: AbortSignal, prior?: PublicationJournal, requestedSite?: string) {
  const { sessionScope, ...access } = await studioAccess(identity, signal)
  const candidates = new Set(publicationSiteIds(prior))
  if (requestedSite) candidates.add(requestedSite)
  const sites: SiteContext[] = []
  const requested = [...candidates]
  for (let offset = 0; offset < requested.length; offset += 25) {
    const ids = requested.slice(offset, offset + 25)
    const reply = await access.request({ method: 'POST', path: api + '/workbench/receipts', body: { ids } }, signal)
    if (accessLost(reply.status)) return unauthorized()
    if (reply.status !== 200 || !isObject(reply.body) || !Array.isArray(reply.body.sites) ||
        !reply.body.sites.every(isSite) || !uniqueIds(reply.body.sites) ||
        reply.body.sites.some(site => !ids.includes(site.id)) || signal.aborted) return malformed()
    sites.push(...reply.body.sites)
  }
  if (signal.aborted) return malformed()
  let publications = prior
  if (!publications?.reconnect(identity.actorId, access.role, sessionScope, sites)) {
    publications?.close(true)
    publications = await openPublicationJournal(identity.actorId, access.role, sessionScope, sites, signal)
  }
  return { ...access, sites, publications, draftRedo: draftRedo(sessionScope), returnPoint: workbenchReturn(sessionScope) }
}

// A lost response may hide a successful founder grant. Never replay a write
// through the old binding or carry the previous permissions into the editor.
export function resumeCreation(identity: Identity): BuilderTransport {
  return async (command, signal) => {
    try {
      const access = await studioAccess(identity, signal)
      if (!access.platform.create) return { status: 403, body: null }
      return access.request(command, signal)
    } catch (error) {
      if (error instanceof AccessChanged) return { status: 403, body: null }
      throw error
    }
  }
}

function isPage(p: unknown): p is PageSummary {
  if (!isObject(p) || !isObject(p.permissions)) return false
  const g = p.permissions
  if (![g.readable,g.edit,g.publish,g.withdraw,g.restore].every(v => typeof v === 'boolean') ||
      (g.history !== undefined && typeof g.history !== 'boolean') ||
      ![g.previewLocales,g.readLocales].every(list => Array.isArray(list) && list.every(v => oneOf(v,'zh','en')))) return false
  return isObject(p) && numericId(p.id) && numericId(p.siteId) && text(p.slug) && text(p.title) &&
    [p.titleZh,p.titleEn,p.publishedSlug].every(v => v === undefined || text(v)) &&
    (p.withdrawn === undefined || typeof p.withdrawn === 'boolean') &&
    (p.oldPaths === undefined || Array.isArray(p.oldPaths) && p.oldPaths.every(text)) &&
    isRevision(p.revision) && oneOf(p.role, 'home','standard','contact','feature') && typeof p.draft === 'boolean' &&
    (p.publicLocales === undefined || Array.isArray(p.publicLocales) && p.publicLocales.every(lang => oneOf(lang,'zh','en'))) &&
    typeof p.inNavigation === 'boolean' && (p.references === undefined || (Array.isArray(p.references) && p.references.every(text)))
}

function isAppearance(a: unknown): a is Appearance {
  return isObject(a) && oneOf(a.colorMode, 'custom', 'inherit') && isObject(a.shell) &&
    (a.brandIdentity == null || isBrandIdentity(a.brandIdentity)) &&
    (a.brandReview === undefined || isBrandReview(a.brandReview)) &&
    (a.brandPrimary == null || text(a.brandPrimary)) && (a.brandAccent == null || text(a.brandAccent)) &&
    oneOf(a.shell.header, 'top','overlay','masthead','rail') && oneOf(a.shell.footer, 'simple','directory') &&
    oneOf(a.shell.fontPreset, 'inherit','sans','editorial') && oneOf(a.shell.density, 'normal','airy','compact')
}
function validDestination(row: Record<string,unknown>, pages: PageSummary[]) {
  if (!text(row.href) || !text(row.targetKind) || !Object.hasOwn(destinationKeys,row.targetKind)) return false
  const field = destinationKeys[row.targetKind as NavigationRow['targetKind']]
  if (Object.values(destinationKeys).some(other => other !== field && row[other] !== undefined)) return false
  if (field === 'pageId') return isRevision(row.pageId) && pages.some(page => Number(page.id) === row.pageId)
  if (field === 'targetSiteId') return isRevision(row.targetSiteId)
  return text(row[field]) && !!row[field].trim()
}
function validChoices(items: unknown, pages: PageSummary[]): items is NavigationChoice[] {
  return Array.isArray(items) && items.every((row): row is NavigationChoice => isObject(row) &&
    validDestination(row,pages) && text(row.title) && (row.titleEn === undefined || text(row.titleEn)) &&
    typeof row.published === 'boolean') && new Set(items.map(destinationKey)).size === items.length
}
function validNavigation(items: unknown, pages: PageSummary[], nested = false, ids = new Set<string>()): items is NavigationRow[] {
  return Array.isArray(items) && items.length <= (nested ? 8 : 12) && items.every(row => {
    if (!isObject(row) || !text(row.id) || !/^[a-zA-Z0-9_-]{1,64}$/.test(row.id) || ids.has(row.id) || !validDestination(row,pages) ||
        !text(row.label) || ![row.labelEn,row.badge,row.badgeEn,row.description,row.descriptionEn].every(v => v === undefined || text(v)) ||
        (row.hidden !== undefined && typeof row.hidden !== 'boolean') ||
        (nested ? row.badge || row.badgeEn : row.description || row.descriptionEn)) return false
    ids.add(row.id)
    return row.children === undefined || (!nested && validNavigation(row.children,pages,true,ids))
  })
}

export async function readSite(request: BuilderTransport, siteId: string, locale: Locale, signal: AbortSignal): Promise<SiteBook> {
  if (!numericId(siteId)) return unauthorized()
  const response = await get(request, '/sites/' + siteId + '/pages/' + locale, signal)
  return siteBookFrom(response, siteId, locale)
}

export function siteBookFrom(input: unknown, siteId: string, locale: Locale): SiteBook {
  if (!isObject(input)) return malformed()
  const { site, pages, appearance, navigation, navigationChoices, navigationWarning, siteTranslation: projection } = input
  if (!isSite(site) || !Array.isArray(pages) || !pages.every(isPage) || !uniqueIds(pages)) return malformed()
  if (site.id !== siteId || !site.locales.includes(locale) || pages.some(p => p.siteId !== siteId)) return unauthorized()
  return {
    site, pages: [...pages].sort((a, b) => Number(a.id) - Number(b.id)),
    appearance: isAppearance(appearance) ? appearance : undefined,
    navigation: site.permissions.configure && !navigationWarning && validNavigation(navigation, pages) ? navigation : undefined,
    navigationChoices: site.permissions.configure && validChoices(navigationChoices,pages) ? navigationChoices : undefined,
    navigationWarning: site.permissions.configure && text(navigationWarning) ? navigationWarning : undefined,
    translation: siteTranslation(projection, site, pages, locale),
  }
}

export async function readSiteLanguages(
  request: BuilderTransport, siteId: string, signal: AbortSignal, current?: { book: SiteBook; locale: Locale },
): Promise<SiteLanguages | undefined> {
  const read = (locale: Locale) => current?.locale === locale ? current.book : readSite(request, siteId, locale, signal)
  const zh = await read('zh')
  if (signal.aborted) return
  if (zh.site.id !== siteId || !zh.site.permissions.configure || !zh.site.locales.includes('en')) return unauthorized()
  const en = await read('en')
  if (signal.aborted) return
  if (en.site.id !== siteId || !en.site.permissions.configure || !en.site.locales.includes('en')) return unauthorized()
  if (zh.site.revision !== en.site.revision || zh.site.slug !== en.site.slug ||
      zh.pages.length !== en.pages.length || zh.pages.some((page, i) =>
        page.id !== en.pages[i].id || page.slug !== en.pages[i].slug || page.role !== en.pages[i].role)) return malformed()
  return pairLanguages(zh.site, zh.pages, zh.translation, en.translation)
}

function safeItems(block: Record<string, unknown>) {
  const { items } = block
  if (items === undefined) return true
  if (!Array.isArray(items) || items.length > 12) return false
  const manual = block.blockType === 'contentList' && block.source === 'manual'
  return items.every(item => {
    if (!isObject(item) || !isRevision(item.pageId) || (item.id !== undefined && !text(item.id))) return false
    // Do not synthesize a translated label or manufacture a row id.
    return text(item.label) || (manual && item.label == null && text(item.id) && !!item.id.trim())
  })
}

function isSnapshot(value: unknown): value is PageSnapshot {
  if (!isObject(value) || !isObject(value.fields) || !isRevision(value.revision) ||
      !(value.positionVersion === undefined || value.positionVersion === 0 || isRevision(value.positionVersion)) ||
      typeof value.editableLayout !== 'boolean' ||
      (value.groupDesign !== undefined && value.groupDesign !== true) ||
      (value.carbonDesign !== undefined && (value.carbonDesign !== true || value.groupDesign === true)) ||
      (value.ruilaiDesign !== undefined && (value.ruilaiDesign !== true || value.groupDesign === true || value.carbonDesign === true)) ||
      (value.assistAvailable !== undefined && typeof value.assistAvailable !== 'boolean') ||
      (value.assistUndo !== undefined && (!text(value.assistUndo) || !/^[a-zA-Z0-9_-]{8,64}$/.test(value.assistUndo))) ||
      (value.englishSourceTitle !== undefined && (value.locale !== 'en' || !text(value.englishSourceTitle))) ||
      !(value.englishReviewRequired == null || typeof value.englishReviewRequired === 'boolean')) return false
  const { title, slug, leadMode, layout, pageHero } = value.fields
  if (value.imageBasis !== undefined && (typeof value.imageBasis !== 'string' || !/^[a-f0-9]{64}$/.test(value.imageBasis) ||
      typeof value.canEditShared !== 'boolean' || !Array.isArray(value.images) || !Array.isArray(value.imageIssues) ||
      !value.images.every(image => isObject(image) && isRevision(image.id) && isRevision(image.revision) &&
        isObject(image.owner) && image.owner.siteId === value.siteId && typeof image.alt === 'string' &&
        typeof image.src === 'string' && /^\/api\/media\/file\/[^/\\?#]+$/.test(image.src)))) return false
  if (value.canArrange !== undefined && typeof value.canArrange !== 'boolean' ||
      value.canReadCatalogue !== undefined && (typeof value.canReadCatalogue !== 'boolean' ||
        value.canReadCatalogue && !value.canArrange) ||
      value.embeddedIntake !== undefined && (typeof value.embeddedIntake !== 'boolean' || value.fields.pageRole !== 'contact') ||
      value.fields.intakePlacement !== undefined && (value.fields.pageRole !== 'contact' ||
        !oneOf(value.fields.intakePlacement, 'none', 'contact', 'legacy')) ||
      !validFeatureProjection(value.fields, value.featureChoices) ||
      pageHero !== undefined && (!isObject(pageHero) ||
        !Object.entries(pageHero).every(([k,v]) => oneOf(k, 'eyebrow', 'summary') && text(v)))) return false
  if (!text(title) || !readablePageSlug(slug, slug === 'home') || !oneOf(leadMode, 'auto','none','story','finder','split','gallery') ||
      !Array.isArray(layout) || layout.length > 24 || (!value.editableLayout && layout.length)) return false
  const keys = new Set<string>()
  const ids = new Set<string>()
  if (value.lockedBlocks !== undefined && (value.editableLayout || !Array.isArray(value.lockedBlocks) ||
      value.lockedBlocks.length > 24 || !value.lockedBlocks.every(row => isObject(row) &&
        (row.type === null || registeredType(row.type)) && (row.version === null || isRevision(row.version)) &&
        typeof row.hidden === 'boolean'))) return false
  function acceptId(id: unknown) {
    if (!text(id) || !id.trim() || ids.has(id)) return false
    ids.add(id)
    return true
  }
  for (const b of layout) {
    if (!isObject(b) || !text(b.blockKey) || !validSegment(b.blockKey) || keys.has(b.blockKey) ||
        !acceptId(b.id) || !editableVariant(b.blockType,b.variant) || !editableLocations(b) ||
        !text(b.variant) || b.version !== 1 || typeof b.hidden !== 'boolean' || !validImageBlock(b) ||
        b.showcase!=null && (b.blockType!=='intro'||b.variant==='locations'||!displayOf(b.showcase)) ||
        b.catalogView != null && (b.blockType !== 'contentList' || b.source !== 'products' ||
          !value.canReadCatalogue || !catalogueView(b.catalogView)) ||
        Array.isArray(b.imageSlots) && !b.imageSlots.every(row => validPlacement(row,true)) ||
        ![b.title, b.body, b.alt].every(x => x === undefined || text(x)) ||
        !safeItems(b) || Array.isArray(b.items) && b.items.some(item => !acceptId(item.id) || 'localKey' in item)) return false
    keys.add(b.blockKey)
  }
  return true
}

export const readSnapshot = (request: BuilderTransport): ReadPage => async ({ siteId, pageId, locale }, signal) => {
  if (!numericId(siteId) || !numericId(pageId)) return 'denied'
  try {
    const page = await get(request, '/sites/' + siteId + '/pages/' + pageId + '/' + locale, signal)
    if (page.siteId !== siteId || page.id !== pageId || page.locale !== locale) return 'denied'
    if (isSnapshot(page)) return page
    // Unknown rows are never normalized into replacement blocks. Keep the
    // page's own fields editable if they are safe.
    if (isObject(page.fields)) {
      const readOnly = { ...page, fields: { ...page.fields, layout: [] }, editableLayout: false }
      if (isSnapshot(readOnly)) return readOnly
    }
    return malformed()
  } catch (error) {
    if (error instanceof AccessChanged) return 'denied'
    throw error
  }
}

export type HistoryTarget = { scope: HistoryVersion['scope']; objectId: string }
export async function readHistory(request: BuilderTransport, siteId: string, target: HistoryTarget, signal: AbortSignal) {
  const { scope, objectId } = target
  if (!numericId(siteId) || !numericId(objectId)) return unauthorized()
  const { versions } = await get(request, '/sites/' + siteId + '/history/' + scope + '/' + objectId, signal)
  if (!Array.isArray(versions) || !versions.every((v): v is HistoryVersion =>
    isObject(v) && v.siteId === siteId && v.scope === scope && v.objectId === objectId && numericId(v.versionId) &&
    (v.readOnly === undefined || typeof v.readOnly === 'boolean') &&
    text(v.title) && text(v.createdAt) && text(v.author) && isRevision(v.baseRevision) &&
    Array.isArray(v.unavailable) && v.unavailable.every(text) && Array.isArray(v.fields) &&
    v.fields.every(f => isObject(f) && text(f.label) && text(f.current) && text(f.historical) &&
      (f.group === undefined || text(f.group) && !!f.group.trim()) &&
      (f.blocked === undefined || text(f.blocked) && !!f.blocked.trim())))) return malformed()
  return versions
}
