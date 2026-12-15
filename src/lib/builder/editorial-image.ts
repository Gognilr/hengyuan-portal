/**
 * P04 editorial relation checks on an access-filtered, depth-zero Media result.
 * This is NOT a license grant and must not be used to fabricate an A16 source,
 * approval or reference inventory. No site ID at creation means shared only.
 */
export function editorialImage(file: {
  site?: unknown; purpose?: unknown; visibility?: unknown; category?: unknown; mimeType?: unknown
}, siteId?: string) {
  return (file.site === null || (typeof file.site === 'number' && Number.isSafeInteger(file.site) &&
    file.site > 0 && String(file.site) === siteId)) &&
    file.visibility === 'public' && file.purpose === 'editorial' &&
    (file.category === 'photo' || file.category === 'brand') &&
    (file.mimeType === 'image/jpeg' || file.mimeType === 'image/png' || file.mimeType === 'image/webp')
}
