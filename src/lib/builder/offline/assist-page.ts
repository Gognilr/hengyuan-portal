import type { PayloadRequest } from 'payload'
import { documentById, fail, record, requireGrant, save, signature, type Obj } from '../command-utils'
import { pageDraft } from '../draft'
import { confirmPageWrite, planPageWrite } from '../page-draft-effect'
import { appendEvent, getRevision } from '../store'
import type { Ticket } from './candidate'
import { fixedEnglish, localRules, readTranslation } from './policy'
import { previewProjectGallery } from './revision'
import { previousAdoption, titleStamp } from './assist-history'

export { needsTranslationReview } from './assist-history'

type PageIntent = Extract<Ticket['intent'], { mode: 'translate' | 'revise' }>
export type PageTarget = Omit<PageIntent, 'siteRevision'>

function reject(): never {
  fail('SCOPE_VIOLATION', '/allowPaths', '只可调整首页指定项目列表，或为未填写的英文标题提供离线建议。')
}

/** Called on preview and again in the same transaction as the eventual draft save.
 * The request never supplies replacement content or a generic patch object. */
export async function pageOption(req: PayloadRequest, target: PageTarget, base: number, config = localRules) {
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
    if (String(en.site) !== siteId || (!undoRequestId && en.title != null && en.title !== '')) reject()
    const now = Date.now()
    const candidate = readTranslation(page.title, { title: fixedEnglish(page.title) }, {
      config, now, started: now, estimatedCost: 0, signal: req.signal,
    })
    if (!candidate.ok) fail('SCOPE_VIOLATION', '/title', '仅支持离线词表中的通用标题，请保留品牌、数值、单位和链接，改用人工翻译。')
    const path = '/title'
    const stamp = titleStamp(page.title, candidate.result.title)
    const previous = undoRequestId ? await previousAdoption(req, intent, base) : undefined
    if (undoRequestId && (en.title !== candidate.result.title || !previous || previous.titleStamp !== stamp ||
        typeof previous.wasNull !== 'boolean')) reject()
    const after = undoRequestId ? '' : candidate.result.title
    const diff = [{ path, before: en.title ?? null, after }]
    const digest = signature('translate-title', { source: page.title, diff, undoRequestId })
    return { intent, digest, path, site, doc: en, locale: 'en' as const,
      changes: { title: previous?.wasNull ? null : after } as Obj,
      audit: { titleStamp: stamp, wasNull: en.title == null },
      proposal: { diff, issues: [], unverified: undoRequestId ? [] : [path] },
      action: undoRequestId ? 'assist-undo-title' : 'assist-translate' }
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
  const blockStamp = signature('project-index-row', {
    id: block.id, key: block.blockKey, type: block.blockType, version: block.version, path,
  })

  if (undoRequestId) {
    const previous = await previousAdoption(req, intent, base)
    if (!previous || (previous.blockStamp !== undefined && previous.blockStamp !== blockStamp)) reject()
  } else {
    const result = previewProjectGallery({
      actorId: String(req.user!.id), siteId, pageId, revision: base, canEdit: true, now: Date.now(),
      allowPaths: [path], layout: layout.map(b => ({
        key: String(b.blockKey), type: String(b.blockType), variant: String(b.variant),
      })),
    }, 'local-validation', diff)
    if (result.state !== 'review') reject()
  }
  const digest = signature('project-index', { blockStamp, diff, undoRequestId })
  const changes = { layout: layout.map((b, i) => i === index ? { ...b, variant: after } : b) }
  return { intent, digest, path, site, doc: page, changes: changes as Obj, locale: 'zh' as const, audit: { blockStamp },
    proposal: { diff, issues: [], unverified: [] as string[] }, action: undoRequestId ? 'assist-undo' : 'assist-revise' }
}

export async function applyPage(
  req: PayloadRequest, requestId: string, option: Awaited<ReturnType<typeof pageOption>>, base: number, activeRevision: number,
) {
  const { siteId, pageId } = option.intent
  // Only a server-reconstructed inverse may restore the previously empty title.
  const { changes, issues, recovered, imageChanges } = await pageDraft(req, option.site, option.doc, option.changes,
    option.locale, option.action === 'assist-undo-title')
  if (imageChanges.length || recovered.size) reject()
  // Assert the original one-field change, not a broader normalized proposal.
  const plan = await planPageWrite(req, pageId, option.locale, option.changes, recovered)
  const revision = await save(req, 'page', pageId, base, changes, option.locale)
  if (revision !== base + 1) fail('RETRY_LATER')
  await confirmPageWrite(req, pageId, plan, option.intent.mode === 'revise')
  await appendEvent(req, { actorId: req.user!.id, requestId, siteId, objectId: pageId, objectKind: 'page',
    details: JSON.stringify({ activeRevision, paths: [option.path], ...option.audit, undoRequestId: option.intent.undoRequestId }),
    action: option.action, fromRev: base, toRev: revision, outcome: 'success' })
  return { siteId, result: { revision, issues } }
}
