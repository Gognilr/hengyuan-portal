import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can, siteIds } from '../../access/policy'
import type { ChannelKind, ChannelReview } from './channels-contract'
import { fail } from './command-utils'
import { database, firstRow } from './store'

export type ChannelAction = 'edit' | 'configure' | 'publish' | 'restore'
export function channelRights(user: unknown, site: string, kind: ChannelKind): ChannelReview['permissions'] {
  const configure = can(user,'configure',site,'sites',site)
  return { configure, edit: configure || can(user,'edit',site,kind),
    publish: can(user,'publish',site,'sites',site), restore: can(user,'restore',site,'sites',site) }
}

export function requireChannel(req: PayloadRequest, site: string, kind: ChannelKind, action?: ChannelAction) {
  if (!siteIds(req.user).includes(+site)) fail('NOT_FOUND')
  const rights = channelRights(req.user,site,kind)
  if (action ? !rights[action] : !Object.values(rights).some(Boolean)) fail('DENIED')
  return rights
}

export type ChannelDB = Awaited<ReturnType<typeof database>>
export type ChannelOwner = {
  id: number; subject: string | null; owner: string; updated: string; slug: string; active: number
}
// A transfer back to the same enterprise cannot revive an old approval.
const owners = sql`SELECT s.id, s.slug, s.updated_at AS updated,
  (s._status='published' AND s.site_status='active') AS active,
  CASE WHEN o.enterprise_key IS NULL THEN l.name ELSE e.name END AS subject,
  COALESCE(o.enterprise_key,'-') || '/' || COALESCE((SELECT MAX(b.id) FROM builder_events b
    WHERE b.site_id=CAST(s.id AS TEXT) AND b.object_kind='site'
      AND b.action='transfer' AND b.outcome='success'),0) AS owner
  FROM sites s LEFT JOIN sites_locales l ON l._parent_id=s.id AND l._locale='zh'
    LEFT JOIN site_ownerships o ON o.site_key=CAST(s.id AS TEXT)
    LEFT JOIN site_enterprises e ON CAST(e.id AS TEXT)=o.enterprise_key`

export async function channelOwner(db: ChannelDB, site: string) {
  return firstRow<ChannelOwner>(db,sql`${owners} WHERE s.id=${+site}`)
}
export function channelKey(owner: ChannelOwner, kind: ChannelKind) {
  return [owner.id,kind,owner.owner].join('/')
}

export type ChannelFlags = { links: boolean; accounts: boolean; pending: boolean }
export async function channelFlags(req: PayloadRequest, ids: number[]) {
  const result = new Map<number,ChannelFlags>()
  for (const id of ids) {
    const configure = can(req.user,'configure',id,'sites',id)
    result.set(id,{ links:configure, accounts:configure, pending:false })
  }
  const db = await database(req)
  for (let i = 0; i < ids.length; i += 300) {
    const batch = sql.join(ids.slice(i,i+300).map(n => sql`${n}`),sql`,`)
    const rows = await db.all<{ id:number; kind:ChannelKind; enabled:number; pending:number; previous:number }>(sql`
      SELECT x.id,c.kind,json_extract(c.content,'$.live.enabled') AS enabled,
        (json_extract(c.content,'$.draft') IS NOT NULL) AS pending,
        (json_extract(c.content,'$.previous') IS NOT NULL) AS previous
      FROM (${owners} WHERE s.id IN (${batch})) x JOIN site_channels c
        ON c.site_id=CAST(x.id AS TEXT) AND c.owner_key=x.owner
        AND c.channel_key=c.site_id || '/' || c.kind || '/' || x.owner
      WHERE c.kind IN ('links','accounts') AND json_valid(c.content)`)
    for (const row of rows) {
      const flags = result.get(row.id)!
      const rights = channelRights(req.user,String(row.id),row.kind)
      flags[row.kind] = rights.configure || !!row.enabled && (rights.edit || rights.publish || rights.restore) ||
        !!row.pending && rights.publish || !!row.previous && rights.restore
      if (flags[row.kind] && row.pending) flags.pending = true
    }
  }
  return result
}
