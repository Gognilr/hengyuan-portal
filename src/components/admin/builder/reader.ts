import type { BuilderTransport, DirectorySite, Enterprise, HistoryVersion, LifecycleData, Locale, ManagedSite, PageSnapshot, PageSummary, ReadPage, Role, SiteContext } from './contracts'
import { moduleNames, themeNames } from './contracts'
import { accessLost, api, isObject, isRevision, makeTransport, numericId, validSegment } from './transport'
import { readablePageSlug, readableSegment } from '../../../lib/site/routes'
import { openPublicationJournal, type PublicationJournal } from './publication-journal'
import type { Appearance, NavItem } from './SiteSettings'
import { pairLanguages, siteTranslation, type SiteLanguages, type SiteTranslation } from './site-translation'
import { validReview } from '../../../lib/builder/settings-contract'
import { validFeatureProjection } from '../../../lib/builder/feature-contract'
import { draftRedo } from './draft-redo'
import { validImageBlock, validPlacement } from '../../../lib/builder/image-slots'

export type Identity = { actorId: string; role: string }
export type SiteBook = {
  site: SiteContext; pages: PageSummary[]; appearance?: Appearance; navigation?: NavItem[]; translation?: SiteTranslation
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

function isSite(s: unknown): s is SiteContext {
  if (!isObject(s) || !numericId(s.id) || !text(s.name) || !readableSegment(s.slug) ||
      !isRevision(s.revision) || !text(s.permissionLabel) || !text(s.updatedAt) ||
      !oneOf(s.state, 'staging', 'active', 'paused') || !text(s.theme) || !Object.hasOwn(themeNames, s.theme) ||
      !Array.isArray(s.modules) || !s.modules.every(m => text(m) && Object.hasOwn(moduleNames, m)) ||
      (s.liveEnglish !== undefined && typeof s.liveEnglish !== 'boolean') ||
      !Array.isArray(s.locales) || s.locales[0] !== 'zh' ||
      !(s.locales.length === 1 || (s.locales.length === 2 && s.locales[1] === 'en')) ||
      ![s.published, s.listed, s.hasDrafts].every(x => typeof x === 'boolean') ||
      (s.issueCount !== undefined && !(typeof s.issueCount === 'number' && Number.isSafeInteger(s.issueCount) && s.issueCount >= 0))) return false
  const grants = s.permissions
  return (s.previewLocale === undefined || s.locales.includes(s.previewLocale)) &&
    (s.readLocale === undefined || s.locales.includes(s.readLocale)) && isObject(grants) &&
    (grants.publishIds === undefined || (Array.isArray(grants.publishIds) && grants.publishIds.every(numericId))) &&
    ['edit','preview','configure','singlePage','publish','history','upload','copy','withdraw','first','createPage','restoreAppearance']
    .every(key => typeof grants[key] === 'boolean')
}

async function studioAccess({ actorId, role }: Identity, signal: AbortSignal) {
  if (!numericId(actorId) || !builderRole(role)) return unauthorized()
  const body = await get(makeTransport(), '/sites', signal)
  if (body.actorId !== actorId || body.role !== role || !text(body.sessionScope) ||
      !/^[A-Za-z0-9_-]{43}$/.test(body.sessionScope)) return unauthorized()
  const { sites, directorySites, platform } = body
  if (!Array.isArray(sites) || !sites.every(isSite) || !uniqueIds(sites) || signal.aborted) return malformed()
  if (!isObject(platform) || typeof platform.create !== 'boolean' || typeof platform.directory !== 'boolean' ||
      typeof platform.assistant !== 'boolean' || !Array.isArray(directorySites) ||
      (!platform.directory && directorySites.length) ||
      !directorySites.every((site): site is DirectorySite => isObject(site) && numericId(site.id) &&
        text(site.name) && readableSegment(site.slug) && site.published === true &&
        typeof site.listed === 'boolean') || !uniqueIds(directorySites)) return malformed()
  let management: LifecycleData | undefined
  const { enterprises, managedSites } = body
  if (platform.lifecycle === true) {
    if (!Array.isArray(enterprises) || !enterprises.every((row): row is Enterprise =>
      isObject(row) && numericId(row.id) && text(row.name) && !!row.name.trim()) || !uniqueIds(enterprises)) return malformed()
    const ids = new Set(enterprises.map(row => row.id))
    if (!Array.isArray(managedSites) || !managedSites.every((row): row is ManagedSite =>
      isObject(row) && numericId(row.id) && text(row.name) && text(row.slug) &&
      (row.enterpriseId === null || numericId(row.enterpriseId) && ids.has(row.enterpriseId)) &&
      isRevision(row.revision) && oneOf(row.state, 'staging', 'active', 'paused')) || !uniqueIds(managedSites)) return malformed()
    management = { enterprises, managedSites }
  } else if (platform.lifecycle !== false && platform.lifecycle !== undefined ||
    enterprises !== undefined || managedSites !== undefined) return malformed()
  return {
    sites, role, management, directorySites, sessionScope: body.sessionScope,
    platform: { create: platform.create, directory: platform.directory, assistant: platform.assistant, lifecycle: platform.lifecycle === true },
    account: text(body.account) && body.account.trim() ? body.account : '账号 ' + actorId,
    request: makeTransport({ actorId, role, sessionScope: body.sessionScope }),
  }
}

export async function bootstrap(identity: Identity, signal: AbortSignal, prior?: PublicationJournal) {
  const { sessionScope, ...access } = await studioAccess(identity, signal)
  let publications = prior
  if (!publications?.reconnect(identity.actorId, access.role, sessionScope, access.sites)) {
    publications?.close(true)
    publications = await openPublicationJournal(identity.actorId, access.role, sessionScope, access.sites, signal)
  }
  return { ...access, publications, draftRedo: draftRedo(sessionScope) }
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
      ![g.previewLocales,g.readLocales].every(list => Array.isArray(list) && list.every(v => oneOf(v,'zh','en')))) return false
  return isObject(p) && numericId(p.id) && numericId(p.siteId) && text(p.slug) && text(p.title) &&
    isRevision(p.revision) && oneOf(p.role, 'home','standard','contact','feature') && typeof p.draft === 'boolean' &&
    typeof p.inNavigation === 'boolean' && (p.references === undefined || (Array.isArray(p.references) && p.references.every(text)))
}

function isAppearance(a: unknown): a is Appearance {
  return isObject(a) && oneOf(a.colorMode, 'custom', 'inherit') && isObject(a.shell) &&
    (a.brandPrimary == null || text(a.brandPrimary)) && (a.brandAccent == null || text(a.brandAccent)) &&
    oneOf(a.shell.header, 'top','overlay','masthead','rail') && oneOf(a.shell.footer, 'simple','directory') &&
    oneOf(a.shell.fontPreset, 'inherit','sans','editorial') && oneOf(a.shell.density, 'normal','airy','compact')
}
function validNavigation(items: unknown, pages: PageSummary[], nested = false): items is NavItem[] {
  return Array.isArray(items) && items.length <= (nested ? 8 : 12) && items.every(row => isObject(row) &&
    text(row.label) && text(row.href) && row.targetKind === 'page' && isRevision(row.pageId) &&
    pages.some(p => Number(p.id) === row.pageId) && (row.children === undefined ||
      (!nested && validNavigation(row.children, pages, true))))
}

export async function readSite(request: BuilderTransport, siteId: string, locale: Locale, signal: AbortSignal): Promise<SiteBook> {
  if (!numericId(siteId)) return unauthorized()
  const response = await get(request, '/sites/' + siteId + '/pages/' + locale, signal)
  return siteBookFrom(response, siteId, locale)
}

export function siteBookFrom(input: unknown, siteId: string, locale: Locale): SiteBook {
  if (!isObject(input)) return malformed()
  const { site, pages, appearance, navigation, siteTranslation: projection } = input
  if (!isSite(site) || !Array.isArray(pages) || !pages.every(isPage) || !uniqueIds(pages)) return malformed()
  if (site.id !== siteId || !site.locales.includes(locale) || pages.some(p => p.siteId !== siteId)) return unauthorized()
  return {
    site, pages: [...pages].sort((a, b) => Number(a.id) - Number(b.id)),
    appearance: isAppearance(appearance) ? appearance : undefined,
    navigation: locale === 'zh' && validNavigation(navigation, pages) ? navigation : undefined,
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
      typeof value.editableLayout !== 'boolean' ||
      !(value.englishReviewRequired == null || typeof value.englishReviewRequired === 'boolean')) return false
  const { title, slug, leadMode, layout, pageHero } = value.fields
  if (value.imageBasis !== undefined && (typeof value.imageBasis !== 'string' || !/^[a-f0-9]{64}$/.test(value.imageBasis) ||
      typeof value.canEditShared !== 'boolean' || !Array.isArray(value.images) || !Array.isArray(value.imageIssues) ||
      !value.images.every(image => isObject(image) && isRevision(image.id) && isRevision(image.revision) &&
        isObject(image.owner) && image.owner.siteId === value.siteId && typeof image.alt === 'string' &&
        typeof image.src === 'string' && /^\/api\/media\/file\/[^/\\?#]+$/.test(image.src)))) return false
  if (value.canArrange !== undefined && typeof value.canArrange !== 'boolean' ||
      !validFeatureProjection(value.fields, value.featureChoices) ||
      pageHero !== undefined && (!isObject(pageHero) ||
        !Object.entries(pageHero).every(([k,v]) => oneOf(k, 'eyebrow', 'summary') && text(v)))) return false
  if (!text(title) || !readablePageSlug(slug, slug === 'home') || !oneOf(leadMode, 'auto','none','story','finder','split','gallery') ||
      !Array.isArray(layout) || layout.length > 24 || (!value.editableLayout && layout.length)) return false
  const keys = new Set<string>()
  const ids = new Set<string>()
  function acceptId(id: unknown) {
    if (!text(id) || !id.trim() || ids.has(id)) return false
    ids.add(id)
    return true
  }
  for (const b of layout) {
    if (!isObject(b) || !text(b.blockKey) || !validSegment(b.blockKey) || keys.has(b.blockKey) ||
        !acceptId(b.id) || !oneOf(b.blockType, 'intro','richText','mediaFigure','contactInfo','contentList') ||
        !text(b.variant) || b.version !== 1 || typeof b.hidden !== 'boolean' || !validImageBlock(b) ||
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
    text(v.title) && text(v.createdAt) && text(v.author) && isRevision(v.baseRevision) &&
    Array.isArray(v.unavailable) && v.unavailable.every(text) && Array.isArray(v.fields) &&
    v.fields.every(f => isObject(f) && text(f.label) && text(f.current) && text(f.historical)))) return malformed()
  return versions
}
