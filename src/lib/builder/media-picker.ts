import { constants, createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { access, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest, Where } from 'payload'
import { privateMediaDir } from '../../access/mediaStorage'
import { can, hasAction } from '../../access/policy'
import { spaceAsciiControls } from '../ascii-controls'
import { studioSites } from '../site/context'
import { documentById, fail, record, scoped, type Language } from './command-utils'
import { database } from './store'
import { channelFlags } from './channel-access'
import {
  editorialImage, isoExpiry, permittedPhotos, photoFileType, photoManagement, photoStatus, photoTypes, validPhotoText,
  type PhotoRecord, type PhotoType,
} from './editorial-image'

export const siteImageSelect = {
  id: true, site: true, visibility: true, purpose: true, category: true, filename: true,
  mimeType: true, alt: true, filesize: true, width: true, height: true, source: true, license: true,
  expiresAt: true, authorized: true, revision: true, fileDigest: true, brandBackground: true,
} as const
const limit = 20
const maxPage = 10_000

export function mediaPickerPage(value: unknown) {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,4}$/.test(value) ||
      String(Number(value)) !== value || Number(value) > maxPage) fail('FORMAT')
  return Number(value)
}

type FileRow = Readonly<PhotoRecord & {
  id?: unknown; filename?: unknown; alt?: unknown; filesize?: unknown; width?: unknown; height?: unknown
}>

type ImageDetails = Readonly<{
  id: number
  label: string
  alt: string
  source: string
  license: string
  expiresAt: string | null
  revision: number
  brandBackground?: 'light' | 'dark'
}>

export type ManagedSiteImage = ImageDetails & Readonly<{
  status: ReturnType<typeof photoStatus> | 'missing'
}>

export type SiteImageChoice = ImageDetails & Readonly<{
  owner: { kind: 'site'; siteId: string }
  usage: 'editorial'
  mimeType: PhotoType
  category: 'photo'
  src: string
  width?: number
  height?: number
}>

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1
}

function details(file: FileRow, siteId: string, lang: Language): ImageDetails | undefined {
  if (!positive(file.id) || !positive(file.revision) || !positive(file.site) || String(file.site) !== siteId ||
      file.purpose !== 'editorial' || file.category !== 'photo' || !photoTypes.some(m => m === file.mimeType)) return
  const alt = typeof file.alt === 'string' ? spaceAsciiControls(file.alt).trim().slice(0,160) : ''
  return {
    id: file.id, alt, label: alt || (lang === 'en' ? 'Site image #' : '本站图片 #') + file.id,
    source: typeof file.source === 'string' ? file.source : '',
    license: typeof file.license === 'string' ? file.license : '',
    expiresAt: isoExpiry(file.expiresAt) ? file.expiresAt : null, revision: file.revision,
    ...(file.brandBackground === 'light' || file.brandBackground === 'dark'
      ? { brandBackground: file.brandBackground } : {}),
  }
}

/** Only a site-owned, authorized original may yield a URL. */
export function siteImageCandidate(file: FileRow, siteId: string, lang: Language) {
  const meta = details(file,siteId,lang)
  const { filename } = file
  const mimeType = photoFileType(filename,file.mimeType)
  if (!meta || !mimeType || typeof filename !== 'string' || !positive(file.filesize) || !editorialImage(file,siteId)) return
  const choice: SiteImageChoice = {
    ...meta, owner:{kind:'site',siteId}, usage:'editorial', mimeType, category:'photo',
    src:'/api/media/file/' + encodeURIComponent(filename),
    ...(positive(file.width) && positive(file.height) ? {width:file.width,height:file.height} : {}),
  }
  return { choice, filename, size: file.filesize, digest: file.fileDigest }
}

type Candidate = NonNullable<ReturnType<typeof siteImageCandidate>>
type FileInfo = { isFile(): boolean; isSymbolicLink(): boolean; size: number }
export async function originalDigest(path: string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}
const nativeFileCheck = { stat:lstat, read:(path: string) => access(path,constants.R_OK), digest: originalDigest }

/** Fail closed for an unreadable or substituted file, even at the same size. */
export async function availableSiteImage(
  root: string,
  candidate: Candidate,
  fs: { stat(path: string): Promise<FileInfo>; read(path: string): Promise<void>; digest?(path: string): Promise<string> } = nativeFileCheck,
) {
  try {
    const path = join(root,candidate.filename)
    const info = await fs.stat(path)
    if (!info.isFile() || info.isSymbolicLink() || info.size !== candidate.size) return
    await fs.read(path)
    if (await (fs.digest ?? originalDigest)(path) !== candidate.digest ||
        (candidate.choice.expiresAt && Date.parse(candidate.choice.expiresAt) <= Date.now())) return
    return candidate.choice
  } catch (e) {
    if (e && typeof e === 'object' && 'code' in e &&
        ['ENOENT','ENOTDIR','EACCES','EPERM','ELOOP','ENAMETOOLONG','EBUSY'].includes(String(e.code))) return
    // Storage I/O failure cannot establish that an individual photo is missing.
    throw e
  }
}

async function project(file: FileRow, siteId: string, locale: Language) {
  const candidate = siteImageCandidate(file,siteId,locale)
  if (candidate) return availableSiteImage(privateMediaDir(), candidate)
}

/** Page reads and publish checks share the exact same eligibility rules.
 * The caller checks page permissions; this lookup preserves the Media ACL. */
export async function readSiteImageMap(
  req: PayloadRequest, siteId: string, locale: Language, mediaIds: Iterable<number>,
) {
  const images = new Map<number,SiteImageChoice>()
  const ids = [...new Set(mediaIds)].filter(n => positive(n) && can(req.user,'read',siteId,'media',n))
  for (let i = 0; i < ids.length; i += limit) {
    const group = ids.slice(i,i+limit)
    const { docs } = await req.payload.find({ ...scoped(req,locale), collection:'media',
      select:siteImageSelect, limit:group.length, where:{ and:[
        { id:{in:group} }, { site:{equals:+siteId} }, permittedPhotos(),
      ] },
    })
    const choices = await Promise.all(docs.map(row => project(row,siteId,locale)))
    for (const choice of choices) if (choice && group.includes(choice.id)) images.set(choice.id, choice)
  }
  const now = Date.now()
  for (const [id,image] of images) if (image.expiresAt && Date.parse(image.expiresAt) <= now) images.delete(id)
  return images
}

export async function readSiteImage(req: PayloadRequest, siteId: string, locale: Language, mediaId: number) {
  return (await readSiteImageMap(req,siteId,locale,[mediaId])).get(mediaId)
}

/** Internal comparison only. Never return these rows, IDs or the map to the
 * browser. A previously licensed photo keeps its clock after withdrawal. */
export async function readImageRevisions(req: PayloadRequest, siteId: string, mediaIds: Iterable<number>) {
  const revisions = new Map<number,number>()
  const ids = [...new Set(mediaIds)].filter(n => positive(n) && can(req.user,'read',siteId,'media',n))
  if (!ids.length) return revisions
  const db = await database(req)
  for (let i = 0; i < ids.length; i += 500) {
    const group = ids.slice(i,i+500)
    const rows = await db.all<{ id:number; revision:number }>(sql`
      SELECT id,revision FROM media
      WHERE site_id=${+siteId} AND purpose='editorial' AND category='photo'
        AND mime_type IN ('image/jpeg','image/png','image/webp')
        AND (visibility='public' OR (authorized=0 AND visibility='private' AND length(file_digest)=64))
        AND id IN (${sql.join(group.map(n => sql`${n}`),sql`,`)})
        AND NOT EXISTS (SELECT 1 FROM inquiries WHERE attachment_id=media.id)`)
    for (const row of rows) {
      if (!positive(row.revision)) fail('STALE')
      revisions.set(row.id,row.revision)
    }
  }
  return revisions
}

export async function readSiteImages(req: PayloadRequest, siteId: string, locale: Language, page: number, query?: unknown) {
  if (!studioSites(req.user).includes(+siteId)) fail('NOT_FOUND')
  const manage = can(req.user,'upload',siteId,'media')
  if (!manage) {
    const allowed = hasAction(req.user,'edit',siteId,'pages') || hasAction(req.user,'edit',siteId,'footage') ||
        (hasAction(req.user,'edit',siteId,'delivery') && hasAction(req.user,'edit',siteId,'products')) ||
        (hasAction(req.user,'edit',siteId,'technical') && hasAction(req.user,'edit',siteId,'products')) ||
      can(req.user,'configure',siteId,'sites',siteId) ||
      can(req.user,'edit',siteId,'accounts') && (await channelFlags(req,[+siteId])).get(+siteId)?.accounts
    if (!allowed || !can(req.user,'read',siteId,'media')) fail('DENIED')
  }
  const site = await documentById(req,'site',siteId)
  if (locale === 'en' && record(site.enabledModules).bilingual !== true) fail('NOT_FOUND')
  const search: Where[] = []
  if (query !== undefined) {
    if (!validPhotoText(query,80) || query !== query.trim()) fail('FORMAT')
    const number = /^#?[1-9]\d{0,15}$/.test(query) ? Number(query.replace(/^#/,'')) : undefined
    const or: Where[] = [{alt:{contains:query}},{source:{contains:query}}]
    if (positive(number)) or.push({id:{equals:number}})
    // An upload receipt uses #id. A busy library can have more than a
    // page of newer files (or text matches) before the picker reopens.
    search.push(positive(number) && query.startsWith('#') ? { id: { equals: number } } : { or })
  }
  const result = await req.payload.find({ ...scoped(req,locale), collection:'media', page, limit,
    sort:'-id', select:siteImageSelect, ...(manage && { context:photoManagement }),
    where:{ and:[
      { site:{equals:+siteId} }, { purpose:{equals:'editorial'} },
      { category:{equals:'photo'} }, { mimeType:{in:[...photoTypes]} },
      ...(!manage ? [permittedPhotos()] : []), ...search,
    ] },
  })
  const choices = await Promise.all(result.docs.map(row => project(row,siteId,locale)))
  const now = Date.now()
  const images = choices.filter((item): item is SiteImageChoice =>
    !!item && (!item.expiresAt || Date.parse(item.expiresAt) > now))
  const managed = manage ? result.docs.flatMap((row,i): ManagedSiteImage[] => {
    const meta = details(row,siteId,locale)
    if (!meta || !can(req.user,'upload',siteId,'media',meta.id)) return []
    const status = photoStatus(row,now)
    return [{ ...meta, status: status === 'active' && !choices[i] ? 'missing' : status }]
  }) : undefined
  // Skip unavailable rows without exposing their details/counts. Even an empty
  // page can have a next page. Never cache or scan the entire file library.
  const nextPage = result.hasNextPage && result.nextPage === page + 1 && page < maxPage ? result.nextPage : null
  return { siteId,locale,page,nextPage,images,...(managed && { managed }) }
}
