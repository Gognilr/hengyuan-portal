import { readableSegment } from '../../../lib/site/routes'
import type { WorkbenchPage, WorkbenchQuery, WorkbenchSite, WorkPosition, WorkRecord } from '../../../lib/builder/workbench-contract'
import type { BuilderTransport } from './contracts'
import { AccessChanged } from './reader'
import { accessLost, api, isObject, isRevision, numericId, validSegment } from './transport'

function count(n: unknown): n is number { return n === 0 || isRevision(n) }
function totals(row: Record<string, unknown>) {
  return [row.pageCount, row.productCount].every(n => n === undefined || count(n))
}
function position(item: unknown): item is WorkPosition {
  return isObject(item) && numericId(item.pageId) && isRevision(item.revision) && typeof item.draft === 'boolean' &&
    typeof item.title === 'string' && (item.locale === 'zh' || item.locale === 'en') &&
    (item.blockKey === undefined || validSegment(item.blockKey)) &&
    typeof item.time === 'string' && Number.isFinite(Date.parse(item.time))
}
function site(item: unknown): item is WorkbenchSite {
  if (!isObject(item) || !numericId(item.id) || typeof item.name !== 'string' ||
      typeof item.slug !== 'string' || typeof item.updatedAt !== 'string' ||
      !isObject(item.permissions) || !isObject(item.native) || !totals(item) ||
      !Object.values(item.native).every(v => typeof v === 'boolean') ||
      !['active', 'staging', 'paused'].includes(String(item.state)) ||
      !count(item.favoriteVersion) || typeof item.permissionLabel !== 'string' || typeof item.themeLabel !== 'string' ||
      ![item.studio, item.published, item.listed, item.hasDrafts, item.favorite].every(v => typeof v === 'boolean') ||
      !Array.isArray(item.locales) || item.locales[0] !== 'zh' ||
      !(item.locales.length === 1 || item.locales.length === 2 && item.locales[1] === 'en')) return false
  if (item.cover !== undefined && !(typeof item.cover === 'string' && item.published &&
      (/^\/images\/[a-zA-Z0-9_-]+\.(?:jpe?g|webp|png)$/i.test(item.cover) ||
       /^\/api\/media\/file\/[^/\\?#]+$/.test(item.cover)))) return false
  if (item.position !== undefined && (!item.studio || !position(item.position) || !item.locales.includes(item.position.locale))) return false
  if (item.studio && (!isRevision(item.revision) || !readableSegment(item.slug))) return false
  const p = item.permissions
  return ['edit', 'preview', 'configure', 'singlePage', 'publish', 'history', 'upload', 'copy']
    .every(key => typeof p[key] === 'boolean') &&
    [p.links,p.accounts].every(v => v === undefined || typeof v === 'boolean') &&
    (p.publishIds === undefined || Array.isArray(p.publishIds) && p.publishIds.every(numericId)) &&
    (item.readLocale === undefined || item.locales.includes(item.readLocale)) &&
    (item.previewLocale === undefined || item.locales.includes(item.previewLocale))
}

export async function workbenchRequest(request: BuilderTransport, action: string, body: unknown, signal: AbortSignal,
  method: 'POST' | 'PATCH' = 'POST') {
  const result = await request({ path: api + '/workbench/' + action, method, body }, signal)
  if (accessLost(result.status)) throw new AccessChanged()
  if (result.status !== 200 || !isObject(result.body)) throw new Error('Workbench request failed')
  return result.body
}

export async function searchSites(request: BuilderTransport, query: WorkbenchQuery, signal: AbortSignal): Promise<WorkbenchPage> {
  const row = await workbenchRequest(request, 'search', query, signal)
  const { sites, enterprises, matched, total, page } = row
  if (!count(total) || !count(matched) || matched > total || !totals(row) ||
      !isRevision(page) || page !== Math.min(query.page, Math.max(1, Math.ceil(matched / query.size))) ||
      !Array.isArray(sites) || !sites.every(site) || sites.length !== Math.min(query.size, matched - (page - 1) * query.size) ||
      new Set(sites.map(s => s.id)).size !== sites.length ||
      !Array.isArray(enterprises) || !enterprises.every((x): x is { id: string; name: string } =>
        isObject(x) && numericId(x.id) && typeof x.name === 'string')) throw new Error('Invalid workbench')
  return { sites, enterprises, matched, total, page, pageCount: row.pageCount as number | undefined,
    productCount: row.productCount as number | undefined }
}

export async function readRecords(request: BuilderTransport, page: number, draft: boolean, signal: AbortSignal) {
  const data = await workbenchRequest(request, 'records', { page, draft }, signal)
  if (!isRevision(data.page) || !count(data.total) || !Array.isArray(data.records) ||
      data.records.length > 10 || !data.records.every((x): x is WorkRecord => isObject(x) &&
        numericId(x.siteId) && typeof x.siteName === 'string' && position(x))) throw new Error('Invalid work records')
  return { page: data.page, total: data.total, records: data.records }
}
