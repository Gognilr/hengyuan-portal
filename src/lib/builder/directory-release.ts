import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { validSlug } from '../site/routes'
import { documentById, fail, fields, key, positive, save, type Obj } from './command-utils'
import { directoryChanges, requireDirectoryOperator } from './directory-command'
import { appearanceKeys } from './operation-scope'
import type { Mutation } from './request'
import { appendEvent, getRevision } from './store'

const excluded = new Set(['listed', 'directoryGroup', 'updatedAt', '_version', '_status'])
type Setting = ReturnType<typeof directoryChanges>

function setting(doc: Obj): Setting {
  const directoryGroup = doc.directoryGroup ?? null
  if (typeof doc.listed !== 'boolean' || (directoryGroup !== null && !validSlug(directoryGroup))) {
    fail('STALE', '/directory', '原目录设置不完整，请先核对站点记录')
  }
  return { listed: doc.listed, directoryGroup }
}

// Compare every other top-level field in full, including all localized values,
// array IDs/order, createdAt, and fields introduced after this command.
function differences(live: Obj, latest: Obj) {
  const labels = new Set<string>()
  for (const name of new Set([...Object.keys(live), ...Object.keys(latest)])) {
    if (excluded.has(name)) continue
    if (Object.hasOwn(live, name) === Object.hasOwn(latest, name) &&
        isDeepStrictEqual(live[name], latest[name])) continue
    labels.add(appearanceKeys.includes(name) ? '外观' : name === 'navigation' ? '导航' :
      ['name','shortName'].includes(name) ? '中英文名称' :
        ['enabledModules','catalogMode'].includes(name) ? '模块设置' : '其他站点字段')
  }
  return [...labels]
}

export function compareDirectory(live: Obj, latest: Obj) {
  if (live.designVersion !== 'v1' || latest.designVersion !== 'v1' || live.id !== latest.id ||
      live.siteStatus !== 'active' || latest.siteStatus !== 'active' || live._status !== 'published' ||
      (latest._status !== 'draft' && latest._status !== 'published')) {
    fail('STALE', '/directory', '只能调整当前已启用、已发布的站点目录')
  }
  return { current: setting(live), draft: setting(latest), blockers: differences(live, latest) }
}

export function planDirectoryRelease(live: Obj, latest: Obj, revision: number, input: Obj) {
  const body = fields(input, ['requestId', 'baseRevision', 'current', 'draft'])
  const { current, draft, blockers } = compareDirectory(live, latest)
  if (positive(body.baseRevision) !== revision || latest._status !== 'draft' ||
      !isDeepStrictEqual(directoryChanges(body.current), current) ||
      !isDeepStrictEqual(directoryChanges(body.draft), draft) || isDeepStrictEqual(current, draft)) {
    fail('STALE', '/directory', '目录对比有变或没有待发布差异，请重新载入')
  }
  if (blockers.length) fail('STALE', '/directory', '请先处理站点草稿中的' + blockers.join('、') + '，本次未发布')
  // Never return the client comparison as the patch.
  return draft
}

export function assertDirectoryReadback(before: Obj, expected: Setting, live: Obj, latest: Obj) {
  for (const doc of [live, latest]) {
    if (doc._status !== 'published' || !isDeepStrictEqual(setting(doc), expected) ||
        differences(before, doc).length) {
      fail('STALE', '/directory', '公开版或草稿与核定范围不一致，已撤销本次发布')
    }
  }
}

async function snapshots(req: PayloadRequest, siteId: string) {
  requireDirectoryOperator(req)
  const live = await documentById(req, 'site', siteId, 'all', false)
  if (live._status !== 'published' || live.siteStatus !== 'active') fail('NOT_FOUND')
  const latest = await documentById(req, 'site', siteId, 'all', true)
  return { live, latest, revision: await getRevision(req, 'site', siteId) }
}

export async function readDirectory(req: PayloadRequest, siteId: string) {
  const { live, latest, revision } = await snapshots(req, siteId)
  return { siteId, revision, ...compareDirectory(live, latest) }
}

export async function publishDirectory(
  req: PayloadRequest, siteId: string, input: Obj, requestId: string,
): Promise<Mutation> {
  const { live, latest, revision } = await snapshots(req, siteId)
  if (key(input.requestId) !== requestId) fail('FORMAT')
  const patch = planDirectoryRelease(live, latest, revision, input)
  // Payload publishes the latest version, not just the provided patch. Reject a
  // mixed site before save; never recreate its other drafts or rewrite pages.
  const updated = await save(req, 'site', siteId, revision, patch, 'zh', true)
  if (updated !== revision + 1) fail('RETRY_LATER')
  const after = await snapshots(req, siteId)
  if (after.revision !== updated) fail('STALE')
  assertDirectoryReadback(live, patch, after.live, after.latest)
  const eventId = await appendEvent(req, { actorId: req.user!.id, siteId, objectKind: 'site', objectId: siteId,
    action: 'directory-publish', fromRev: revision, toRev: updated, outcome: 'success', requestId })
  return { siteId, result: { revision: updated, issues: [], eventId } }
}
