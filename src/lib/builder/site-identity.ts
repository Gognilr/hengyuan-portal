import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { routeCollisionKey, validSlug } from '../site/routes'
import { fail } from './command-utils'
import { database, firstRow } from './store'

function taken(): never {
  fail('PATH_TAKEN', '/site/slug', '这个站点路径已使用，请换一个路径。')
}

// Look at both stored representations, including unindexed old sites. The
// caller receives no names, ids or claim metadata from another tenant.
export async function checkSitePath(req: PayloadRequest, slug: string, owner?: number) {
  if (!validSlug(slug)) fail('INVALID_PLAN', '/site/slug', '请用小写字母、数字和单个连接短横线填写站点路径。')
  const db = await database(req)
  const key = routeCollisionKey(slug)
  const others = await db.all<{ slug: string | null }>(sql`
    SELECT slug FROM sites WHERE id<>${owner ?? 0}
    UNION ALL SELECT version_slug FROM _sites_v WHERE latest=1 AND parent_id<>${owner ?? 0}`)
  if (others.some(row => row.slug && routeCollisionKey(row.slug) === key)) taken()
  if (await firstRow(db, sql`SELECT 1 FROM route_claims
    WHERE normalized_key=${'site:' + key} AND owner_key<>${'site/' + (owner ?? 0)}`)) taken()
}

export async function claimSitePath(req: PayloadRequest, siteId: number, slug: string) {
  const db = await database(req)
  const owner = 'site/' + siteId
  const key = 'site:' + routeCollisionKey(slug)
  const claimed = await firstRow(db, sql`INSERT INTO route_claims(site_id,path,kind,owner_key,normalized_key)
    VALUES(${String(siteId)},${'/sites/' + slug},'site',${owner},${key})
    ON CONFLICT(normalized_key) DO UPDATE SET path=excluded.path
    WHERE owner_key=excluded.owner_key RETURNING id`)
  if (!claimed) taken()
  // A draft rename cannot release the address still in use by visitors.
  await db.run(sql`DELETE FROM route_claims WHERE owner_key=${owner} AND normalized_key<>${key}
    AND NOT EXISTS (SELECT 1 FROM sites WHERE id=${siteId} AND _status='published'
      AND route_claims.path='/sites/'||slug)`)
}

// Pause is an operational restriction on the live row. A native save of an
// older content version must not be able to lift it or activate a new draft.
export async function guardSiteStatus(req: PayloadRequest, siteId: number, publishing: boolean) {
  const db = await database(req)
  const row = await firstRow<{ site_status: string | null; resume_state: string | null; domain: string | null }>(db, sql`
    SELECT s.site_status,o.resume_state,s.domain FROM sites s
    LEFT JOIN site_ownerships o ON o.site_key=CAST(s.id AS TEXT) WHERE s.id=${siteId}`)
  if (!row) fail('NOT_FOUND')
  if (publishing && (row.site_status === 'paused' || row.resume_state != null)) {
    fail('STALE', '/siteStatus', '网站已暂停访问，请先由站点运维恢复。')
  }
  return row.domain
}
