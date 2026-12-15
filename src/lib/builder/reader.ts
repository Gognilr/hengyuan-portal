import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { canWriteSite, moduleKeys } from '../site/context'
import { validSlug } from '../site/routes'
import { resolveDesign } from '../design/resolve'
import { paragraphs } from './compile'
import { getRevision } from './store'
import { documentById, fail, id, language, record, requireGrant, scoped, type Obj } from './command-utils'
import { needsTranslationReview } from './offline/assist-command'
import { history } from './history'
import { checkReferences } from './draft'
import { mediaPickerPage, readSiteImages } from './media-picker'
import { projectSiteTranslation } from './site-english-draft'

/** Only a byte-for-structure equivalent simple paragraph document is editable as
 * plain text. Rich text, old blocks and unrecognized subfields never round-trip. */
export function editableText(body: unknown) {
  if (typeof body === 'string') return body
  if (!body || typeof body !== 'object' || !('root' in body)) return
  const root = body.root
  if (!root || typeof root !== 'object' || !('children' in root) || !Array.isArray(root.children)) return
  const plain = root.children.map(p => {
    const leaf = Array.isArray(p?.children) ? p.children[0] : undefined
    return typeof leaf?.text === 'string' ? leaf.text : ''
  }).join('\n')
  if (isDeepStrictEqual(paragraphs(plain), body)) return plain
}

const allowedBlocks = new Set(['intro','mediaFigure','contentList','contactInfo','richText'])
const keys = new Set([
  'id','blockKey','blockType','version','variant','hidden','title','body','alt','media','mobileMedia',
  'focalX','focalY','mobileFocalX','mobileFocalY','tone','density','motion','source','limit','items','targetPageId',
])

function simpleFields(obj: Obj, whitelist: Set<string>) {
  const out: Obj = {}
  for (const [k,v] of Object.entries(obj)) {
    if (v == null) continue
    if (!whitelist.has(k) || !['string','boolean','number'].includes(typeof v)) return
    out[k] = v
  }
  return out
}

export function editableLayout(input: unknown) {
  if (input == null) return []
  if (!Array.isArray(input) || input.length > 24) return
  const blocks: Obj[] = []
  const seen = new Set<string>()
  for (const raw of input) {
    const row = record(raw)
    const { motion, items, body, blockName: _label, ...scalar } = row
    const next = simpleFields(scalar, keys)
    if (!next || typeof next.blockType !== 'string' || !allowedBlocks.has(next.blockType) ||
        !validSlug(next.blockKey) || seen.has(next.blockKey) || next.version !== 1 ||
        typeof next.variant !== 'string' || typeof next.hidden !== 'boolean') return
    seen.add(next.blockKey)
    if (body != null) {
      next.body = editableText(body)
      if (next.body === undefined) return
    }
    if (motion != null) {
      next.motion = simpleFields(record(motion), new Set(['key','version','intensity','periodMs','mobile']))
      if (!next.motion) return
    }
    if (items != null) {
      if (!Array.isArray(items)) return
      const list = items.map(item => simpleFields(record(item), new Set(['label','pageId','id'])))
      if (list.some(item => !item)) return
      next.items = list
    }
    blocks.push(next)
  }
  return blocks
}

function directoryGroupKey(value: unknown) {
  // A missing optional group is unset; an invalid stored key is not authoritative.
  return value == null ? null : validSlug(value) ? value : undefined
}

async function context(req: PayloadRequest, site: Obj) {
  const siteId = id(String(site.id))
  requireGrant(req, siteId, 'page')
  const manager = canWriteSite(req.user, siteId, 'site')
  const live = await documentById(req, 'site', siteId, 'zh', false)
  const published = live._status === 'published' && live.siteStatus === 'active'
  const listed = live._status === 'published' && live.listed === true
  const superAdmin = req.user?.collection === 'users' && req.user.role === 'super_admin'
  const currentGroup = directoryGroupKey(live.directoryGroup)
  const draftGroup = directoryGroupKey(site.directoryGroup)
  const directoryGroupChange = superAdmin && published && site._status === 'draft' &&
    currentGroup !== undefined && draftGroup !== undefined && currentGroup !== draftGroup
    ? { current: currentGroup, draft: draftGroup }
    : undefined
  const mods = record(site.enabledModules)
  return {
    id: siteId, name: site.name, slug: site.slug,
    locales: mods.bilingual === true ? ['zh','en'] : ['zh'],
    state: site.siteStatus, published,
    // Directory draft values are not proof that the visitor directory changed.
    listed, hasDrafts: site._status === 'draft', updatedAt: site.updatedAt,
    ...(req.user?.role === 'super_admin' && site._status === 'draft' &&
      typeof site.listed === 'boolean' && site.listed !== listed ? { draftListed: site.listed } : {}),
    ...(directoryGroupChange ? { directoryGroupChange } : {}),
    permissionLabel: manager ? '站点管理' : '内容编辑',
    permissions: { edit: true, preview: true, configure: manager, singlePage: true, publish: manager,
      history: manager, upload: manager, copy: false },
    revision: await getRevision(req, 'site', siteId), theme: site.theme,
    modules: moduleKeys.filter(k => k !== 'bilingual' && mods[k] === true),
  }
}

function editableNav(value: unknown, paths: ReadonlyMap<number, string>, child = false): Obj[] | undefined {
  if (value == null) return []
  if (!Array.isArray(value)) return
  const items: Obj[] = []
  for (const raw of value) {
    const { children, ...rest } = record(raw)
    const item = simpleFields(rest, new Set(['id','targetKind','pageId','label','href', child ? 'description' : 'badge']))
    if (!item || item.targetKind !== 'page' || typeof item.pageId !== 'number' ||
        typeof item.label !== 'string' || !paths.has(item.pageId)) return
    item.href = paths.get(item.pageId)
    if (!child) {
      item.children = editableNav(children, paths, true)
      if (!item.children) return
    }
    items.push(item)
  }
  return items
}

/** Called after login/role refresh and within the same transaction as revision reads. */
export async function readStudio(req: PayloadRequest, parts: string[]) {
  if (parts.length === 1 && parts[0] === 'sites') {
    const docs = await req.payload.find({ ...scoped(req), collection: 'sites', draft: true,
      where: { designVersion: { equals: 'v1' } }, pagination: false, limit: 0, sort: 'id' })
    // Do not let a published site hide a saved but unpublished page on the list.
    const withDrafts = new Set<string>()
    if (docs.docs.length) {
      const pages = await req.payload.find({ ...scoped(req), collection: 'pages', draft: true,
        where: { and: [{ site: { in: docs.docs.map(site => site.id) } }, { _status: { equals: 'draft' } }] },
        select: { site: true, _status: true }, pagination: false, limit: 0 })
      for (const page of pages.docs) if (page._status === 'draft') withDrafts.add(String(page.site))
    }
    const sites = []
    for (const site of docs.docs) {
      const summary = await context(req, record(site))
      sites.push({ ...summary, hasDrafts: summary.hasDrafts || withDrafts.has(summary.id) })
    }
    return { sites, actorId: String(req.user!.id), account: req.user!.displayName, role: req.user!.role }
  }
  if (parts[0] === 'sites' && parts[2] === 'images' && parts.length === 5) {
    return readSiteImages(req,id(parts[1]),language(parts[3]),mediaPickerPage(parts[4]))
  }
  if (parts[0] === 'sites' && parts[2] === 'history' && parts.length === 5) {
    return history(req, id(parts[1]), parts[3], id(parts[4]))
  }
  if (parts[0] !== 'sites' || parts[2] !== 'pages' || ![4,5].includes(parts.length)) fail('NOT_FOUND')
  const siteId = id(parts[1])
  const locale = language(parts.at(-1))
  const site = await documentById(req, 'site', siteId)
  if (locale === 'en' && record(site.enabledModules).bilingual !== true) fail('NOT_FOUND')
  if (parts.length === 5) {
    const pageId = id(parts[3])
    const page = await documentById(req, 'page', pageId, locale)
    if (String(page.site) !== siteId) fail('NOT_FOUND')
    const layout = editableLayout(page.layout)
    if (layout) await checkReferences(req, siteId, page)
    const revision = await getRevision(req, 'page', pageId)
    const englishReviewRequired = locale === 'en' && await needsTranslationReview(req, pageId, revision)
    return { id: pageId, siteId, locale, revision, englishReviewRequired,
      fields: { title: page.title ?? '', slug: page.slug, leadMode: page.leadMode, layout: layout ?? [] },
      editableLayout: !!layout }
  }
  const navIds = new Set<string>()
  if (Array.isArray(site.navigation)) for (const row of site.navigation) {
    navIds.add(String(row.pageId))
    if (Array.isArray(row.children)) for (const link of row.children) navIds.add(String(link.pageId))
  }
  const result = await req.payload.find({ ...scoped(req, locale), collection: 'pages', draft: true,
    where: { site: { equals: +siteId } }, pagination: false, limit: 0, sort: 'id' })
  const pages = []
  for (const page of result.docs) {
    if (String(page.site) !== siteId) fail('NOT_FOUND')
    const pageId = String(page.id)
    pages.push({ id: pageId, siteId, slug: page.slug, title: page.title ?? '', role: page.pageRole,
      revision: await getRevision(req, 'page', pageId), draft: page._status === 'draft',
      untranslated: !page.title, inNavigation: navIds.has(pageId) })
  }
  const summary = await context(req, site)
  const paths = new Map<number,string>()
  for (const page of pages) paths.set(+page.id, page.slug === 'home' ? '/' : '/' + page.slug)
  const navigation = locale === 'zh' ? editableNav(site.navigation, paths) : undefined
  const design = resolveDesign(site)
  const shell = site.shell ? record(site.shell) : {}
  const appearance = design.kind === 'v1' && !design.issues.some(issue => issue.code !== 'low-contrast')
    ? {
        colorMode: site.colorMode, brandPrimary: site.brandPrimary, brandAccent: site.brandAccent,
        shell: { ...design.shell, fontPreset: shell.fontPreset ?? 'inherit' },
      } : undefined
  const siteTranslation = canWriteSite(req.user,siteId,'site') && record(site.enabledModules).bilingual === true
    ? projectSiteTranslation(await documentById(req,'site',siteId,'all'),locale,summary.revision,new Set(paths.keys()))
    : undefined
  return { site: { ...summary, hasDrafts: summary.hasDrafts || pages.some(page => page.draft) },
    pages, appearance, navigation, siteTranslation }

}
