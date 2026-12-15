import type { PayloadRequest } from 'payload'
import { beginRequest, completeRequest } from './store'
import { requireDirectoryOperator } from './directory-command'
import { fail, id, key, record, requireGrant, signature, type Kind, type Obj, type Reply } from './command-utils'

export type LockScope = { siteId: string; kind: Kind; directory?: true }
export type Mutation = { siteId: string; result: Obj }
export function permission(req: PayloadRequest, scope: LockScope | null) {
  if (scope?.directory) requireDirectoryOperator(req)
  if (scope) requireGrant(req, scope.siteId, scope.kind)
  else if (req.user?.role !== 'super_admin') fail('DENIED')
}

function safeReceipt(scope: LockScope | null, result: Obj) {
  // No draft content, translated strings, tokens, client input or historical values in BuilderRequests.
  const { diff, issues } = result
  const base = Object.fromEntries(Object.entries(result).filter(([k]) =>
    ['siteId','state','revision','pageIds','editPath','eventId','visitorPath','objects'].includes(k)))
  const safe = { ...base, ...(Array.isArray(issues) ? { issues: issues.map(({ path, code, severity, message }) => ({ path, code, severity, message })) } : {}),
    ...(Array.isArray(diff) ? { diff: diff.map(d => ({ path: d.path })), reloadDiff: true } : {}) }
  return { kind: scope?.directory ? 'directory' : scope?.kind ?? 'create', receipt: safe }
}
export function replay(req: PayloadRequest, siteId: unknown, input: unknown) {
  const stored = record(input)
  if (stored.kind === 'directory') {
    permission(req, { kind: 'site', siteId: id(String(siteId)), directory: true })
    return record(stored.receipt)
  }
  if (stored.kind !== 'create' && stored.kind !== 'site' && stored.kind !== 'page') fail('RETRY_LATER')
  permission(req, stored.kind === 'create' ? null : { siteId: id(String(siteId)), kind: stored.kind })
  return record(stored.receipt)
}

export async function write(
  req: PayloadRequest, operation: string, body: Obj, scope: LockScope | null,
  run: (requestId: string) => Promise<Mutation>,
): Promise<Reply> {
  permission(req, scope)
  const requestId = key(body.requestId)
  const actorId = req.user!.id
  const claim = await beginRequest(req, { actorId, requestId, operation, inputHash: signature(operation, body) })
  if (claim.state === 'conflict') fail('KEY_REUSED', '/requestId', '请求键已用于其他操作，请重新分配')
  if (claim.state === 'pending') return { status: 202, body: { requestId, state: 'pending' } }
  if (claim.state === 'ready') return { status: 200, body: replay(req, scope?.siteId, claim.result) }
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  const { siteId, result } = await run(requestId)
  if (scope && siteId !== scope.siteId) fail('NOT_FOUND')
  await completeRequest(req, { actorId, requestId, siteId, result: safeReceipt(scope, result) })
  return { status: scope ? 200 : 201, body: result }
}
