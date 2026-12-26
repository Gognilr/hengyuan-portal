import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { database, firstRow } from './store'
import { fail, type Kind } from './command-utils'

// A builder write owns an immediate transaction. Only rows inserted between
// these two reads are attributable, including the retained draft after a
// scoped publication. Never join by timestamp, last editor or nearest event.
export async function withVersionAuthors<T>(req:PayloadRequest, run:()=>Promise<T>) {
  const actor = String(req.user!.id)
  const db = await database(req)
  const start = await firstRow<{pages:number; sites:number}>(db,sql`
    SELECT COALESCE((SELECT MAX(id) FROM _pages_v),0) AS pages,
           COALESCE((SELECT MAX(id) FROM _sites_v),0) AS sites`)
  if (!start) fail('RETRY_LATER')
  const result = await run()
  if (String(req.user?.id) !== actor) fail('DENIED')
  await db.run(sql`INSERT INTO release_authors(version_key,site_id,object_id,actor_id,stamp)
    SELECT 'site/'||v.id,CAST(v.parent_id AS TEXT),CAST(v.parent_id AS TEXT),${actor},v.updated_at
      FROM _sites_v v JOIN sites s ON s.id=v.parent_id
      WHERE v.id>${start.sites} AND s.design_version='v1' AND v.updated_at IS NOT NULL
    UNION ALL
    SELECT 'page/'||v.id,CAST(v.version_site_id AS TEXT),CAST(v.parent_id AS TEXT),${actor},v.updated_at
      FROM _pages_v v JOIN pages p ON p.id=v.parent_id AND p.site_id=v.version_site_id
      JOIN sites s ON s.id=p.site_id
      WHERE v.id>${start.pages} AND s.design_version='v1' AND v.updated_at IS NOT NULL
    ON CONFLICT(version_key) DO UPDATE SET site_id=excluded.site_id,object_id=excluded.object_id,
      actor_id=excluded.actor_id,stamp=excluded.stamp`)
  return result
}

export async function versionAuthors(req:PayloadRequest,siteId:string,kind:Kind,objectId:string,ids:string[]) {
  const authors = new Map<string,string>()
  if (!ids.length) return authors
  const table = kind === 'site' ? sql`_sites_v` : sql`_pages_v`
  const rows = await (await database(req)).all<{versionId:number;actor:string}>(sql`
    SELECT v.id AS versionId,a.actor_id AS actor FROM ${table} v JOIN release_authors a
      ON a.version_key=${kind+'/'}||v.id AND a.stamp=v.updated_at
    WHERE a.site_id=${siteId} AND a.object_id=${objectId} AND v.parent_id=${+objectId}
      AND v.id IN (SELECT value FROM json_each(${JSON.stringify(ids.map(Number))}))`)
  for (const row of rows) if (/^[1-9]\d*$/.test(row.actor)) authors.set(String(row.versionId),'操作账号 #' + row.actor)
  return authors
}
