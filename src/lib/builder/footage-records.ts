import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import type { Payload, PayloadRequest } from 'payload'
import { can, positiveId, scopes } from '../../access/policy'
import { liveSite } from '../../access/publicSite'
import { resolveDesign } from '../design/resolve'
import { pageRouteEnabled, validSlug } from '../site/routes'
import { channelOwner, type ChannelDB, type ChannelOwner } from './channel-access'
import { fail, language, positive, type Language } from './command-utils'
import type { FootageDraft, FootageImageUse } from './footage-contract'
import type { Clip } from './footage-files'
import { hasVisiblePublicationText } from './publication-language'
import { database, firstRow } from './store'

export type Release = {
  version:number; publishedAt:string; draft:FootageDraft
  images:Record<string,number>; video:number | null; captions:number | null
}
export type Entry = { kind:'entry'; draft:FootageDraft; live:Release | null; previous:Release[] }
export type Content = Entry | Clip
export type Stored<T extends Content = Content> = {
  id:number; version:number; token:string; locale:Language; data:T
}
type Row = { id:number; version:number; token:string; locale:string; content:string }

export async function footageOwner(db:ChannelDB,site:string) {
  const owner = await channelOwner(db,site)
  if (!owner || owner.id !== Number(site)) fail('NOT_FOUND')
  return owner
}

// Keep transferred sites isolated, including a subsequent transfer back.
export async function footageRows(db:ChannelDB,owner:ChannelOwner,
  filter:{id?:number; locale?:Language; kind?:Content['kind']} = {}) {
  const rows = await db.all<Row>(sql`SELECT id,version,footage_key AS token,locale,content FROM site_footage
    WHERE site_id=${String(owner.id)} AND json_valid(content) AND json_extract(content,'$.owner')=${owner.owner}
      ${filter.id ? sql`AND id=${filter.id}` : sql``}
      ${filter.locale ? sql`AND locale=${filter.locale}` : sql``}
      ${filter.kind ? sql`AND json_extract(content,'$.value.kind')=${filter.kind}` : sql``}
    ORDER BY id DESC`)
  return rows.map((row):Stored => {
    const data:Content = JSON.parse(row.content).value
    if (!data || !['entry','video','captions'].includes(data.kind)) fail('NOT_FOUND')
    return { id:positive(row.id),version:positive(row.version),token:row.token,locale:language(row.locale),data }
  })
}

// Avoid loading drafts, past releases and their transcripts on a public read.
export async function liveFootage(db:ChannelDB,owner:ChannelOwner,locale:Language,page:number,entry?:number) {
  const rows = await db.all<{id:number;live:string}>(sql`
    SELECT id,json_extract(content,'$.value.live') AS live FROM site_footage
    WHERE site_id=${String(owner.id)} AND locale=${locale} AND json_valid(content)
      AND json_extract(content,'$.owner')=${owner.owner} AND json_extract(content,'$.value.kind')='entry'
      AND json_extract(content,'$.value.live.draft.pageId')=${page}
      ${entry ? sql`AND id=${entry}` : sql``}
    ORDER BY id DESC`)
  return rows.map(row => ({id:positive(row.id),live:JSON.parse(row.live) as Release}))
}

export async function storeFootage(db:ChannelDB,owner:ChannelOwner,locale:Language,data:Content,
  before?:Stored,token:string = randomUUID()) {
  const site = String(owner.id)
  const content = JSON.stringify({owner:owner.owner,value:data})
  const value = await firstRow<{id:number;version:number}>(db,before
    ? sql`UPDATE site_footage SET version=version+1, content=${content}
        WHERE id=${before.id} AND site_id=${site} AND locale=${locale} AND footage_key=${before.token}
        AND version=${before.version} RETURNING id,version`
    : sql`INSERT INTO site_footage (footage_key,site_id,locale,content,version)
        VALUES (${token},${site},${locale},${content},1) RETURNING id,version`)
  if (!value || !positiveId(value.id) || !positiveId(value.version) ||
      value.version !== (before?.version ?? 0)+1) fail('STALE')
  return {siteId:site,id:value.id,version:value.version}
}

export function photoIds(draft:FootageDraft) {
  return [...new Set([...draft.photos.map(p => p.mediaId),...(draft.posterId ? [draft.posterId] : [])])]
}

// Owning the photo does not grant access to an unpublished album. The
// editor's current copy and the last release can point to different images.
export async function footageImageUsage(req:PayloadRequest,siteId:string,locale:Language,mediaId:number) {
  const uses:FootageImageUse[] = []
  if (!scopes(req.user,'read','footage').some(g => g.site === +siteId && (!g.locale || g.locale === locale))) return uses
  const db = await database(req), owner = await footageOwner(db,siteId)
  for (const {id,version,data} of await footageRows(db,owner,{locale,kind:'entry'})) {
    if (data.kind !== 'entry' || !can(req.user,'read',siteId,'footage',id,locale)) continue
    function include(draft:FootageDraft,stage:FootageImageUse['stage'],revision:number) {
      const info = {id,title:draft.title,stage,revision}
      const index = draft.photos.findIndex(photo => photo.mediaId === mediaId)
      if (index >= 0) uses.push({...info,position:draft.coverId === mediaId ? 'cover' : 'photo',index:index+1})
      if (draft.posterId === mediaId) uses.push({...info,position:'poster',index:null})
    }
    if (data.live?.version !== version) include(data.draft,'draft',version)
    if (data.live) include(data.live.draft,'published',data.live.version)
  }
  return uses
}

// Placements only use public Page routes. No editor grant, preview state, or
// fallback language is forwarded into these lookups.
export async function footagePages(payload:Payload,owner:ChannelOwner,locale:Language,
  transactionID?:PayloadRequest['transactionID']) {
  if (!owner.active || !validSlug(owner.slug)) return []
  const base = { ...(transactionID && {req:{transactionID}}),context:{publicSiteScope:owner.id},
    locale,depth:0,draft:false,overrideAccess:false,fallbackLocale:false } as const
  const { docs:[site] } = await payload.find({...base,collection:'sites',limit:1,
    where:{and:[liveSite,{id:{equals:owner.id}},{slug:{equals:owner.slug}}]},
    select:{slug:true,siteStatus:true,_status:true,name:true,shortName:true,enabledModules:true,
      designVersion:true,theme:true,themeVersion:true,updatedAt:true}})
  if (!site || site.id !== owner.id || site.slug !== owner.slug || site.updatedAt !== owner.updated ||
      site._status !== 'published' || site.siteStatus !== 'active' || resolveDesign(site).kind !== 'v1' ||
      locale === 'en' && (!site.enabledModules?.bilingual || !hasVisiblePublicationText(site.name) ||
        !hasVisiblePublicationText(site.shortName))) return []
  const {docs} = await payload.find({...base,collection:'pages',limit:0,pagination:false,sort:'id',
    select:{site:true,title:true,_status:true,slug:true,pageRole:true,isHome:true},
    where:{and:[{site:{equals:site.id}},{_status:{equals:'published'}}]}})
  const seen = new Set<string>(), duplicate = new Set<string>()
  for (const doc of docs) {
    const path = doc.isHome ? 'home' : doc.slug
    if (seen.has(path)) duplicate.add(path)
    seen.add(path)
  }
  return docs.filter(p => p.site === owner.id && p._status === 'published' && !!p.pageRole &&
    !!p.isHome === (p.pageRole === 'home') && !duplicate.has(p.slug) &&
    hasVisiblePublicationText(p.title) && pageRouteEnabled(site,p.slug,!!p.isHome))
    .map(p => ({id:p.id,title:p.title,locale}))
}
