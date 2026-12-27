import type { Payload, PayloadRequest } from 'payload'
import { privateMediaDir } from '../../access/mediaStorage'
import { positiveId } from '../../access/policy'
import type { ChannelDB, ChannelOwner } from './channel-access'
import type { Language } from './command-utils'
import { permittedPhotos, photoProjection } from './editorial-image'
import type { FootageKind, PublicFootage } from './footage-contract'
import { clipAuthorized, clipStatus, type Clip } from './footage-files'
import { footageOwner, footagePages, footageRows, liveFootage, photoIds, type Release, type Stored } from './footage-records'
import { availableSiteImage, siteImageCandidate, siteImageSelect, type SiteImageChoice } from './media-picker'

async function releasedClip(db:ChannelDB,owner:ChannelOwner,locale:Language,live:Release,kind:FootageKind) {
  const id = kind === 'video' ? live.draft.videoId : live.draft.captionsId
  if (!positiveId(id) || !positiveId(live[kind])) return
  const [row] = await footageRows(db,owner,{id,locale,kind})
  if (!row || row.data.kind !== kind || row.version !== live[kind] || !clipAuthorized(row.data)) return
  return row as Stored<Clip>
}

// Resolve each GET/HEAD independently. Neither an old release number nor a
// guessed clip ID is a capability to read from the private directory.
export async function publicClip(payload:Payload,site:number,locale:Language,page:number,entry:number,
  version:number,kind:FootageKind) {
  const db = payload.db.drizzle
  const owner = await footageOwner(db,String(site))
  if (!owner.active) return
  const [row] = await liveFootage(db,owner,locale,page,entry)
  const live = row?.live
  if (!live || live.version !== version || live.draft.pageId !== page ||
      !(await footagePages(payload,owner,locale)).some(p => p.id === page)) return
  return releasedClip(db,owner,locale,live,kind)
}

export async function publicImages(payload:Payload,site:number,locale:Language,ids:number[],req?:PayloadRequest) {
  const images = new Map<number,SiteImageChoice>()
  for (let i=0; i<ids.length; i+=50) {
    const batch = ids.slice(i,i+50)
    const result = await payload.find({collection:'media',locale,fallbackLocale:false,depth:0,
      ...(req?.transactionID && {req:{transactionID:req.transactionID}}),
      overrideAccess:false,select:siteImageSelect,limit:batch.length,
      context:{...photoProjection,publicSiteScope:site},
      where:{and:[{id:{in:batch}},{site:{equals:site}},permittedPhotos()]}}).catch(() => undefined)
    for (const doc of result?.docs ?? []) {
      const candidate = siteImageCandidate(doc,String(site),locale)
      if (!candidate || !batch.includes(candidate.choice.id)) continue
      const image = await availableSiteImage(privateMediaDir(),candidate).catch(() => undefined)
      if (image) images.set(image.id,image)
    }
  }
  return images
}

async function projection(payload:Payload,site:number,page:number,locale:Language) {
  const db = payload.db.drizzle
  const owner = await footageOwner(db,String(site))
  if (!owner.active) return []
  const rows = await liveFootage(db,owner,locale,page)
  if (!rows.length) return []
  const ids = new Set<number>()
  for (const {live} of rows) {
    for (const id of photoIds(live.draft)) ids.add(id)
  }
  const images = await publicImages(payload,site,locale,[...ids])
  const output:PublicFootage[] = []
  for (const {id,live} of rows) {
    const draft = live.draft
    const file = async (kind:FootageKind) => {
      const asset = await releasedClip(db,owner,locale,live,kind)
      if (asset && await clipStatus(asset.token,asset.data) === 'active') {
        return ['/api/footage',site,locale,page,id,live.version,kind].join('/')
      }
      return null
    }
    const video = await file('video')
    const captions = video ? await file('captions') : null
    const image = (key:number) => {
      const photo = images.get(key)
      if (photo && photo.revision === live.images[key] &&
          (!photo.expiresAt || Date.parse(photo.expiresAt) > Date.now())) return photo
    }
    const photos = draft.photos.flatMap(({mediaId,caption}) => {
      const photo = image(mediaId)
      return photo ? [{id:mediaId,src:photo.src,alt:photo.alt || caption || draft.title,caption}] : []
    })
    if (!photos.length && !video && !draft.transcript) continue
    const coverId = photos.find(p => p.id === draft.coverId)?.id ?? photos[0]?.id ?? null
    const poster = video && draft.posterId ? image(draft.posterId)?.src ?? null : null
    output.push({id,title:draft.title,photos,coverId,poster,video,captions,transcript:draft.transcript})
  }
  // File checks can span a transfer, page withdrawal or a second publication.
  const current = await footageOwner(db,String(site))
  if (current.owner !== owner.owner || current.updated !== owner.updated ||
      !(await footagePages(payload,current,locale)).some(p => p.id === page)) return []
  const releases = new Map((await liveFootage(db,current,locale,page)).map(r => [r.id,r.live.version]))
  const unchanged = new Set(rows.filter(r => releases.get(r.id) === r.live.version).map(r => r.id))
  return output.filter(entry => unchanged.has(entry.id))
}

export async function publishedFootage(payload:Payload,siteId:number,pageId:number,locale:Language):Promise<PublicFootage[]> {
  if (!positiveId(siteId) || !positiveId(pageId) || locale !== 'zh' && locale !== 'en') return []
  return projection(payload,siteId,pageId,locale).catch(() => [])
}
