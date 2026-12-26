import { sql } from '@payloadcms/db-sqlite'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { accountPolicy } from '../../access/policy'
import { validSlug } from '../site/routes'
import { documentById, fail, record, scoped, type Language, type Obj } from './command-utils'
import { addresses, addressKey, hasPlacement, imageSources, placementsOf, resolveImage, slotLabel, slotsOf,
  type ImageAddress, type ImagePlacement } from './image-slots'
import { detachedRevisions, imageIds, placementKey, sealImages } from './page-images'
import { readImageRevisions, readSiteImageMap } from './media-picker'
import { omitFields } from './omit-fields'
import { database, firstRow, getRevision } from './store'

const screens = ['desk','tablet','phone'] as const
const layout = (page?: Obj) => Array.isArray(page?.layout) ? page.layout.map(record) : []
const grid = (block?: Obj) => new Map((block ? placementsOf(block) : []).map(row => [addressKey(row),row]))
const withoutVersion = (row?: ImagePlacement) => {
  if (!row || !hasPlacement(row)) return null
  const { revision: _revision, ...value } = row
  return value
}
const local = (block: Obj, lang: Language) => ({
  ...block, alt:typeof block.alt === 'object' && block.alt !== null ? record(block.alt)[lang] : block.alt,
})

/** Publishing a whole Payload document with a smaller locale confirmation is
 * safe only when every non-image field and every omitted view is unchanged. */
function nonImageContent(page: Obj) {
  const other = omitFields(page, 'updatedAt', '_status', '_version')
  return {...other,layout:layout(page).map(block => {
    if (!slotsOf(block).length) return block
    return omitFields(block, 'imageSlots', 'media', 'mobileMedia', 'focalX', 'focalY', 'mobileFocalX', 'mobileFocalY', 'alt')
  })}
}

type ImageView = { media:number; x:number; y:number } | null
type ViewChange = { view:string; before:ImageView; after:ImageView }
export type ImageImpact = ImageAddress & {
  pageId: string; blockKey: string; label: string; before: number|null; after: number|null
  views: string[]; changes:ViewChange[]; revision: number
}

export async function reviewImages(req: PayloadRequest, siteId: string, pageId: string, required: Language[],
  revisions: Record<string,number>, first: boolean, pair?:{draft:Obj;published:Obj}) {
  const draft = pair?.draft ?? await documentById(req,'page',pageId,'all')
  const published = pair?.published ?? await documentById(req,'page',pageId,'all',false)
  if (String(draft.site) !== siteId || String(published.site) !== siteId) fail('NOT_FOUND')
  const live = published._status === 'published' ? published : undefined
  const previous = layout(live)
  const candidate = layout(draft)
  const ids = imageIds([...previous,...candidate])
  const relevant = ids.size || [...previous,...candidate].some(b => placementsOf(b).length || b.variant === 'locations')
  if (!relevant) return
  const grants = await readImageRevisions(req,siteId,ids)
  const available = await readSiteImageMap(req,siteId,'zh',ids)
  const describe = (image?: ReturnType<typeof resolveImage>): ImageView =>
    image?.media && available.has(image.media) ? { media:image.media,x:image.x,y:image.y } : null
  const impacts: ImageImpact[] = []
  const dependent = new Set<number>()
  const affected = new Set<Language>()
  const views: unknown[] = []
  let expiry: number | undefined
  for (const [id,choice] of available) {
    if (grants.get(id) !== choice.revision) fail('STALE','/layout','图片版本已变化，请重新检查。')
    revisions['asset/' + id] = choice.revision
    revisions['license/' + siteId + ':' + id] = choice.revision
    if (choice.expiresAt) expiry = Math.min(expiry ?? Infinity,Date.parse(choice.expiresAt))
  }
  for (const block of candidate) {
    if (block.targetPageId != null) dependent.add(Number(block.targetPageId))
    if (Array.isArray(block.locations)) for (const item of block.locations) {
      if (item?.targetPageId != null) dependent.add(Number(item.targetPageId))
    }
    if (Array.isArray(block.items)) for (const item of block.items) {
      if (item?.pageId != null) dependent.add(Number(item.pageId))
    }
  }
  const links: unknown[] = []
  if (dependent.size) {
    const {docs} = await req.payload.find({...scoped(req), collection:'pages', draft:first, limit:dependent.size,
      where:{and:[{site:{equals:+siteId}},{id:{in:[...dependent]}}]},sort:'id',
      select:{site:true,slug:true,isHome:true,pageRole:true,_status:true,updatedAt:true}})
    for (const target of docs) {
      if (String(target.site) !== siteId || !dependent.has(target.id)) fail('NOT_FOUND')
      const version = await getRevision(req,'page',String(target.id))
      revisions['link/' + siteId + ':' + pageId + ':' + target.id] = version
      links.push([target,version])
    }
  }
  const before = new Map(previous.map(b => [b.blockKey,b]))
  const after = new Map(candidate.map(b => [b.blockKey,b]))
  const detached = previous.some(block => slotsOf(block).some(slot => !slotsOf(after.get(block.blockKey) ?? {}).includes(slot)))
    ? await detachedRevisions(req,siteId,pageId) : undefined
  for (const key of new Set([...before.keys(),...after.keys()])) {
    const a = before.get(key), b = after.get(key)
    const old = grid(a), next = grid(b)
    const positions = new Map([...(a ? addresses(a) : []),...(b ? addresses(b) : [])].map(p => [addressKey(p),p]))
    if (!positions.size) continue
    if (!validSlug(key)) fail('INVALID_PLAN','/layout','图片位置缺少稳定区段标识。')
    const changedViews = new Map<string,ViewChange[]>()
    for (const locale of required) for (const slot of new Set([...(a ? slotsOf(a) : []),...(b ? slotsOf(b) : [])])) {
      for (const device of screens) {
        const prior = a && !a.hidden && slotsOf(a).includes(slot) ? resolveImage(local(a,locale),slot,locale,device) : undefined
        const result = b && !b.hidden && slotsOf(b).includes(slot) ? resolveImage(local(b,locale),slot,locale,device) : undefined
        views.push([key,slot,locale,device,prior,result])
        if (isDeepStrictEqual(prior,result)) continue
        affected.add(locale)
        const start = a && prior && imageSources(a,slot,locale,device)
        const end = b && result && imageSources(b,slot,locale,device)
        const changed = new Set<string>()
        for (const field of ['file','x','y','alt'] as const) {
          if (field === 'file' ? prior?.media === result?.media && prior?.scope === result?.scope &&
                prior?.device === result?.device : prior?.[field] === result?.[field]) continue
          for (const source of [start?.[field],end?.[field]]) {
            if (source) changed.add(addressKey(source))
            else if (field === 'alt' && slot === 'media') changed.add(addressKey({slot,scope:locale,device:'common'}))
          }
        }
        const detail = {view:locale + '/' + device,before:describe(prior),after:describe(result)}
        for (const id of changed) changedViews.set(id,[...(changedViews.get(id) ?? []),detail])
      }
    }
    for (const [id,address] of positions) {
      const prior = old.get(id), now = next.get(id)
      const token = placementKey(siteId,pageId,key,address)
      const revision = b && slotsOf(b).includes(address.slot) ? now?.revision ?? 1 : detached?.get(token) ?? 1
      revisions[token] = revision
      const altChange = address.slot === 'media' && address.scope !== 'shared' && address.device === 'common' &&
        (a && local(a,address.scope).alt || null) !== (b && local(b,address.scope).alt || null)
      if (isDeepStrictEqual(withoutVersion(prior),withoutVersion(now)) && !altChange && prior?.revision === now?.revision) continue
      if (address.scope !== 'shared' && required.includes(address.scope)) affected.add(address.scope)
      const changes = changedViews.get(id) ?? []
      impacts.push({...address,pageId,blockKey:key,label:slotLabel(b ?? a!,address.slot,address.scope === 'en' ? 'en' : 'zh'),
        before:prior?.media && available.has(prior.media) ? prior.media : null,
        after:now?.media && available.has(now.media) ? now.media : null,
        revision,views:changes.map(item => item.view),changes})
    }
  }
  // Both a fallback change with no presently affected viewport and an empty
  // address that became occupied still need an explicit confirmation.
  if (!affected.size || !live || !isDeepStrictEqual(nonImageContent(live),nonImageContent(draft))) {
    for (const locale of required) affected.add(locale)
  }
  const identity = JSON.parse(JSON.stringify({draft,live,links,views,grants:[...grants].sort(([a],[b]) => a-b),
    images:[...available].sort(([a],[b]) => a-b)}))
  return { impacts,affected,expiry,draft,proof:sealImages(req,identity) }
}

export type ImageReview = NonNullable<Awaited<ReturnType<typeof reviewImages>>>

export async function bindImageReview(req: PayloadRequest, site: Obj, scope: string, locales: Language[],
  revisions: Record<string,number>, checks: Map<string,ImageReview>) {
  if (!checks.size) return
  const user = req.user!
  const siteId = String(site.id)
  const version = await getRevision(req,'site',siteId)
  const policy = accountPolicy(user)
  const digest = sealImages(req,JSON.parse(JSON.stringify([user.id,policy.version,siteId,site,version,scope,
    locales,revisions,[...checks].map(([id,c]) => [id,c.proof,c.impacts])])))
  revisions['photo/' + digest] = 1
  return digest
}

// Store only the keyed commitment to the exact checked values. No filenames,
// private references or operator-entered text go into the confirmation table.
export async function rememberImages(req: PayloadRequest,siteId: string,digest: string) {
  const db = await database(req)
  await db.run(sql`INSERT INTO image_checks(digest,actor_id,site_id,checked_at)
    VALUES (${digest},${String(req.user!.id)},${siteId},${Date.now()})
    ON CONFLICT(digest) DO UPDATE SET checked_at=excluded.checked_at`)
}

export async function requireImages(req: PayloadRequest,siteId: string,digest: string) {
  const db = await database(req)
  const confirmed = await firstRow(db,sql`SELECT digest FROM image_checks
    WHERE digest=${digest} AND actor_id=${String(req.user!.id)} AND site_id=${siteId}`)
  if (!confirmed) fail('STALE','/revisionSet','请重新检查本次图片和取景范围。')
}

export async function assertPublishedImages(req:PayloadRequest,pageId:string,check:ImageReview,readback?:Obj) {
  const actual = readback ?? await documentById(req,'page',pageId,'all',false)
  if (actual._status !== 'published' || !isDeepStrictEqual(layout(actual),layout(check.draft)) ||
      check.expiry != null && check.expiry <= Date.now()) fail('STALE','/layout','图位回读不一致或图片已失效，未发布。')
}
