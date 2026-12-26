import type { Payload, PayloadRequest } from 'payload'
import type { Locale, PortalImage } from '../design/public-model'
import { validPhotoText } from '../builder/editorial-image'
import { publicImages } from '../builder/footage-public'
import { readSiteImageMap, type SiteImageChoice } from '../builder/media-picker'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { relId } from '../trust/records'

type Cover = { id:number; coverImage?:unknown; coverRevision?:number|null }

/** Only resolve images for the page of news actually displayed. No file path,
 * site masthead or unrelated image substitutes for a missing cover. */
export async function newsCovers(payload:Payload,siteId:number,lang:Locale,rows:readonly Cover[],
  preview?:{req:PayloadRequest;media:Map<number,SiteImageChoice>}) {
  const covers = new Map<number,PortalImage>()
  const ids = [...new Set(rows.map(row => Number(relId(row.coverImage)))
    .filter(id => Number.isSafeInteger(id) && id > 0))]
  if (!ids.length) return covers
  const images = preview ? await readSiteImageMap(preview.req,String(siteId),lang,ids)
    : await publicImages(payload,siteId,lang,ids)
  for (const row of rows) {
    const image = images.get(Number(relId(row.coverImage)))
    if (!image || (row.coverRevision != null && image.revision !== row.coverRevision) ||
        (image.expiresAt && Date.parse(image.expiresAt) <= Date.now()) ||
        !hasVisiblePublicationText(image.alt) || !validPhotoText(image.alt,160)) continue
    preview?.media.set(image.id,image)
    covers.set(row.id,{src:image.src,alt:image.alt,width:image.width,height:image.height})
  }
  return covers
}
