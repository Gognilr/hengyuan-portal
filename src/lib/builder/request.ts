import type { PayloadRequest } from 'payload'
import { hasPlatform } from '../../access/policy'
import { releasePermissions, requireRelease } from './publication-access'
import type { ReleaseScope } from './publication-contract'
import { beginRequest, completeRequest } from './store'
import { canArrange } from './editable-layout'
import { replayAssistConfig } from './offline/config'
import { replayImage } from './image-command'
import { replayFootage } from './footage-command'
import { replayEnterprise } from './enterprise-command'
import { replayDelivery } from './delivery-command'
import { replayTechnical } from './technical-command'
import { replayMarket } from './market-command'
import { replaySupply } from './supply-command'
import { replayNews } from './news-command'
import { replaySchedule } from './schedule-records'
import { canCopyStructure } from './site-structure'
import { replaySharing } from './sharing-command'
import { replayDocument } from './document-command'
import { replayDocumentUpload } from './document-upload'
import { replayCertificate } from './certificate-command'
import { requireDirectoryOperator } from './directory-command'
import { requireChannel, type ChannelAction } from './channel-access'
import type { ChannelKind } from './channels-contract'
import { fail, id, key, record, requireGrant, signature, type Kind, type Language, type Obj, type Reply, type StudioAction } from './command-utils'

export type LockScope = {
  assist?: 'revise' | 'translate'
  submitRelease?: ReleaseScope; releaseRule?:true
  channel?: { kind: ChannelKind; action: ChannelAction }
  siteId: string; kind: Kind; directory?: true; lifecycle?: true; settings?: true; action?: StudioAction
  objectId?: string; locale?: Language; first?: boolean
}
export type Mutation = { siteId: string; result: Obj }
export function permission(req: PayloadRequest, scope: LockScope | null) {
  if (scope?.assist !== undefined) {
    if (scope.kind !== 'page' || !scope.objectId ||
        (scope.assist !== 'revise' && scope.assist !== 'translate')) fail('DENIED')
    const locale = scope.assist === 'translate' ? 'en' : 'zh'
    if (scope.locale !== locale) fail('DENIED')
    requireGrant(req, scope.siteId, 'page', 'edit', scope.objectId, locale)
    if (scope.assist === 'revise' && !canArrange(req.user, scope.siteId, scope.objectId)) fail('DENIED')
    return
  }
  if (scope?.submitRelease) {
    requireRelease(req.user,scope.siteId,scope.submitRelease,scope.objectId)
    return
  }
  if (scope?.releaseRule && !releasePermissions(req.user,scope.siteId).releaseRules) fail('DENIED')
  if (scope?.channel) {
    if (scope.kind !== 'site' || (scope.channel.kind !== 'links' && scope.channel.kind !== 'accounts') ||
        !['edit','configure','publish','restore'].includes(scope.channel.action)) fail('DENIED')
    requireChannel(req,scope.siteId,scope.channel.kind,scope.channel.action)
    return
  }
  if (scope?.lifecycle) {
    if (!hasPlatform(req.user, 'site.lifecycle')) fail('DENIED')
    return
  }
  if (scope?.directory) return requireDirectoryOperator(req, scope.siteId)
  if (!scope) {
    if (!hasPlatform(req.user, 'site.create')) fail('DENIED')
    return
  }
  requireGrant(req, scope.siteId, scope.kind, scope.action, scope.objectId, scope.locale)
  if (scope.kind === 'page' && scope.action === 'restore') requireGrant(req,scope.siteId,'page','restore')
  if (scope.settings) requireGrant(req, scope.siteId, 'site', 'configure')
  if (scope.first) requireGrant(req, scope.siteId, 'page', 'publish')
}

function safeReceipt(scope: LockScope | null, result: Obj, body: Obj) {
  // No draft content, translated strings, tokens, client input or historical values in BuilderRequests.
  const { diff, issues } = result
  const base = Object.fromEntries(Object.entries(result).filter(([k]) =>
    ['siteId','enterpriseId','state','revision','pageIds','editPath','eventId','visitorPath','objects','imageBasis',
      'version','changeId'].includes(k)))
  const rows = scope?.kind === 'page' && Array.isArray(result.layoutRows) && Array.isArray(result.removedRows)
    ? { layoutRows: result.layoutRows.map(({blockKey,id,items}) => ({blockKey,id,items})),
        removedRows: result.removedRows.map(({id,ref}) => ({id,ref})) } : {}
  const safe = { ...base, ...rows, ...(Array.isArray(issues) ? { issues: issues.map(({ path, code, severity, message }) => ({ path, code, severity, message })) } : {}),
    ...(Array.isArray(diff) ? { diff: diff.map(d => ({ path: d.path })), reloadDiff: true } : {}) }
  const assigned = !scope && ('enterpriseId' in body || 'enterpriseName' in body)
  return { kind: scope?.lifecycle ? 'lifecycle' : scope?.directory ? 'directory' : scope?.kind ?? 'create',
    scope, receipt: safe, ...(assigned ? { requiresLifecycle: true } : {}),
    ...(!scope && 'candidateId' in body ? { requiresSuperAdmin: true } : {}),
    ...(!scope && body.copyFrom !== undefined ? {copySourceId:id(record(body.copyFrom).siteId)} : {}) }
}
export function replay(req: PayloadRequest, siteId: unknown, input: unknown) {
  const stored = record(input)
  if (stored.kind === 'assist-config') return replayAssistConfig(req, siteId, stored)
  if (stored.kind === 'schedule') return replaySchedule(req,siteId,stored)
  if (stored.kind === 'news') return replayNews(req,siteId,stored)
  if (stored.kind === 'image') return replayImage(req, siteId, stored)
  if (stored.kind === 'footage') return replayFootage(req, siteId, stored)
  if (stored.kind === 'profiles' || stored.kind === 'units') return replayEnterprise(req, siteId, stored)
  if (stored.kind === 'sharing') return replaySharing(req, siteId, stored)
  if (stored.kind === 'delivery') return replayDelivery(req, siteId, stored)
  if (stored.kind === 'technical') return replayTechnical(req,siteId,stored)
  if (stored.kind === 'market') return replayMarket(req,siteId,stored)
  if (stored.kind === 'supply') return replaySupply(req, siteId, stored)
  if (stored.kind === 'document') return replayDocument(req, siteId, stored)
  if (stored.kind === 'document-upload') return replayDocumentUpload(req, siteId, stored)
  if (stored.kind === 'certificate') return replayCertificate(req, siteId, stored)
  if (stored.kind === 'lifecycle') {
    const scope = record(stored.scope)
    if (scope.siteId !== siteId || !scope.lifecycle) fail('NOT_FOUND')
    permission(req, { kind: 'site', siteId: String(siteId), lifecycle: true })
    return record(stored.receipt)
  }
  if (stored.kind === 'directory') {
    const target = id(String(siteId))
    permission(req, { kind: 'site', siteId: target, directory: true })
    const scope = record(stored.scope)
    if (scope.kind !== 'site' || scope.siteId !== target || scope.directory !== true || scope.lifecycle) fail('NOT_FOUND')
    return record(stored.receipt)
  }
  const receipt = record(stored.receipt)
  if (stored.kind === 'create') {
    permission(req, null)
    if (stored.requiresSuperAdmin && req.user?.role !== 'super_admin') fail('DENIED')
    if (stored.copySourceId !== undefined && !canCopyStructure(req.user,id(stored.copySourceId))) fail('DENIED')
    if (stored.requiresLifecycle && !hasPlatform(req.user, 'site.lifecycle')) fail('DENIED')
    const created = id(receipt.siteId)
    if (siteId != null && created !== String(siteId)) fail('NOT_FOUND')
    requireGrant(req, created, 'site')
    requireGrant(req, created, 'page')
    return receipt
  }
  // Older receipts did not distinguish publishing and restoring from editing.
  // A generic role or site match cannot authorize those results.
  if ((stored.kind !== 'site' && stored.kind !== 'page') || !stored.scope) fail('NOT_FOUND')
  const scope = record(stored.scope)
  if (scope.kind !== stored.kind || scope.siteId !== id(String(siteId)) || scope.directory || scope.lifecycle) fail('NOT_FOUND')
  permission(req, scope as LockScope)
  return receipt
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
  permission(req, scope)
  await completeRequest(req, { actorId, requestId, siteId, result: safeReceipt(scope, result, body) })
  return { status: scope ? 200 : 201, body: result }
}
