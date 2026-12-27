import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { canReadPage } from '../../site/context'
import { documentById, fail, signature, type Language, type Obj } from '../command-utils'
import { database, firstRow, getRevision } from '../store'

export function titleStamp(zh: unknown, en: unknown) {
  return signature('assist/title', { zh: zh ?? null, en: en ?? null })
}

function details(raw: string | null): Obj {
  if (raw) {
    try {
      const value: unknown = JSON.parse(raw)
      if (value && typeof value === 'object' && !Array.isArray(value)) return value as Obj
    } catch { /* A missing binding cannot establish a verified translation. */ }
  }
  return {}
}

// A review binds both titles, not just the latest page number. Unrelated
// layout saves leave the review intact. A later source edit invalidates it
// even if somebody subsequently restores the original wording.
export async function translationStatus(req: PayloadRequest, pageId: string, revision: number, locale: Language) {
  const page = await documentById(req, 'page', pageId, locale)
  const siteId = String(page.site)
  if (await getRevision(req, 'page', pageId) !== revision) fail('STALE')
  const db = await database(req)
  const last = await firstRow<{ action: string; details: string | null; changed: number; assisted: number }>(db, sql`
    WITH events AS (
      SELECT id,action,to_rev,details FROM builder_events
      WHERE object_kind='page' AND object_id=${pageId} AND site_id=${siteId}
        AND outcome='success' AND to_rev<=${revision}
    )
    SELECT action,details,
      EXISTS(SELECT 1 FROM events WHERE action='assist-translate') AS assisted,
      EXISTS(SELECT 1 FROM events e WHERE e.to_rev>last.to_rev AND
        CASE WHEN json_valid(e.details) THEN json_extract(e.details,'$.titleChanged') END=1) AS changed
    FROM events last WHERE action IN ('assist-translate','save-en-title','assist-undo-title')
    ORDER BY to_rev DESC,id DESC LIMIT 1`)
  if (!last || last.action === 'assist-undo-title') return
  if (last.action === 'assist-translate' || last.changed) return true
  const stamp = details(last.details).titleStamp
  if (typeof stamp !== 'string') return !!last.assisted
  const otherLocale = locale === 'zh' ? 'en' : 'zh'
  if (!canReadPage(req.user, siteId, pageId, otherLocale)) return true
  const other = await documentById(req, 'page', pageId, otherLocale)
  if (String(other.site) !== siteId) fail('NOT_FOUND')
  return stamp !== (locale === 'zh' ? titleStamp(page.title, other.title) : titleStamp(other.title, page.title))
}

export async function needsTranslationReview(req: PayloadRequest, pageId: string, revision: number, locale: Language = 'zh') {
  return await translationStatus(req, pageId, revision, locale) === true
}

type Item = { siteId: string; pageId: string; mode: 'revise' | 'translate'; undoRequestId?: string | null }

// Only the owner can reverse an adoption. Every intervening version must
// be accounted for by the other independent item. Ordinary saves, a second
// change of the same item, recovery or publication end this undo chain.
export async function previousAdoption(req: PayloadRequest, item: Item, revision: number) {
  const { mode, siteId, pageId, undoRequestId } = item
  const translating = mode === 'translate'
  const other = translating ? ['assist-revise','assist-undo'] : ['assist-translate','assist-undo-title','save-en-title']
  const actor = String(req.user!.id)
  const db = await database(req)
  const row = await firstRow<{ request_id: string; details: string | null }>(db, sql`
    WITH edits AS (
      SELECT id,actor_id,request_id,action,details,to_rev FROM builder_events
      WHERE site_id=${siteId} AND object_kind='page' AND object_id=${pageId} AND outcome='success'
        AND to_rev=from_rev+1 AND to_rev<=${revision}
    )
    SELECT request_id,details FROM edits a
      WHERE a.actor_id=${actor} AND a.action=${translating ? 'assist-translate' : 'assist-revise'}
        AND (${undoRequestId ?? null} IS NULL OR a.request_id=${undoRequestId ?? null})
        AND (a.to_rev=${revision} OR (a.details IS NOT NULL AND ${revision}-a.to_rev=(
          SELECT count(DISTINCT b.to_rev) FROM edits b WHERE b.to_rev>a.to_rev AND b.actor_id=${actor}
            AND b.action IN (SELECT value FROM json_each(${JSON.stringify(other)})))))
      ORDER BY a.to_rev DESC,a.id DESC LIMIT 1`)
  if (!row) return
  const info = details(row.details)
  return { requestId: row.request_id, titleStamp: info.titleStamp, wasNull: info.wasNull, blockStamp: info.blockStamp }
}
