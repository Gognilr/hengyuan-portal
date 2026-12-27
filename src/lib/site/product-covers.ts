import type { Payload, PayloadRequest } from 'payload'
import { positiveId } from '../../access/policy'
import { validPhotoText } from '../builder/editorial-image'
import { publicImages } from '../builder/footage-public'
import { readSiteImageMap, type SiteImageChoice } from '../builder/media-picker'
import { hasVisiblePublicationText } from '../builder/publication-language'
import type { Locale, PortalImage } from '../design/public-model'
import { record } from '../design/text'
import { relId } from '../trust/records'
import { e9Id } from './applications'

type Cover = {
  id: number; site: unknown; image?: unknown; imageRevision?: number | null
  focalX?: number | null; focalY?: number | null
  mobileFocalX?: number | null; mobileFocalY?: number | null
}

function focal(value: unknown) {
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : undefined
}

/** Call after filtering and limiting the authorized product rows. A populated
 * relation supplies only an ID. Always check the current file and locale. */
export async function productCovers(payload: Payload, siteId: number, lang: Locale, rows: readonly Cover[],
  preview?: { req: PayloadRequest; media: Map<number, SiteImageChoice> }) {
  const covers = new Map<number, PortalImage>()
  if (!positiveId(siteId)) return covers
  const wanted = rows.flatMap(row => {
    const id = e9Id(relId(row.image))
    const owner = record(row.image)?.site
    if (!id || !positiveId(row.id) || e9Id(relId(row.site)) !== siteId ||
        (owner != null && e9Id(relId(owner)) !== siteId) ||
        (row.imageRevision != null && !positiveId(row.imageRevision))) return []
    return [{ row, id }]
  })
  if (!wanted.length) return covers
  const ids = [...new Set(wanted.map(item => item.id))]
  const images = preview ? await readSiteImageMap(preview.req, String(siteId), lang, ids)
    : await publicImages(payload, siteId, lang, ids)
  for (const { row, id } of wanted) {
    const image = images.get(id)
    // Older bindings have no revision. They still require a current licence.
    if (!image || (row.imageRevision != null && row.imageRevision !== image.revision) ||
        (image.expiresAt && Date.parse(image.expiresAt) <= Date.now()) ||
        !hasVisiblePublicationText(image.alt) || !validPhotoText(image.alt, 160)) continue
    const phoneX = focal(row.mobileFocalX), phoneY = focal(row.mobileFocalY)
    covers.set(row.id, {
      src: image.src, alt: image.alt, width: image.width, height: image.height,
      focalX: focal(row.focalX), focalY: focal(row.focalY),
      ...(phoneX != null || phoneY != null ? { phone: { focalX: phoneX, focalY: phoneY } } : {}),
    })
    preview?.media.set(id, image)
  }
  return covers
}
