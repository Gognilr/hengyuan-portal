import type { Payload } from 'payload'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'

/** Both the current database role/site membership and claimability are tested by the SINGLE write.
 * Only an authenticated numeric ID is passed in. No caller-supplied name, timestamp, scope or role. */
const scoped = `EXISTS (SELECT 1 FROM users u WHERE u.id=? AND (
  u.role='super_admin' OR (
    EXISTS(SELECT 1 FROM users_rels r WHERE r.parent_id=u.id AND r.path='sites' AND r.sites_id=inquiries.site_id)
    AND (u.role='site_admin' OR (u.role='business' AND inquiries.category='inquiry')
      OR (u.role='hr' AND inquiries.category='career') OR (u.role='compliance' AND inquiries.category='complaint'))
  )))`
function isExecutor(value:unknown): value is Pick<SQLiteAdapter['client'],'execute'> {
  return value!==null && typeof value==='object' && 'execute' in value && typeof value.execute==='function'
}
export async function claimInquiry(payload: Payload, actorId: number, id: number) {
  const client:unknown=payload.db.client
  if(!isExecutor(client))throw Error('R1_SQLITE_REQUIRED')
  const change=await client.execute({sql:`UPDATE inquiries SET status='processing',
    claimed_by=?,claimed_by_name=(SELECT display_name FROM users WHERE id=?),
    claimed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE id=? AND status='new' AND claimed_by IS NULL AND claimed_at IS NULL AND ${scoped}
    RETURNING claimed_by,claimed_at`,args:[actorId,actorId,id,actorId]})
  if(change.rows.length===1) return {http:200,body:{ok:true,status:'processing',claimedBy:Number(change.rows[0].claimed_by),claimedAt:String(change.rows[0].claimed_at)}}
  // Disclose a conflict only if this same actor is currently allowed to see that record.
  const visible=await client.execute({sql:'SELECT 1 FROM inquiries WHERE id=? AND '+scoped+' LIMIT 1',args:[id,actorId]})
  return visible.rows.length?{http:409,body:{ok:false,code:'NOT_CLAIMABLE'}}:{http:404,body:{ok:false,code:'NOT_FOUND'}}
}
