import type { PayloadRequest } from 'payload'
import { CommandError, fail, fields, id, key, positive, record, type Obj, type Reply } from '../command-utils'
import { permission, write } from '../request'
import { provision } from '../provision'
import { creationOwner } from '../site-lifecycle'
import { checkSitePath } from '../site-identity'
import { appendEvent, isBuilderTransaction } from '../store'
import { candidateTTL, issueTicket, openTicket, type Ticket } from './candidate'
import { offlineLimit } from './policy'
import { readActiveAssist } from './config'
import { createOptions, reproduce } from './assist-create'
import { applyPage, pageOption } from './assist-page'

export { needsTranslationReview } from './assist-page'

function scope(): never {
  fail('SCOPE_VIOLATION', '/selectedPaths', '候选已改变或超出授权范围，请重新生成。')
}
function only(input: unknown, path: string) {
  if (!Array.isArray(input) || input.length !== 1 || input[0] !== path) scope()
}
type Run = Awaited<ReturnType<typeof readActiveAssist>> & { started: number }

function alive(req: PayloadRequest, { started, active }: Run, issued?: number) {
  const now = Date.now()
  if (issued !== undefined && (now < issued || now - issued >= candidateTTL)) {
    fail('CANDIDATE_EXPIRED', '/candidateId', '候选已过期，请重新生成。')
  }
  const limit = offlineLimit({ config: active, started, now, signal: req.signal, estimatedCost: 0 })
  // A deterministic refusal rolls back the transaction. Reserve 503 for
  // interruptions where the caller must first resolve the original request.
  if (!limit.ok && (limit.code === 'TIMEOUT' || limit.code === 'LIMIT')) {
    throw new CommandError('INVALID_PLAN', [{ path: limit.code === 'TIMEOUT' ? '/timeoutMs' : '/budget',
      code: limit.code, message: limit.message, severity: 'error' }])
  }
  if (!limit.ok) fail('RETRY_LATER', '', limit.message)
  return limit
}

function requireCreator(req: PayloadRequest) {
  if (req.user?.role !== 'super_admin') fail('DENIED')
  permission(req, null)
}

async function preview(req: PayloadRequest, body: Obj, actor: string, run: Run): Promise<Reply> {
  const { started, activeRevision } = run
  fields(body, ['mode', 'target', 'brief', 'sourceKeys', 'allowPaths'])
  const { mode, brief, sourceKeys, allowPaths } = body
  const target = record(body.target)
  if (typeof brief !== 'string' || !brief.trim() || Array.from(brief).length > 2000 ||
      !Array.isArray(sourceKeys)) fail('FORMAT')

  function entry(intent: Ticket['intent'], base: number, path: string, digest: string, proposal: object) {
    only(allowPaths, path)
    const candidateId = issueTicket(req.payload.secret, { actor, issued: started, activeRevision, intent, base, path, digest })
    if (candidateId.length > 8192) fail('FORMAT')
    return { ...proposal, candidateId, baseRevision: base, estimatedCost: 0,
      expiresAt: new Date(started + candidateTTL).toISOString() }
  }
  let candidates: object[]
  if (mode === 'create' || mode === 'reference') {
    requireCreator(req)
    const plans = createOptions(mode, target, brief, sourceKeys, actor, started, process.env.PORTAL_LAYOUT_GRANTS)
    await creationOwner(req, target, plans[0].proposal.plan.site.name)
    candidates = plans.map(c => entry(c.intent, 0, '/plan', c.digest, c.proposal))
  } else if (mode === 'revise' || mode === 'translate') {
    if (sourceKeys.length) scope()
    fields(target, ['siteId', 'pageId','baseRevision','undoRequestId',mode === 'revise' ? 'blockKey' : 'locale'])
    if (mode === 'revise' ? target.blockKey !== 'projects' : target.locale !== 'en') scope()
    const siteId = id(target.siteId)
    const pageId = id(target.pageId)
    permission(req, { kind: 'page', siteId, objectId: pageId, assist: mode, locale: mode === 'translate' ? 'en' : 'zh' })
    const base = positive(target.baseRevision)
    const undoRequestId = target.undoRequestId === undefined ? null : key(target.undoRequestId)
    const c = await pageOption(req, { mode, siteId, pageId, undoRequestId }, base, run.active)
    candidates = [entry(c.intent, base, c.path, c.digest, c.proposal)]
  } else fail('FORMAT')
  const { requests, retries, estimatedCost } = alive(req, run)
  return { status: 200, body: { ...candidates[0], candidates, offline: true, requests, retries, estimatedCost } }
}

async function apply(req: PayloadRequest, body: Obj, actor: string, run: Run) {
  const { started, activeRevision } = run
  if (Object.keys(body).some(k => !['requestId','candidateId','baseRevision','selectedPaths'].includes(k))) scope()
  const ticket = openTicket(req.payload.secret, body.candidateId, actor, started)
  if (ticket === 'expired') fail('CANDIDATE_EXPIRED', '/candidateId', '候选已过期，请重新生成。')
  if (ticket === 'invalid') scope()
  if (ticket.activeRevision !== activeRevision) fail('STALE', '/candidateId', '助手配置已更新，请重新生成')
  const { intent, base, path, digest, issued } = ticket
  if (body.baseRevision !== base) fail('STALE')
  only(body.selectedPaths, path)
  const lock = 'siteId' in intent ? { kind: 'page' as const, siteId: intent.siteId, objectId: intent.pageId,
    assist: intent.mode, locale: intent.mode === 'translate' ? 'en' as const : 'zh' as const } : null
  if (lock) permission(req, lock)
  else requireCreator(req)
  // Even replay must not reveal the receipt of a withdrawn reference.
  const creation = 'choice' in intent
    ? reproduce(intent, actor, started, process.env.PORTAL_LAYOUT_GRANTS)
    : null
  if (creation && creation.digest !== digest) scope()

  const target = creation?.intent.target
  const owner = target && 'enterpriseId' in target ? { enterpriseId: target.enterpriseId } :
    target && 'enterpriseName' in target ? { enterpriseName: target.enterpriseName } : {}
  if (creation) await creationOwner(req, owner, creation.proposal.plan.site.name)
  const result = await write(req, 'assist/apply', { ...body, ...owner }, lock, async requestId => {
    if ('siteId' in intent) {
      const option = await pageOption(req, intent, base, run.active)
      if (option.intent.siteRevision !== intent.siteRevision || option.path !== path || option.digest !== digest) {
        fail('STALE', '', '原站点或页面已经变化，请重新生成。')
      }
      alive(req, run, issued)
      return applyPage(req, requestId, option, base, activeRevision)
    }
    if (!creation || base !== 0 || path !== '/plan') scope()
    await checkSitePath(req, creation.proposal.plan.site.slug)
    alive(req, run, issued)
    const draft = await provision(req, requestId, creation.proposal.plan, owner)
    const source = creation.proposal.source
    await appendEvent(req, {
      actorId: actor, siteId: draft.siteId, requestId, objectKind: 'site', objectId: draft.siteId,
      action: intent.mode === 'reference' ? 'assist-reference' : 'assist-create',
      details: JSON.stringify({ activeRevision, paths: [path], choice: intent.choice,
        ...(source && { sourceKey: source.key, grantVersion: source.grantVersion, purpose: source.purpose,
          device: source.device, expiresAt: source.expiresAt, scope: source.scope, grantAreas: source.areas,
          selectedAreas: intent.target.areas ?? source.areas,
          usedTone: source.usedTone && intent.choice === 0, usedIndex: source.usedIndex }),
      }),
      fromRev: null, toRev: positive(draft.result.revision), outcome: 'success',
    })
    return draft
  })
  // Any failure still throws inside the caller's single transaction.
  alive(req, run, issued)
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
  const started = Date.now()
  const state = process.env.PORTAL_OFFLINE_ASSIST === '1' ? await readActiveAssist(req) : undefined
  if (!state?.active.enabled) {
    const code = 'ASSIST_DISABLED'
    return { status: 422, body: { code, retryable: false, issues: [
      { code, path: '', message: '离线助手未启用，可继续手工编辑。', severity: 'error' },
    ] } }
  }
  const actor = id(String(req.user.id))
  const run = { ...state, started }
  alive(req, run)
  if (action === 'preview') return preview(req, body, actor, run)
  if (action === 'apply') return apply(req, body, actor, run)
  fail('NOT_FOUND')
}
