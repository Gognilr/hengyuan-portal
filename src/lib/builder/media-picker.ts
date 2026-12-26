import { constants } from 'node:fs'
import { access, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import type { PayloadRequest } from 'payload'
import { privateMediaDir } from '../../access/mediaStorage'
import { can, hasAction, siteIds } from '../../access/policy'
import { documentById, fail, record, scoped, type Language } from './command-utils'
import { editorialImage } from './editorial-image'

const mimeTypes = ['image/jpeg','image/png','image/webp'] as const
type MimeType = typeof mimeTypes[number]
const categories = ['photo','brand'] as const
type Category = typeof categories[number]
const extension: Record<MimeType, RegExp> = {
  'image/jpeg': /\.jpe?g$/i, 'image/png': /\.png$/i, 'image/webp': /\.webp$/i,
}
const limit = 20
const maxPage = 10_000

export function mediaPickerPage(value: unknown) {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,4}$/.test(value) ||
      String(Number(value)) !== value || Number(value) > maxPage) fail('FORMAT')
  return Number(value)
}

type FileRow = Readonly<{
  id?: unknown; site?: unknown; visibility?: unknown; purpose?: unknown; category?: unknown
  filename?: unknown; mimeType?: unknown; alt?: unknown; filesize?: unknown; width?: unknown; height?: unknown
}>

export type SiteImageChoice = Readonly<{
  id: number
  owner: { kind: 'site'; siteId: string }
  usage: 'editorial'
  mimeType: MimeType
  category: Category
  label: string
  alt: string
  src: string
  width?: number
  height?: number
}>

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1
}

/** Stage 1: select and project the minimum from an access-filtered Media row.
 * This is neither a new licence grant nor a licence audit. Unassigned or shared
 * records are deliberately out of scope even if another feature may read them. */
export function siteImageCandidate(file: FileRow, siteId: string, lang: Language) {
  if (!positive(file.id) || !positive(file.site) || String(file.site) !== siteId ||
      !editorialImage(file, siteId) || !positive(file.filesize)) return
  const mimeType = mimeTypes.find(m => m === file.mimeType)
  const category = categories.find(c => c === file.category)
  const { filename } = file
  if (!mimeType || !category || typeof filename !== 'string' || !filename || filename.length > 255 ||
      filename !== filename.trim() || /[/\\%?#:<>|*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(filename) ||
      !extension[mimeType].test(filename) || /[\uD800-\uDFFF]/u.test(filename)) return
  const alt = typeof file.alt === 'string' ? file.alt.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0,160) : ''
  const choice: SiteImageChoice = {
    id: file.id, owner:{kind:'site',siteId}, usage:'editorial', mimeType, category,
    alt, label:alt || (lang === 'en' ? 'Site image #' : '本站图片 #') + file.id,
    src:'/api/media/file/' + encodeURIComponent(filename),
    ...(positive(file.width) && positive(file.height) ? {width:file.width,height:file.height} : {}),
  }
  return { choice, filename, size: file.filesize }
}

type Candidate = NonNullable<ReturnType<typeof siteImageCandidate>>
type FileInfo = { isFile(): boolean; isSymbolicLink(): boolean; size: number }
const nativeFileCheck = { stat:lstat, read:(path: string) => access(path,constants.R_OK) }

/** Stage 2: a stale DB row, missing file, directory or symlink is not selectable.
 * Do not read content bytes or serve them from this endpoint. File requests still
 * pass Payload's media ACL, and changes revalidate the saved Media relationship. */
export async function availableSiteImage(
  root: string,
  candidate: Candidate,
  fs: { stat(path: string): Promise<FileInfo>; read(path: string): Promise<void> } = nativeFileCheck,
) {
  try {
    const path = join(root,candidate.filename)
    const info = await fs.stat(path)
    if (!info.isFile() || info.isSymbolicLink() || info.size !== candidate.size) return
    await fs.read(path)
    return candidate.choice
  } catch (e) {
    if (e && typeof e === 'object' && 'code' in e &&
      (e.code === 'ENOENT' || e.code === 'ENOTDIR' || e.code === 'EACCES' || e.code === 'EPERM')) return
    throw e
  }
}

/** Caller already checked the live session and bound actor before dispatch.
 * Repeat normal site grant and Payload media permissions in the same txn. */
export async function readSiteImages(req: PayloadRequest, siteId: string, locale: Language, page: number) {
  if (!siteIds(req.user).includes(+siteId)) fail('NOT_FOUND')
  if (!hasAction(req.user, 'edit', siteId, 'pages') || !can(req.user, 'read', siteId, 'media')) fail('DENIED')
  const site = await documentById(req,'site',siteId)
  if (locale === 'en' && record(site.enabledModules).bilingual !== true) fail('NOT_FOUND')
  const result = await req.payload.find({ ...scoped(req,locale), collection:'media', page, limit,
    sort:'id', select:{ id:true, site:true, visibility:true, purpose:true, category:true, filename:true,
      mimeType:true, alt:true, filesize:true, width:true, height:true },
    where:{ and:[
      { site:{equals:+siteId} }, { visibility:{equals:'public'} }, { purpose:{equals:'editorial'} },
      { category:{in:[...categories]} }, { mimeType:{in:[...mimeTypes]} },
    ] },
  })
  const candidates = result.docs.flatMap(row => {
    const candidate = siteImageCandidate(row,siteId,locale)
    return candidate ? [candidate] : []
  })
  let images: SiteImageChoice[] = []
  if (candidates.length) {
    const root = privateMediaDir()
    const available = await Promise.all(candidates.map(candidate => availableSiteImage(root,candidate)))
    images = available.filter((item): item is SiteImageChoice => !!item)
  }
  // Skip unavailable rows without exposing their details/counts. Even an empty
  // page can have a next page. Never cache or scan the entire file library.
  const nextPage = result.hasNextPage && result.nextPage === page + 1 && page < maxPage ? result.nextPage : null
  return { siteId,locale,page,nextPage,images }
}
