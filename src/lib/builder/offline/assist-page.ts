import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { documentById, fail, record, requireGrant, save, signature, type Obj } from '../command-utils'
import { pageDraft } from '../draft'
import { appendEvent, database, firstRow, getRevision } from '../store'
import type { Ticket } from './candidate'
import { fixedEnglish, localRules, readTranslation } from './policy'
import { previewProjectGallery } from './revision'

type PageIntent = Extract<Ticket['intent'], { mode: 'translate' | 'revise' }>
export type PageTarget = Omit<PageIntent, 'siteRevision'>

export async function needsTranslationReview(req: PayloadRequest, pageId: string, revision: number, locale: 'zh' | 'en' = 'zh') {
  const page = await documentById(req, 'page', pageId, locale)
  const siteId = String(page.site)
  if (await getRevision(req, 'page', pageId) !== revision) fail('STALE')
  const db = await database(req)
  const last = await firstRow<{action: string}>(db, sql`SELECT action FROM builder_events
    WHERE object_kind='page' AND object_id=${pageId} AND site_id=${siteId} AND outcome='success'
      AND action IN ('assist-translate','save-en-title') AND to_rev<=${revision}
    ORDER BY to_rev DESC, id DESC LIMIT 1`)
  return last?.action === 'assist-translate'
}

function reject(): never {
  fail('SCOPE_VIOLATION', '/allowPaths', '只可调整首页指定项目列表，或为未填写的英文标题提供离线建议。')
}

async function previousChange(req: PayloadRequest, intent: PageTarget, revision: number) {
  const db = await database(req)
  const actorId = String(req.user!.id)
  const { siteId, pageId, undoRequestId } = intent
  return firstRow<{id: number}>(db, sql`SELECT id FROM builder_events
    WHERE actor_id=${actorId} AND site_id=${siteId} AND object_kind='page' AND object_id=${pageId}
      AND request_id=${undoRequestId} AND action='assist-revise' AND outcome='success' AND to_rev=${revision}`)
}

/** Called on preview and again in the same transaction as the eventual draft save.
 * The request never supplies replacement content or a generic patch object. */
export async function pageOption(req: PayloadRequest, target: PageTarget, base: number) {
  const { mode, siteId, pageId, undoRequestId } = target
  requireGrant(req, siteId, 'page', 'edit', pageId, mode === 'translate' ? 'en' : undefined)
  const site = await documentById(req, 'site', siteId)
  const page = await documentById(req, 'page', pageId)
  if (String(page.site) !== siteId) fail('NOT_FOUND')
  if (await getRevision(req, 'page', pageId) !== base) fail('STALE')
  const siteRevision = await getRevision(req, 'site', siteId)
  const intent: PageIntent = { ...target, siteRevision }

  if (mode === 'translate') {
    if (record(site.enabledModules).bilingual !== true) fail('DENIED')
    const en = await documentById(req, 'page', pageId, 'en')
    if (String(en.site) !== siteId || (en.title != null && en.title !== '')) reject()
    const now = Date.now()
    const candidate = readTranslation(page.title, { title: fixedEnglish(page.title) }, {
      config: localRules, now, started: now, estimatedCost: 0, signal: req.signal,
    })
    if (!candidate.ok) fail('SCOPE_VIOLATION', '/title', '仅支持离线词表中的通用标题，请保留品牌、数值、单位和链接，改用人工翻译。')
    const path = '/title'
    const after = candidate.result.title
    const diff = [{ path, before: en.title ?? null, after }]
    const digest = signature('translate-title', { source: page.title, diff })
    return { intent, digest, path, site, doc: en, changes: { title: after } as Obj, locale: 'en' as const,
      proposal: { diff, issues: [], unverified: [path] }, action: 'assist-translate' }
  }

  if (page.slug !== 'home' || page.pageRole !== 'home' || page.isHome !== true || !Array.isArray(page.layout)) reject()
  const layout = page.layout.map(record)
  const index = layout.findIndex(b => b.blockKey === 'projects')
  const block = layout[index]
  if (!block || block.blockType !== 'contentList' || block.version !== 1 ||
      layout.filter(b => b.blockKey === 'projects').length !== 1 ||
      typeof block.id !== 'string' || !block.id) reject()
  const path = '/layout/' + index + '/variant'
  const before = undoRequestId ? 'gallery' : 'rows'
  const after = undoRequestId ? 'rows' : 'gallery'
  if (block.variant !== before) reject()
  const diff = [{ path, before, after }]

  if (undoRequestId) {
    // Undo only the immediately preceding revision applied by this actor to this same page.
    if (!await previousChange(req, intent, base)) reject()
  } else {
    const result = previewProjectGallery({
      actorId: String(req.user!.id), siteId, pageId, revision: base, canEdit: true, now: Date.now(),
      allowPaths: [path], layout: layout.map(b => ({
        key: String(b.blockKey), type: String(b.blockType), variant: String(b.variant),
      })),
    }, 'local-validation', diff)
    if (result.state !== 'review') reject()
  }
  const digest = signature('project-index', { id: block.id, key: block.blockKey, type: block.blockType, diff })
  const changes = { layout: layout.map((b, i) => i === index ? { ...b, variant: after } : b) }
  return { intent, digest, path, site, doc: page, changes: changes as Obj, locale: 'zh' as const,
    proposal: { diff, issues: [], unverified: [] as string[] }, action: undoRequestId ? 'assist-undo' : 'assist-revise' }
}

export async function applyPage(
  req: PayloadRequest, requestId: string, option: Awaited<ReturnType<typeof pageOption>>, base: number,
) {
  const { siteId, pageId } = option.intent
  const { changes, issues } = await pageDraft(req, option.site, option.doc, option.changes, option.locale)
  const revision = await save(req, 'page', pageId, base, changes, option.locale)
  if (revision !== base + 1) fail('RETRY_LATER')
  await appendEvent(req, { actorId: req.user!.id, requestId, siteId, objectId: pageId, objectKind: 'page',
    action: option.action, fromRev: base, toRev: revision, outcome: 'success' })
  return { siteId, result: { revision, issues } }
}
