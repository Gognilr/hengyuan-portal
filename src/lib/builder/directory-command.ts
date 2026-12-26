import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { hasPlatform } from '../../access/policy'
import { canWriteSite } from '../site/context'
import { validSlug } from '../site/routes'
import { documentById, fail, fields, key, positive, save, type Obj } from './command-utils'
import type { Mutation } from './request'
import { appendEvent, getRevision } from './store'

export function requireDirectoryOperator(req: Pick<PayloadRequest, 'user'>, siteId?: string) {
  if (!req.user) fail('LOGIN')
  if (!siteId || req.user.collection !== 'users' || !hasPlatform(req.user, 'directory') ||
      !canWriteSite(req.user, siteId, 'site')) fail('DENIED')
}

export function assertDirectoryVersions(live: Obj, latest: Obj) {
  if (live.designVersion !== 'v1' || latest.designVersion !== 'v1' || live.id !== latest.id ||
      live.siteStatus !== 'active' || latest.siteStatus !== 'active' || live._status !== 'published' ||
      (latest._status !== 'draft' && latest._status !== 'published')) {
    fail('STALE', '/directory', '只能调整当前已启用、已发布的站点目录')
  }
}

export async function directorySnapshots(req: PayloadRequest, siteId: string) {
  requireDirectoryOperator(req, siteId)
  // A platform pause changes the live row without rewriting the latest draft.
  const live = await documentById(req, 'site', siteId, 'all', false)
  if (live._status !== 'published' || live.siteStatus !== 'active') fail('NOT_FOUND')
  const latest = await documentById(req, 'site', siteId, 'all', true)
  assertDirectoryVersions(live, latest)
  const revision = await getRevision(req, 'site', siteId)
  if (!Number.isSafeInteger(revision) || revision < 1) fail('RETRY_LATER')
  return { live, latest, revision }
}

export function directoryChanges(input: unknown) {
  const values = fields(input, ['listed', 'directoryGroup'])
  const { listed, directoryGroup } = values
  if (typeof listed !== 'boolean') fail('FORMAT', '/changes/listed', '请选择是否列入公开目录')
  if (directoryGroup !== null && !validSlug(directoryGroup)) {
    fail('FORMAT', '/changes/directoryGroup', '站群组键须为 1–48 位小写英数及单个连接短横线，或不设分组')
  }
  return { listed, directoryGroup }
}

function content({ updatedAt: _updatedAt, _version, directoryGroup, ...doc }: Obj) {
  return { ...doc, directoryGroup: directoryGroup ?? null }
}

/** P04: draft only, within the E4 idempotent transaction. No role/scope comes from JSON. */
export async function directoryDraft(
  req: PayloadRequest, siteId: string, input: Obj, requestId: string,
): Promise<Mutation> {
  requireDirectoryOperator(req, siteId)
  const { baseRevision, changes, requestId: bodyKey } = fields(input, ['requestId','baseRevision','changes'])
  if (key(bodyKey) !== requestId) fail('FORMAT')
  const revision = positive(baseRevision)
  const next = directoryChanges(changes)
  const { live, latest: before, revision: currentRevision } = await directorySnapshots(req, siteId)
  if (currentRevision !== revision) fail('STALE', '/directory', '站点已更新，请重新载入目录设置')
  const updated = await save(req, 'site', siteId, revision, next)
  if (updated !== revision + 1) fail('RETRY_LATER')
  const after = await directorySnapshots(req, siteId)
  if (after.revision !== updated ||
      !isDeepStrictEqual(content(after.latest), content({ ...before, ...next, _status: 'draft' })) ||
      !isDeepStrictEqual(live, after.live)) {
    fail('STALE', '/directory', '原有站点字段发生变化，已撤销本次保存')
  }
  const eventId = await appendEvent(req, { actorId: req.user!.id, siteId, objectKind: 'site', objectId: siteId,
    action: 'directory-draft', fromRev: revision, toRev: updated, outcome: 'success', requestId })
  return { siteId, result: { revision: updated, issues: [], eventId } }
}
