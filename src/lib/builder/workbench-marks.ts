import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can, siteIds } from '../../access/policy'
import { validSlug } from '../site/routes'
import { database, firstRow, getRevision } from './store'
import { documentById, fail, fields, id, key, language, positive, record, scoped, type Obj } from './command-utils'
import { taskKeys, type TaskKey, type WorkPosition, type WorkRecord } from './workbench-contract'

type Mark = { mark_key: string; site_id: string; value: string; version: number; changed_at: string; request_id: string }
type SiteMark = { favorite: boolean; favoriteVersion: number; position?: WorkPosition }
type Cursor = Pick<WorkPosition, 'pageId' | 'locale' | 'blockKey' | 'revision'>
const target = (site: string, page: string, locale: string) => [site, 'page', page, locale].join('/')
const markKey = (req: PayloadRequest, suffix: string) => req.user!.id + '/' + suffix

async function mark(req: PayloadRequest, suffix: string) {
  return firstRow<Mark>(await database(req), sql`SELECT * FROM workbench_marks
    WHERE mark_key=${markKey(req, suffix)} AND actor_id=${String(req.user!.id)}`)
}

export async function positionVersion(req: PayloadRequest, site: string, page: string, locale: string) {
  return (await mark(req, target(site, page, locale)))?.version ?? 0
}

function taskList(value: unknown): TaskKey[] {
  if (!Array.isArray(value) || value.length > taskKeys.length || new Set(value).size !== value.length ||
      value.some(k => !taskKeys.includes(k))) fail('FORMAT')
  return value
}

export async function taskPreferences(req: PayloadRequest) {
  const row = await mark(req, 'tasks')
  return { hidden: row ? taskList(JSON.parse(row.value)) : [], version: row?.version ?? 0 }
}

async function put(req: PayloadRequest, suffix: string, site: string, body: Obj, value: string) {
  const requestId = key(body.requestId)
  const base = body.version === 0 ? 0 : positive(body.version)
  const previous = await mark(req, suffix)
  if (previous?.request_id === requestId) {
    if (previous.value !== value || previous.version !== base + 1) fail('KEY_REUSED')
    return { version: previous.version }
  }
  if ((previous?.version ?? 0) !== base) fail('STALE')
  const actor = String(req.user!.id)
  const db = await database(req)
  const saved = await firstRow<{ version: number }>(db, sql`INSERT INTO workbench_marks
    (mark_key, actor_id, site_id, value, changed_at, request_id, version)
    VALUES (${markKey(req, suffix)}, ${actor}, ${site}, ${value}, ${new Date().toISOString()}, ${requestId}, 1)
    ON CONFLICT(mark_key) DO UPDATE SET value=excluded.value, changed_at=excluded.changed_at,
      request_id=excluded.request_id, version=workbench_marks.version+1
    WHERE workbench_marks.actor_id=excluded.actor_id AND workbench_marks.site_id=excluded.site_id
      AND workbench_marks.version=${base} RETURNING version`)
  if (saved?.version !== base + 1) fail('STALE')
  return { version: saved.version }
}

function markSite(req: PayloadRequest, body: Obj) {
  const siteId = id(body.siteId)
  if (!siteIds(req.user).includes(+siteId)) fail('DENIED')
  return siteId
}

// Only stable identifiers are stored. Titles, permissions, draft status and
// enabled languages are projected afresh in the caller's authenticated transaction.
export async function saveMark(req: PayloadRequest, kind: string, body: Obj) {
  if (kind === 'tasks') {
    fields(body, ['requestId', 'version', 'hidden'])
    return put(req, 'tasks', 'personal', body, JSON.stringify(taskList(body.hidden)))
  }
  const siteId = markSite(req, body)
  if (kind === 'favorite') {
    fields(body, ['siteId', 'requestId', 'version', 'favorite'])
    if (typeof body.favorite !== 'boolean') fail('FORMAT')
    const site = await req.payload.findByID({ ...scoped(req), collection: 'sites', id: +siteId,
      disableErrors: true, select: { slug: true } })
    if (!site || String(site.id) !== siteId) fail('NOT_FOUND')
    return put(req, siteId + '/favorite', siteId, body, body.favorite ? '1' : '0')
  }
  if (kind !== 'position') fail('NOT_FOUND')
  const { suffix, cursor, page, current } = await positionTarget(req, siteId, body)
  if (current !== cursor.revision) fail('STALE')
  const block = cursor.blockKey
  if (block !== undefined && (!Array.isArray(page.layout) ||
      !page.layout.some(b => b.blockKey === block))) fail('STALE')
  return put(req, suffix, siteId, body, JSON.stringify(cursor))
}

async function positionTarget(req: PayloadRequest, siteId: string, body: Obj) {
  fields(body, ['siteId', 'requestId', 'version', 'pageId', 'revision', 'locale', 'blockKey'])
  const pageId = id(body.pageId)
  const locale = language(body.locale)
  const revision = positive(body.revision)
  if (!can(req.user, 'edit', siteId, 'pages', pageId, locale)) fail('DENIED')
  const site = await documentById(req, 'site', siteId)
  if (locale === 'en' && record(site.enabledModules).bilingual !== true) fail('DENIED')
  const page = await documentById(req, 'page', pageId, locale)
  if (String(page.site) !== siteId) fail('NOT_FOUND')
  const cursor: Cursor = { pageId, locale, revision }
  if (body.blockKey !== undefined) {
    if (!validSlug(body.blockKey)) fail('STALE')
    cursor.blockKey = body.blockKey
  }
  const current = await getRevision(req, 'page', pageId)
  return { suffix: target(siteId, pageId, locale), cursor, page, current }
}

// The draft can advance while a response is lost. Only an exact stored cursor
// proves that earlier write. Never disclose or adopt a different writer's mark.
export async function positionReceipt(req: PayloadRequest, body: Obj) {
  const siteId = markSite(req, body)
  const { suffix, cursor, current } = await positionTarget(req, siteId, body)
  const requestId = key(body.requestId)
  const base = body.version === 0 ? 0 : positive(body.version)
  if (cursor.revision > current) fail('STALE')
  const previous = await mark(req, suffix)
  if (previous && previous.site_id !== siteId) fail('NOT_FOUND')
  if (previous?.request_id === requestId) {
    if (previous.version !== base + 1 || previous.value !== JSON.stringify(cursor)) fail('KEY_REUSED')
    return { requestId, committed: true, version: previous.version }
  }
  if ((previous?.version ?? 0) !== base) fail('STALE')
  return { requestId, committed: false, version: base }
}

function cursorOf(row: Mark): Cursor | undefined {
  try {
    const data = record(JSON.parse(row.value))
    const cursor: Cursor = { pageId: id(data.pageId), locale: language(data.locale), revision: positive(data.revision) }
    if (validSlug(data.blockKey)) cursor.blockKey = data.blockKey
    return cursor
  } catch { return }
}

async function personalWork(req: PayloadRequest) {
  const allowed = new Set(siteIds(req.user))
  const marks = new Map<string, SiteMark>()
  const records: WorkRecord[] = []
  if (!allowed.size) return { marks, records }
  const db = await database(req)
  const rows = await db.all<Mark>(sql`SELECT * FROM workbench_marks
    WHERE actor_id=${String(req.user!.id)} ORDER BY changed_at DESC, id DESC`)
  const positions: { cursor: Cursor; row: Mark }[] = []
  for (const row of rows) {
    const site = row.site_id
    if (!allowed.has(+site)) continue
    if (row.mark_key === markKey(req, site + '/favorite')) {
      marks.set(site, { favorite: row.value === '1', favoriteVersion: row.version })
      continue
    }
    const cursor = cursorOf(row)
    if (cursor && row.mark_key === markKey(req, target(site, cursor.pageId, cursor.locale)) &&
        can(req.user, 'edit', site, 'pages', cursor.pageId, cursor.locale) &&
        can(req.user, 'read', site, 'pages', cursor.pageId, cursor.locale)) positions.push({ cursor, row })
  }
  if (!positions.length) return { marks, records }
  const sites = await req.payload.find({ ...scoped(req), collection: 'sites', draft: true,
    where: { id: { in: [...new Set(positions.map(p => +p.row.site_id))] } },
    select: { name: true, enabledModules: true, designVersion: true }, limit: 0, pagination: false })
  const bySite = new Map(sites.docs.filter(s => s.designVersion === 'v1').map(s => [String(s.id), s]))
  const pages = new Map<string, { title: string; draft: boolean }>()
  for (const locale of ['zh', 'en'] as const) {
    const eligible = positions.filter(({ cursor, row }) => cursor.locale === locale && bySite.has(row.site_id) &&
      (locale === 'zh' || bySite.get(row.site_id)?.enabledModules?.bilingual === true))
    if (!eligible.length) continue
    const docs = await req.payload.find({ ...scoped(req, locale), collection: 'pages', draft: true,
      where: { id: { in: eligible.map(p => +p.cursor.pageId) } }, pagination: false, limit: 0,
      select: { site: true, title: true, _status: true } })
    for (const page of docs.docs) {
      const site = String(typeof page.site === 'object' ? page.site?.id : page.site)
      pages.set(target(site, String(page.id), locale), { title: page.title || '标题待填写', draft: page._status === 'draft' })
    }
  }
  for (const { row, cursor } of positions) {
    const siteId = row.site_id
    const page = pages.get(target(siteId, cursor.pageId, cursor.locale))
    const site = bySite.get(siteId)
    if (!page || !site) continue
    const position = { ...cursor, ...page, time: row.changed_at }
    const current = marks.get(siteId) ?? { favorite: false, favoriteVersion: 0 }
    if (!current.position) marks.set(siteId, { ...current, position })
    records.push({ ...position, siteId, siteName: site.name })
  }
  return { marks, records }
}

export async function readMarks(req: PayloadRequest) {
  return (await personalWork(req)).marks
}

export async function workRecords(req: PayloadRequest, body: Obj) {
  fields(body, ['page', 'draft'])
  if (typeof body.draft !== 'boolean') fail('FORMAT')
  const { records } = await personalWork(req)
  const filtered = body.draft ? records.filter(item => item.draft) : records
  const page = Math.min(positive(body.page), Math.max(1, Math.ceil(filtered.length / 10)))
  return { page, total: filtered.length, records: filtered.slice((page - 1) * 10, page * 10) }
}
