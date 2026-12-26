import type { PayloadRequest } from 'payload'
import { fail, fields, id, key, positive, record, type Obj, type Reply } from '../command-utils'
import { permission, write } from '../request'
import { provision } from '../provision'
import { appendEvent, isBuilderTransaction } from '../store'
import { candidateTTL, issueTicket, openTicket, type Ticket } from './candidate'
import { localRules, offlineLimit } from './policy'
import { createOptions, reproduce } from './assist-create'
import { applyPage, pageOption } from './assist-page'

export { needsTranslationReview } from './assist-page'

function scope(): never {
  fail('SCOPE_VIOLATION', '/selectedPaths', '候选已改变或超出授权范围，请重新生成。')
}
function only(input: unknown, path: string) {
  if (!Array.isArray(input) || input.length !== 1 || input[0] !== path) scope()
}
function alive(req: PayloadRequest, started: number, issued?: number) {
  const now = Date.now()
  if (issued !== undefined && (now < issued || now - issued >= candidateTTL)) fail('CANDIDATE_EXPIRED')
  const limit = offlineLimit({ config: localRules, started, now, signal: req.signal, estimatedCost: 0 })
  if (!limit.ok) fail('RETRY_LATER', '', limit.message)
}

async function preview(req: PayloadRequest, body: Obj, actor: string, started: number): Promise<Reply> {
  fields(body, ['mode', 'target', 'brief', 'sourceKeys', 'allowPaths'])
  const { mode, brief, sourceKeys, allowPaths } = body
  const target = record(body.target)
  if (typeof brief !== 'string' || !brief.trim() || Array.from(brief).length > 2000 ||
      !Array.isArray(sourceKeys)) fail('FORMAT')

  function entry(intent: Ticket['intent'], base: number, path: string, digest: string, proposal: object) {
    only(allowPaths, path)
    const candidateId = issueTicket(req.payload.secret, { actor, issued: started, intent, base, path, digest })
    if (candidateId.length > 8192) fail('FORMAT')
    return { ...proposal, candidateId, baseRevision: base, estimatedCost: 0,
      expiresAt: new Date(started + candidateTTL).toISOString() }
  }
  let candidates: object[]
  if (mode === 'create' || mode === 'reference') {
    permission(req, null)
    const plans = createOptions(mode, target, brief, sourceKeys, actor, started, process.env.PORTAL_LAYOUT_GRANTS)
    candidates = plans.map(c => entry(c.intent, 0, '/plan', c.digest, c.proposal))
  } else if (mode === 'revise' || mode === 'translate') {
    if (sourceKeys.length) scope()
    fields(target, ['siteId', 'pageId','baseRevision',
      ...(mode === 'revise' ? ['blockKey','undoRequestId'] : ['locale'])])
    if (mode === 'revise' ? target.blockKey !== 'projects' : target.locale !== 'en') scope()
    const siteId = id(target.siteId)
    const pageId = id(target.pageId)
    const base = positive(target.baseRevision)
    const undoRequestId = target.undoRequestId === undefined ? null : key(target.undoRequestId)
    const c = await pageOption(req, { mode, siteId, pageId, undoRequestId }, base)
    candidates = [entry(c.intent, base, c.path, c.digest, c.proposal)]
  } else fail('FORMAT')
  alive(req, started)
  return { status: 200, body: { ...candidates[0], candidates, offline: true } }
}

async function apply(req: PayloadRequest, body: Obj, actor: string, started: number) {
  if (Object.keys(body).some(k => !['requestId','candidateId','baseRevision','selectedPaths'].includes(k))) scope()
  const ticket = openTicket(req.payload.secret, body.candidateId, actor, started)
  if (ticket === 'expired') fail('CANDIDATE_EXPIRED', '/candidateId', '候选已过期，请重新生成。')
  if (ticket === 'invalid') scope()
  const { intent, base, path, digest, issued } = ticket
  if (body.baseRevision !== base) fail('STALE')
  only(body.selectedPaths, path)
  const lock = 'siteId' in intent ? { kind: 'page' as const, siteId: intent.siteId, objectId: intent.pageId,
    ...(intent.mode === 'translate' ? { locale: 'en' as const } : {}) } : null
  permission(req, lock)
  // Even replay must not reveal the receipt of a withdrawn reference.
  const creation = 'choice' in intent
    ? reproduce(intent, actor, started, process.env.PORTAL_LAYOUT_GRANTS)
    : null
  if (creation && creation.digest !== digest) scope()

  const result = await write(req, 'assist/apply', body, lock, async requestId => {
    if ('siteId' in intent) {
      const option = await pageOption(req, intent, base)
      if (option.intent.siteRevision !== intent.siteRevision || option.path !== path || option.digest !== digest) {
        fail('STALE', '', '原站点或页面已经变化，请重新生成。')
      }
      alive(req, started, issued)
      return applyPage(req, requestId, option, base)
    }
    if (!creation || base !== 0 || path !== '/plan') scope()
    alive(req, started, issued)
    const draft = await provision(req, requestId, creation.proposal.plan)
    await appendEvent(req, {
      actorId: actor, siteId: draft.siteId, requestId, objectKind: 'site', objectId: draft.siteId,
      action: intent.mode === 'reference' ? 'assist-reference' : 'assist-create',
      fromRev: null, toRev: positive(draft.result.revision), outcome: 'success',
    })
    return draft
  })
  // Any failure still throws inside the caller's single transaction.
  alive(req, started, issued)
  if (intent.mode === 'reference' &&
      reproduce(intent, actor, Date.now(), process.env.PORTAL_LAYOUT_GRANTS).digest !== digest) scope()
  return result
}

/** API-11/12, reached only via authenticated E4 dispatch. No nested transaction or publication. */
export async function runAssistCommand(
  req: PayloadRequest, action: 'preview' | 'apply', body: Obj,
): Promise<Reply> {
  if (!req.user || req.user.collection !== 'users') fail('LOGIN')
  if (!await isBuilderTransaction(req)) fail('RETRY_LATER')
  if (process.env.PORTAL_OFFLINE_ASSIST !== '1') {
    const code = 'ASSIST_DISABLED'
    return { status: 422, body: { code, retryable: false, issues: [
      { code, path: '', message: '离线助手未启用，可继续手工编辑。', severity: 'error' },
    ] } }
  }
  const actor = id(String(req.user.id))
  const started = Date.now()
  alive(req, started)
  if (action === 'preview') return preview(req, body, actor, started)
  if (action === 'apply') return apply(req, body, actor, started)
  fail('NOT_FOUND')
}
