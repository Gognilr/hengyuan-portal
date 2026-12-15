import { isDeepStrictEqual } from 'node:util'

/** API-11/12 离线推演。上下文和时钟均由本地夹具提供，不是服务端凭据。 */
export type ReviewContext = {
  actorId: string
  siteId: string
  pageId: string
  revision: number
  canEdit: boolean
  now: number
  allowPaths: readonly string[]
  layout: readonly { key: string; type: string; variant: string }[]
}

type Selection = {
  candidateId: string
  baseRevision: number
  selectedPaths: readonly string[]
}

function reject(code: 'SCOPE_VIOLATION' | 'CANDIDATE_EXPIRED' | 'STALE') {
  return { state: 'rejected' as const, code, status: code === 'SCOPE_VIOLATION' ? 422 : 409 }
}

function only(paths: readonly string[], path: string) {
  return Array.isArray(paths) && paths.length === 1 && paths[0] === path
}

/**
 * 只支持把 projects 列表从 rows 改为 gallery。固定响应只允许提交 diff 数组，
 * 不接收完整站点或任意补丁路径。当前操作不会执行通用 JSON Pointer 写入。
 */
export function previewProjectGallery(context: ReviewContext, candidateId: string, proposedDiff: unknown) {
  const index = context.layout.findIndex(block => block.key === 'projects')
  const current = context.layout[index]
  const path = '/layout/' + index + '/variant'
  const expected = [{ path, before: 'rows', after: 'gallery' }]
  if (!context.actorId.trim() || !context.siteId.trim() || !context.pageId.trim() || !candidateId.trim() ||
      !Number.isSafeInteger(context.revision) || context.revision < 1 ||
      !Number.isSafeInteger(context.now) || context.now < 0 ||
      context.canEdit !== true || !only(context.allowPaths, path) ||
      current?.type !== 'contentList' || current.variant !== 'rows' ||
      context.layout.filter(block => block.key === 'projects').length !== 1 ||
      !isDeepStrictEqual(expected, proposedDiff)) {
    return reject('SCOPE_VIOLATION')
  }

  const original = structuredClone(context)
  const result = {
    candidateId, baseRevision: original.revision, diff: expected, issues: [], unverified: [], estimatedCost: 0,
  }

  // 闭包锁住原稿；交给审阅者的差异对象即使被修改也不作为输入写回。
  function previewSelection(live: ReviewContext, selection: Selection) {
    if (live.canEdit !== true || live.actorId !== original.actorId || live.siteId !== original.siteId ||
        live.pageId !== original.pageId || selection.candidateId !== candidateId ||
        !only(live.allowPaths, path) || !only(selection.selectedPaths, path)) {
      return reject('SCOPE_VIOLATION')
    }
    if (!Number.isSafeInteger(live.now) || live.now < original.now || live.now - original.now >= 15 * 60_000) {
      return reject('CANDIDATE_EXPIRED')
    }
    if (live.revision !== original.revision || selection.baseRevision !== original.revision ||
        !isDeepStrictEqual(live.layout, original.layout)) {
      return reject('STALE')
    }
    // 预览用副本。关闭即可放弃；不生成新持久版本，不表示采用或发布成功。
    const layout = structuredClone(original.layout)
    layout[index].variant = 'gallery'
    return { state: 'review' as const, layout, baseRevision: original.revision }
  }

  return { state: 'review' as const, result, previewSelection }
}
