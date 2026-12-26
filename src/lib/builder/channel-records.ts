import { sql } from '@payloadcms/db-sqlite'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { channelKey, channelOwner, channelRights, type ChannelDB, type ChannelOwner } from './channel-access'
import type { ChannelContent, ChannelKind } from './channels-contract'
import { parseAccounts } from './channel-accounts'
import { parseLinkGroups } from './channel-links'
import { fail, fields, id, positive } from './command-utils'
import { isoExpiry } from './editorial-image'
import { database, firstRow } from './store'

type Stamp = { actor: string; at: string }
export type ChannelState = {
  live: ChannelContent; draft: ChannelContent | null; previous: ChannelContent | null
  submitted: Stamp | null; approved: Stamp | null
}

function stamp(value: unknown) {
  if (value === null) return null
  const { actor, at } = fields(value,['actor','at'])
  if (!isoExpiry(at)) fail('FORMAT')
  return { actor:id(actor), at }
}

function content(raw: unknown, kind: ChannelKind): ChannelContent {
  const { enabled, groups, accounts } = fields(raw,['enabled','groups','accounts'])
  if (typeof enabled !== 'boolean') fail('FORMAT')
  const parsed = { enabled, groups:parseLinkGroups(groups,true), accounts:parseAccounts(accounts) }
  if (kind === 'links' ? parsed.accounts.length : parsed.groups.length) fail('FORMAT')
  return parsed
}

// Never load a pending or superseded private record on the visitor path.
// A broken or unavailable candidate must not take down the approved version.
export async function publishedChannels(db: ChannelDB, owner: ChannelOwner) {
  const rows = await db.all<{ kind:ChannelKind; version:number; live:string; approved:string }>(sql`
    SELECT kind,version,json_extract(content,'$.live') AS live,json_extract(content,'$.approved') AS approved
    FROM site_channels WHERE site_id=${String(owner.id)} AND owner_key=${owner.owner}
      AND channel_key IN (${channelKey(owner,'links')},${channelKey(owner,'accounts')})
      AND channel_key=site_id || '/' || kind || '/' || owner_key
      AND CASE WHEN json_valid(content) THEN json_extract(content,'$.live.enabled')=1 ELSE 0 END`)
  const result = new Map<ChannelKind,{ revision:number; value:ChannelContent }>()
  for (const row of rows) {
    try {
      if (!stamp(JSON.parse(row.approved))) continue
      const value = content(JSON.parse(row.live),row.kind)
      if (value.enabled) result.set(row.kind,{ revision:positive(row.version),value })
    } catch { /* Omit only the affected placement. */ }
  }
  return result
}

export async function currentChannelRevision(db: ChannelDB, owner: ChannelOwner, kind: ChannelKind) {
  const row = await firstRow<{ version:number }>(db,sql`SELECT version FROM site_channels
    WHERE channel_key=${channelKey(owner,kind)} AND site_id=${String(owner.id)} AND owner_key=${owner.owner} AND kind=${kind}`)
  return row?.version
}

export async function channelRecord(db: ChannelDB, owner: ChannelOwner, kind: ChannelKind) {
  const key = channelKey(owner,kind)
  const stored = await firstRow<{ version:number; content:string }>(db, sql`SELECT version,content FROM site_channels
    WHERE channel_key=${key} AND site_id=${String(owner.id)} AND owner_key=${owner.owner} AND kind=${kind}`)
  const state: ChannelState = {
    live:{ enabled:false,groups:[],accounts:[] },draft:null,previous:null,submitted:null,approved:null,
  }
  if (!stored) return { state,revision:1 }
  const row = fields(JSON.parse(stored.content),['live','draft','previous','submitted','approved'])
  state.live = content(row.live,kind)
  state.draft = row.draft === null ? null : content(row.draft,kind)
  state.previous = row.previous === null ? null : content(row.previous,kind)
  state.submitted = stamp(row.submitted)
  state.approved = stamp(row.approved)
  if (!!state.draft !== !!state.submitted || (state.live.enabled && !state.approved)) fail('RETRY_LATER')
  return { state,revision:positive(stored.version) }
}

export async function persistChannel(db: ChannelDB, owner: ChannelOwner, kind: ChannelKind,
  revision: number, state: ChannelState) {
  const name = channelKey(owner,kind)
  const params = JSON.stringify(state)
  const saved = await firstRow<{ version:number }>(db,sql`INSERT INTO site_channels
    (channel_key,site_id,kind,owner_key,content,version)
    SELECT ${name},${String(owner.id)},${kind},${owner.owner},${params},${revision+1}
      WHERE ${revision}=1 OR EXISTS(SELECT 1 FROM site_channels WHERE channel_key=${name})
    ON CONFLICT(channel_key) DO UPDATE SET content=excluded.content,version=excluded.version
      WHERE site_channels.site_id=excluded.site_id AND site_channels.kind=excluded.kind AND
        site_channels.owner_key=excluded.owner_key AND site_channels.version=${revision} RETURNING version`)
  if (saved?.version !== revision+1) fail('STALE')
  const after = await channelRecord(db,owner,kind)
  if (after.revision !== saved.version || !isDeepStrictEqual(after.state,state)) fail('RETRY_LATER')
  return saved.version
}

// A16 shows a separate, non-croppable list of official originals. Page or
// upload authority alone does not disclose an account under review.
export async function accountImageUsage(req: PayloadRequest, siteId: string, locale: 'zh' | 'en', imageId: number) {
  const rights = channelRights(req.user,siteId,'accounts')
  if (!Object.values(rights).some(Boolean)) return []
  const db = await database(req)
  const owner = await channelOwner(db,siteId)
  if (!owner) return []
  const { state } = await channelRecord(db,owner,'accounts')
  if (!rights.configure && !state.live.enabled && !(rights.publish && state.draft)) return []
  return ([state.live,state.draft] as const).flatMap((snapshot,index) =>
    snapshot?.accounts.flatMap(row => row.mediaId === imageId && row.locale === locale && row.subject === owner.subject?.trim()
      ? row.positions.map(position => ({
        label:row.name, position, revision:row.mediaRevision,
        stage:index ? 'draft' : 'published', enabled:snapshot.enabled,
      })) : []) ?? [])
}
