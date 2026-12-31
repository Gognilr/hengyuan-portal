import type { Where } from 'payload'
import { hasAsciiControl } from '../ascii-controls'

export const photoTypes = ['image/jpeg', 'image/png', 'image/webp'] as const
export type PhotoType = typeof photoTypes[number]
const extensions = {
  'image/jpeg': /\.jpe?g$/i, 'image/png': /\.png$/i, 'image/webp': /\.webp$/i,
}

// A local-only projection can inspect provenance while building a public page.
// Never include the provenance, digest or this capability in the visitor DTO.
// Payload can be initialized by either the Node middleware or the page bundle.
// Both must present the same symbol to the installed field access callbacks.
// A string from a request (even the registry key) never equals the capability.
export const photoProjection = { photoProjection: Symbol.for('hengyuan.public.photoProjection') }
export const brandProjection = { brandProjection: Symbol.for('hengyuan.public.brandProjection') }
export const photoManagement = { photoManagement: Symbol.for('hengyuan.studio.photoManagement') }

export type PhotoRecord = {
  site?: unknown; purpose?: unknown; visibility?: unknown; category?: unknown; mimeType?: unknown
  brandBackground?: unknown
  source?: unknown; license?: unknown; authorized?: unknown; expiresAt?: unknown; revision?: unknown
  fileDigest?: unknown
}

export function validPhotoText(text: unknown, max = 300): text is string {
  return typeof text === 'string' && !hasAsciiControl(text) && !/[\u2028-\u202e\u2066-\u2069\uD800-\uDFFF]/u.test(text) &&
    text.length <= max && text.replace(/[\s\u200b-\u200f\ufeff]/gu, '').length > 0
}

export function photoFileType(name: unknown, type: unknown) {
  const mime = photoTypes.find(t => type === t)
  if (mime && typeof name === 'string' && name.length <= 255 && name === name.trim() &&
      !name.startsWith('.') && !hasAsciiControl(name) && !/[/\\%?#:<>|*\u202a-\u202e\u2066-\u2069\uD800-\uDFFF]/u.test(name) &&
      extensions[mime].test(name)) return mime
}

export function isoExpiry(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
}

export function photoStatus(file: PhotoRecord, now = Date.now()) {
  if (!validPhotoText(file.source) || !validPhotoText(file.license)) return 'unlicensed'
  if (file.visibility !== 'public' || file.authorized !== true) return 'revoked'
  if (file.expiresAt !== null && (!isoExpiry(file.expiresAt) || Date.parse(file.expiresAt) <= now)) return 'expired'
  if (typeof file.fileDigest !== 'string' || !/^[a-f0-9]{64}$/.test(file.fileDigest)) return 'unlicensed'
  return 'active'
}

// Apply expiry at read time. This also protects previously issued static URLs.
export function permittedPhotos(): Where {
  return { and: [
    { category: { equals: 'photo' } }, { mimeType: { in: [...photoTypes] } },
    { visibility: { equals: 'public' } }, { purpose: { equals: 'editorial' } },
    { authorized: { equals: true } }, { revision: { greater_than_equal: 1 } },
    ...['source','license','fileDigest'].map((field): Where => ({
      [field]: { exists: true, not_equals: '' },
    })),
    { or: [{ expiresAt: { exists: false } }, { expiresAt: { greater_than: new Date().toISOString() } }] },
  ] }
}

/** A global asset or brand logo cannot confer a site's photo usage rights. */
export function editorialImage<T extends PhotoRecord>(file: T, siteId?: string): file is T & {
  source: string; license: string; revision: number; expiresAt: string | null; fileDigest: string
} {
  return typeof file.site === 'number' && Number.isSafeInteger(file.site) && file.site > 0 &&
    String(file.site) === siteId && file.purpose === 'editorial' && file.category === 'photo' &&
    photoTypes.some(m => m === file.mimeType) && typeof file.revision === 'number' &&
    Number.isSafeInteger(file.revision) && file.revision > 0 && photoStatus(file) === 'active'
}
