import type { BuilderReply, BuilderTransport, CreationReceipt, Issue, PageTarget, PublicationReceipt } from './contracts'
import { decodeRoutePath, encodeRouteSlug, readablePageSlug, readableSegment, validSlug as validSegment } from '../../../lib/site/routes'

export const api = '/api/builder/v1'
export { validSegment }
export const validSlug = (slug: string) => slug.split('/').length <= 4 && slug.split('/').every(validSegment)
export const numericId = (id: unknown): id is string =>
  typeof id === 'string' && /^[1-9][0-9]*$/.test(id) && Number.isSafeInteger(Number(id))
export const isRevision = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
export const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
export const requestKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b =>
  b.toString(16).padStart(2, '0')).join('')

/** Optional browser adapter. The host explicitly opts in; no request on import. */
export function makeTransport(binding?: { sessionScope: string; actorId: string; role: string }): BuilderTransport {
  return async ({ method, path, body }, signal) => {
  if (!binding && (method !== 'GET' || ![api + '/sites', api + '/workbench'].includes(path))) throw new Error('Session required')
  const ingress = path === '/api/ingress' || method === 'GET' && /^\/api\/ingress\?siteId=[1-9][0-9]*$/.test(path)
  if (!ingress && (!path.startsWith(api + '/') || !/^[/a-zA-Z0-9_-]+$/.test(path))) throw new Error('Unsupported builder path')
  const multipart = typeof FormData !== 'undefined' && body instanceof FormData
  const response = await fetch(path, {
    method, signal, redirect: 'error', credentials: 'same-origin', mode: 'same-origin',
    cache: 'no-store', referrerPolicy: 'no-referrer',
    headers: {
      ...(binding ? { 'X-Builder-Session': binding.sessionScope } : {}),
      ...(method !== 'GET' ? { ...(!multipart && { 'Content-Type': 'application/json' }), 'X-Portal-Action': 'builder' } : {}),
    },
    ...(method === 'GET' ? {} : { body: multipart ? body : JSON.stringify(body) }),
  })
  const decoded: unknown = await response.json().catch(() => null)
  if (response.ok && binding && (!isObject(decoded) || decoded.actorId !== binding.actorId ||
      decoded.role !== binding.role || decoded.sessionScope !== binding.sessionScope)) {
    return { status: 403, body: null }
  }
  if (binding && response.ok && isObject(decoded)) {
    const { actorId: _actor, role: _role, sessionScope: _stamp, ...result } = decoded
    return { status: response.status, body: result }
  }
  return { status: response.status, body: decoded }
  }
}

export function issuesOf(input: unknown): Issue[] | null {
  if (!isObject(input) || !Array.isArray(input.issues)) return null
  const entries: Issue[] = []
  for (const x of input.issues) {
    if (!isObject(x) || typeof x.message !== 'string' || typeof x.path !== 'string' ||
      typeof x.code !== 'string' || (x.severity !== 'error' && x.severity !== 'warning')) return null
    entries.push({ code: x.code, message: x.message, path: x.path, severity: x.severity })
  }
  return entries
}
export const accessLost = (status: number) => status === 401 || status === 403 || status === 404
export function failure(reply?: BuilderReply) {
  if (!reply) return '尚未确认请求结果。请检查连接，使用原请求重试。'
  if (accessLost(reply.status)) return '登录或权限已改变，当前资源无法访问。'
  const code = isObject(reply.body) && reply.body.code
  if (code === 'PATH_TAKEN') return '路径已占用。请更换路径，其他输入已保留。'
  if (code === 'KEY_REUSED') return '请求与原记录不一致。请先核对原任务，不要重复提交。'
  if (code === 'STALE') return '版本已更新。已保留你的输入，请重新核对差异。'
  if (reply.status === 202) return '正在处理，请查询原请求的进度。'
  if (reply.status >= 500) return '暂时无法确认处理结果。请使用原请求重试。'
  return '未能确认操作结果，请核对输入和当前版本。'
}
export function savedRevision(reply: BuilderReply, base: number) {
  const issues = issuesOf(reply.body)
  const revision = isObject(reply.body) && reply.body.revision
  return reply.status === 200 && isRevision(revision) && revision > base && issues ? revision : undefined
}

export function creationReceipt(reply: BuilderReply, keys?: string[]): CreationReceipt | undefined {
  const { status, body } = reply
  if ((status !== 200 && status !== 201) || !isObject(body) || body.state !== 'ready' ||
    !numericId(body.siteId) || !isRevision(body.revision) || !isObject(body.pageIds) ||
    (body.enterpriseId !== undefined && !numericId(body.enterpriseId))) return
  const ids = body.pageIds
  const entries = Object.entries(ids)
  if (!entries.length || entries.some(([key, id]) => !validSegment(key) || !numericId(id)) ||
    new Set(Object.values(ids)).size !== entries.length ||
    (keys && (keys.length !== entries.length || !keys.every(key => Object.hasOwn(ids, key))))) return
  return { siteId: body.siteId, revision: body.revision, pageIds: ids as Record<string, string>,
    ...(numericId(body.eventId) ? { eventId: body.eventId } : {}),
    ...(body.enterpriseId === undefined ? {} : { enterpriseId: body.enterpriseId }) }
}
export const targetKey = (target: PageTarget) => target.kind + '/' + target.id
export function publicationReceipt(
  reply: BuilderReply, slug: string, expected: PageTarget[], checked: Record<string, number>, pageSlug?: string, changeId?:string,
): PublicationReceipt | undefined {
  const { body } = reply
  if (reply.status !== 200 || !isObject(body) || typeof body.eventId !== 'string' ||
    (body.changeId !== undefined && !numericId(body.changeId)) || (changeId !== undefined && body.changeId !== changeId) ||
    (Object.keys(checked).some(key => key.startsWith('confirmation/')) && !numericId(body.changeId)) ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(body.eventId) || typeof body.visitorPath !== 'string' ||
    !readableSegment(slug) || !Array.isArray(body.objects)) return
  const root = '/sites/' + encodeURIComponent(slug)
  if (body.visitorPath !== root) {
    if (expected.length !== 1 || expected[0].kind !== 'page' || !body.visitorPath.startsWith(root + '/')) return
    const path = decodeRoutePath(body.visitorPath.slice(root.length))?.slice(1)
    if (!readablePageSlug(path, false) || body.visitorPath !== root + '/' + encodeRouteSlug(path) ||
      pageSlug !== undefined && path !== pageSlug) return
  } else if (pageSlug !== undefined && pageSlug !== 'home') return
  const wanted = new Set(expected.map(targetKey))
  const objects: PublicationReceipt['objects'] = []
  for (const row of body.objects) {
    if (!isObject(row) || (row.kind !== 'site' && row.kind !== 'page') || !numericId(row.id) ||
      row.state !== 'published' || !isRevision(row.revision)) return
    const key = row.kind + '/' + row.id
    if (!wanted.delete(key) || !isRevision(checked[key]) || row.revision !== checked[key] + 1) return
    objects.push({ kind: row.kind, id: row.id, state: row.state, revision: row.revision })
  }
  if (wanted.size || !objects.length) return
  return { visitorPath: body.visitorPath, eventId: body.eventId, objects, ...(numericId(body.changeId) && {changeId:body.changeId}) }
}
