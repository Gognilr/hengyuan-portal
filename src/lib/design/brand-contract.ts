import { brandAssets, type BrandKey } from './brand-assets'

export const brandKeys = Object.keys(brandAssets) as BrandKey[]
export const isBrandKey = (key: unknown): key is BrandKey => typeof key === 'string' && Object.hasOwn(brandAssets, key)

// A site may use an explicitly assigned original. QY-12's exact versioned cover
// is a pre-bound design package only where there is no later assignment or transfer.
export function assignedBrand(pack: unknown, cover: unknown) {
  return pack == null ? brandKeys.find(key => brandAssets[key].cover === cover) :
    isBrandKey(pack) ? pack : undefined
}
export type BrandIdentity = { header: string; footer: string }
export type BrandMark = {
  src: string; width?: number; height?: number
  background: 'light' | 'dark'; combined?: boolean
}
export type BrandOption = BrandMark & {
  ref: string; label: string; source: string; license: string; version: string; expiresAt: string | null
}
export type BrandReview = {
  shortName: string; pack?: BrandKey; options: BrandOption[]; unavailable: boolean
  labels: string[]; cover?: string; copyright?: string; hasLegacyLogo: boolean
}
export type PublicBrand = { key?: BrandKey; header?: BrandMark; footer?: BrandMark }
export const textIdentity: BrandIdentity = { header: 'text', footer: 'text' }

export function isBrandIdentity(value: unknown): value is BrandIdentity {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2) return false
  const row = value as BrandIdentity
  return [row.header, row.footer].every(ref => typeof ref === 'string' &&
    /^(?:text|[1-9]\d*:\d+:(?:asset:[a-z]+:[a-zA-Z0-9_-]+:[a-f0-9]{64}|image:[1-9]\d*:[1-9]\d*):(?:dark|light))$/.test(ref))
}

export function isBrandReview(value: unknown): value is BrandReview {
  if (!value || typeof value !== 'object') return false
  const row = value as BrandReview
  return typeof row.shortName === 'string' && (row.pack === undefined || isBrandKey(row.pack)) &&
    typeof row.unavailable === 'boolean' && typeof row.hasLegacyLogo === 'boolean' &&
    (row.cover === undefined || (row.pack && row.cover === brandAssets[row.pack].cover) === true) &&
    (row.copyright === undefined || typeof row.copyright === 'string') &&
    Array.isArray(row.labels) && row.labels.every(label => typeof label === 'string') &&
    Array.isArray(row.options) && row.options.every(item => item && typeof item.ref === 'string' &&
      isBrandIdentity({ header:item.ref, footer:'text' }) && typeof item.label === 'string' &&
      typeof item.source === 'string' && typeof item.license === 'string' &&
      typeof item.version === 'string' && typeof item.src === 'string' &&
      (item.expiresAt === null || typeof item.expiresAt === 'string') &&
      (item.background === 'light' || item.background === 'dark') &&
      (row.pack && item.src === brandAssets[row.pack].src || /^\/api\/media\/file\/[a-zA-Z0-9_.%-]+$/.test(item.src)))
}
