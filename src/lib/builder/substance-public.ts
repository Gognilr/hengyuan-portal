import { sql } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'
import { positiveId } from '../../access/policy'
import { channelOwner, type ChannelDB } from './channel-access'
import { substanceDraft } from './delivery-contract'

// Consult the current owner and a live product reference. No private source,
// edition history or label from a different language enters this projection.
export async function publicSubstances(payload:Payload,siteId:number,ids:readonly number[],locale:'zh'|'en',
  db:ChannelDB=payload.db.drizzle) {
  const result = new Map<number,{name:string;cas:string;formula:string}>()
  if (!positiveId(siteId) || !ids.length || locale !== 'zh' && locale !== 'en') return result
  const owner = await channelOwner(db,String(siteId))
  if (!owner?.active) return result
  const requested = new Set(ids.filter(positiveId))
  const rows = await db.all<{id:number;version:number;live:string}>(sql`
    SELECT r.id,r.version,json_extract(r.content,'$.live') AS live FROM substances r
    JOIN sites s ON s.id=${siteId} AND s._status='published' AND s.site_status='active'
      AND s.updated_at=${owner.updated} AND s.enabled_modules_products=1
      AND (${locale}='zh' OR s.enabled_modules_bilingual=1)
    WHERE r.site_id=${String(siteId)} AND r.owner_key=${owner.owner} AND json_valid(r.content)
      AND EXISTS (SELECT 1 FROM products p WHERE p.site_id=s.id AND p._status='published' AND p.substance_id=r.id)`)
  for (const row of rows) {
    if (!requested.has(row.id) || !row.live) continue
    const edition = JSON.parse(row.live)
    if (!positiveId(edition?.version) || edition.version > row.version || !substanceDraft(edition.value)) continue
    const {name,cas,formula} = edition.value
    result.set(row.id,{name:name[locale],cas,formula})
  }
  return result
}
