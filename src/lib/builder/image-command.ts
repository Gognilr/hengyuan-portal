import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import sharp from 'sharp'
import { privateMediaDir } from '../../access/mediaStorage'
import { can, siteIds } from '../../access/policy'
import { documentById, fail, fields, id, key, language, positive, record, scoped, signature,
  type Language, type Obj, type Reply } from './command-utils'
import { isoExpiry, photoFileType, photoManagement, photoTypes, validPhotoText, type PhotoType } from './editorial-image'
import { readSiteImage, siteImageSelect } from './media-picker'
import { appendEvent, beginRequest, completeRequest, database, firstRow } from './store'

export const maxPhotoBytes = 10 * 1024 * 1024
const extensions = { 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp' }
type Rights = { source:string; license:string; expiresAt:string | null; authorized:boolean
  brandBackground?: 'light' | 'dark' | null }
type Upload = { data:Buffer; mime:PhotoType; digest:string; name:string; alt:string }
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')

function invalidFile(): never {
  fail('INVALID_PLAN','/file','请选择 10 MiB 以内的静态 JPEG、PNG 或 WebP 原图。')
}

function text(value: unknown, field: string, required = true, max = 300) {
  if (!required && value === '') return ''
  if (!validPhotoText(value,max)) fail('INVALID_PLAN','/'+field,'请填写有效的单行说明。')
  return value.trim()
}

function rights(body: Obj): Rights {
  const { authorized, expiresAt, brandBackground } = body
  if (brandBackground != null && brandBackground !== 'light' && brandBackground !== 'dark') fail('FORMAT')
  if (typeof authorized !== 'boolean' || (expiresAt !== null && !isoExpiry(expiresAt))) fail('FORMAT')
  return { source:text(body.source,'source',authorized), license:text(body.license,'license',authorized),
    expiresAt, authorized, ...(brandBackground !== undefined && { brandBackground }) }
}

function requireCurrent(input: Rights) {
  if (input.authorized && input.expiresAt && Date.parse(input.expiresAt) <= Date.now()) {
    fail('INVALID_PLAN','/expiresAt','授权已失效，请核对最新有效期。')
  }
}

function requireUpload(req: PayloadRequest, siteId: string, mediaId?: number) {
  if (!siteIds(req.user).includes(+siteId)) fail('NOT_FOUND')
  if (!can(req.user,'upload',siteId,'media',mediaId)) fail('DENIED')
}

export function replayImage(req: PayloadRequest, siteId: unknown, stored: Obj): Obj {
  const receipt = record(stored.receipt)
  const site = id(receipt.siteId)
  if (site !== siteId || stored.kind !== 'image') fail('NOT_FOUND')
  const mediaId = positive(receipt.mediaId)
  requireUpload(req,site,mediaId)
  return { siteId:site, mediaId, revision:positive(receipt.revision) }
}

async function uploadFields(input: FormData) {
  const names = ['requestId','locale','source','license','expiresAt','alt','file']
  if (input.has('brandBackground')) names.push('brandBackground')
  if ([...input.keys()].length !== names.length || names.some(name => input.getAll(name).length !== 1)) fail('FORMAT')
  const file = input.get('file')
  if (!file || typeof file === 'string' || file.size > maxPhotoBytes || !file.size) invalidFile()
  const mime = photoFileType(file.name,file.type)
  if (!mime) invalidFile()
  const data = Buffer.from(await file.arrayBuffer())
  const upload: Upload = { data, mime, digest:digest(data), name:file.name, alt:text(input.get('alt'),'alt',true,160) }
  const expiry = input.get('expiresAt')
  return { requestId:key(input.get('requestId')), locale:language(input.get('locale')), upload,
    rights: rights({ source:input.get('source'), license:input.get('license'),
      ...(input.has('brandBackground') && { brandBackground:input.get('brandBackground') }),
      expiresAt:expiry === '' ? null : expiry, authorized:true }) }
}

function changeFields(input: unknown) {
  const body = fields(input,['requestId','locale','mediaId','revision','source','license','authorized','expiresAt','alt','brandBackground'])
  if (body.alt != null && body.authorized !== true) fail('FORMAT')
  return { requestId:key(body.requestId), locale:language(body.locale), mediaId:positive(body.mediaId),
    revision:positive(body.revision), rights:rights(body),
    ...(Object.hasOwn(body,'alt') && { alt:text(body.alt,'alt',true,160) }) }
}

// Decode only for validation. In particular, never pass WebP through an upload
// transformer, which can recompress it even without configured size variants.
async function validateOriginal(data: Buffer, mime: PhotoType) {
  const magic = mime === 'image/png' ? data.subarray(0,8).toString('hex') === '89504e470d0a1a0a'
    : mime === 'image/jpeg' ? data.subarray(0,3).toString('hex') === 'ffd8ff'
    : data.toString('latin1',0,4) === 'RIFF' && data.toString('latin1',8,12) === 'WEBP'
  if (!magic) invalidFile()
  try {
    const image = sharp(data,{ failOn:'warning', limitInputPixels:50_000_000 })
    const info = await image.metadata()
    if (!info.width || !info.height || info.format !== mime.slice(6) ||
        (info.pages ?? 1) !== 1 || (mime === 'image/png' && animatedPng(data))) invalidFile()
    await image.resize(1,1).toBuffer()
    return { width:info.width, height:info.height }
  } catch { invalidFile() }
}

function animatedPng(data: Buffer) {
  for (let start = 8; start + 12 <= data.length; start += data.readUInt32BE(start) + 12) {
    const tag = data.toString('latin1',start + 4,start + 8)
    if (tag === 'acTL') return true
    if (tag === 'IDAT') break
  }
  return false
}

// Cleanup runs only after the outer transaction has settled. A lost reply or a
// failed post-commit receipt check must never unlink a committed original.
const staged = new WeakMap<PayloadRequest, { name:string; path:string }>()
export async function discardUncommittedPhoto(req: PayloadRequest) {
  const entry = staged.get(req)
  if (!entry || req.transactionID) return
  staged.delete(req)
  try {
    const committed = await firstRow(await database(req,true),
      sql`SELECT id FROM media WHERE filename=${entry.name} LIMIT 1`)
    if (!committed) await unlink(entry.path)
  } catch {
    req.payload.logger.warn('BUILDER_PHOTO_CLEANUP_DEFERRED')
  }
}

async function createPhoto(req: PayloadRequest, siteId: string, locale: Language, upload: Upload, input: Rights) {
  const { width, height } = await validateOriginal(upload.data,upload.mime)
  const root = privateMediaDir()
  await mkdir(root,{recursive:true})
  const name = randomUUID() + '.' + extensions[upload.mime]
  const path = join(root,name)
  const file = await open(path,'wx',0o600)
  staged.set(req,{name,path})
  try {
    await file.writeFile(upload.data)
    await file.sync()
  } finally { await file.close() }
  const db = await database(req)
  const inserted = await firstRow<{ id:number }>(db,sql`INSERT INTO media
    (site_id,visibility,purpose,category,source,license,authorized,expires_at,revision,
     filename,mime_type,filesize,width,height,file_digest,brand_background)
    VALUES (${+siteId},'public','editorial','photo',${input.source},${input.license},1,${input.expiresAt},1,
      ${name},${upload.mime},${upload.data.length},${width},${height},${upload.digest},${input.brandBackground ?? null}) RETURNING id`)
  if (!inserted?.id) fail('RETRY_LATER')
  await db.run(sql`INSERT INTO media_locales (_parent_id,_locale,alt) VALUES (${inserted.id},${locale},${upload.alt})`)
  return { siteId, mediaId:inserted.id, revision:1 }
}

type Change = ReturnType<typeof changeFields>
async function changeRights(req: PayloadRequest, siteId: string, change: Change) {
  const { mediaId, revision, locale, rights:input } = change
  const { docs } = await req.payload.find({ ...scoped(req,locale), collection:'media', limit:1,
    context:photoManagement, select:siteImageSelect, where:{ and:[
      { id:{equals:mediaId} }, { site:{equals:+siteId} }, { purpose:{equals:'editorial'} },
      { category:{equals:'photo'} }, { mimeType:{in:[...photoTypes]} },
    ] },
  })
  const row = docs[0]
  if (!row || row.site !== +siteId || row.id !== mediaId || row.purpose !== 'editorial' || row.category !== 'photo') {
    fail('NOT_FOUND')
  }
  if (row.revision !== revision || !Number.isSafeInteger(revision+1)) fail('STALE','/revision','素材已更新，请重新核对。')
  let fileDigest = row.fileDigest ?? null
  if (input.authorized) {
    const mime = photoFileType(row.filename,row.mimeType)
    if (!mime || !row.filename || !row.filesize) invalidFile()
    const path = join(privateMediaDir(),row.filename)
    const info = await lstat(path).catch(() => null)
    if (!info?.isFile() || info.isSymbolicLink() || info.size !== row.filesize) {
      fail('INVALID_PLAN','/file','原件不可用，请上传新图并修复引用。')
    }
    if (!fileDigest) {
      // A legacy file is never grandfathered in by its old public flag.
      const bytes = await readFile(path)
      await validateOriginal(bytes,mime)
      fileDigest = digest(bytes)
    }
  }
  const db = await database(req)
  const updated = await firstRow<{ revision:number }>(db,sql`UPDATE media
    SET source=${input.source || row.source || null},license=${input.license || row.license || null},
      brand_background=${input.authorized ? (input.brandBackground === undefined ? row.brandBackground ?? null : input.brandBackground) : null},
      authorized=${input.authorized ? 1 : 0},visibility=${input.authorized ? 'public' : 'private'},
      expires_at=${input.expiresAt},file_digest=${fileDigest},revision=revision+1,updated_at=${new Date().toISOString()}
    WHERE id=${mediaId} AND site_id=${+siteId} AND revision=${revision}
      AND purpose='editorial' AND category='photo'
      AND NOT EXISTS (SELECT 1 FROM inquiries WHERE attachment_id=${mediaId})
    RETURNING revision`)
  if (updated?.revision !== revision + 1) fail('STALE')
  if (change.alt && change.alt !== row.alt) {
    await db.run(sql`INSERT INTO media_locales (_parent_id,_locale,alt) VALUES (${mediaId},${locale},${change.alt})
      ON CONFLICT (_locale,_parent_id) DO UPDATE SET alt=excluded.alt`)
  }
  return { siteId, mediaId, revision:updated.revision }
}

/** Dispatch only through the existing session-bound Builder transaction. */
export async function writeImage(req: PayloadRequest, siteId: string, input: unknown): Promise<Reply> {
  if (!req.user) fail('LOGIN')
  const command = input instanceof FormData ? await uploadFields(input) : changeFields(input)
  const { requestId, locale, rights:grant } = command
  requireUpload(req,siteId,'mediaId' in command ? command.mediaId : undefined)
  const site = await documentById(req,'site',siteId)
  if (locale === 'en' && record(site.enabledModules).bilingual !== true) fail('NOT_FOUND')
  const actorId = req.user.id
  const operation = 'sites/'+siteId+'/images'
  const hashInput = 'upload' in command ? { ...command, upload:{
    name:command.upload.name,mime:command.upload.mime,alt:command.upload.alt,digest:command.upload.digest,
  } } : command
  const claim = await beginRequest(req,{ actorId,requestId,operation,inputHash:signature(operation,hashInput) })
  if (claim.state === 'conflict') fail('KEY_REUSED','/requestId','请求键已用于其他操作，请重新分配。')
  if (claim.state === 'pending') return { status:202, body:{ state:'pending', requestId } }
  if (claim.state === 'ready') return { status:200, body:replayImage(req,siteId,record(claim.result)) }
  if (claim.state !== 'claimed') fail('RETRY_LATER')
  requireCurrent(grant)
  const receipt = 'upload' in command ? await createPhoto(req,siteId,locale,command.upload,grant)
    : await changeRights(req,siteId,command)
  const image = await readSiteImage(req,siteId,locale,receipt.mediaId)
  const alt = 'upload' in command ? command.upload.alt : command.alt
  if (grant.authorized ? (!image || image.revision !== receipt.revision || image.source !== grant.source ||
    image.license !== grant.license || image.expiresAt !== grant.expiresAt ||
    (grant.brandBackground !== undefined && (image.brandBackground ?? null) !== grant.brandBackground) ||
    (alt !== undefined && image.alt !== alt)) : !!image) {
    fail('INVALID_PLAN','/file','原件或授权不可用，请核对后重试。')
  }
  await appendEvent(req,{ actorId, requestId, siteId, objectKind:'media', objectId:receipt.mediaId,
    action:'upload' in command ? 'image-upload' : grant.authorized ? 'image-license' : 'image-revoke',
    fromRev:'revision' in command ? command.revision : null, toRev:receipt.revision, outcome:'success' })
  await completeRequest(req,{ actorId,requestId,siteId,result:{ kind:'image',receipt } })
  requireUpload(req,siteId,receipt.mediaId)
  requireCurrent(grant)
  return { status:'upload' in command ? 201 : 200, body:receipt }
}
