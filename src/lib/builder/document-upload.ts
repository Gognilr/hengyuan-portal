import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { privateMediaDir } from '../../access/mediaStorage'
import { can } from '../../access/policy'
import { registeredPdf } from '../trust/document-read'
import { documentById, fail, id, key, positive, record, signature, type Obj, type Reply } from './command-utils'
import { validPhotoText } from './editorial-image'
import { appendEvent, beginRequest, completeRequest, database, firstRow } from './store'

export const maxDocumentBytes = 32 * 1024 * 1024
const pending = new WeakMap<PayloadRequest,{ path:string; filename:string }>()

// Only clean up a file known to have no committed owner after the enclosing
// transaction has settled. Never unlink on an ambiguous commit.
export async function discardUncommittedDocument(req:PayloadRequest) {
  const entry = pending.get(req)
  if (!entry || req.transactionID) return
  pending.delete(req)
  try {
    const owner = await firstRow(await database(req,true),sql`SELECT id FROM media WHERE filename=${entry.filename} LIMIT 1`)
    if (!owner) await unlink(entry.path)
  } catch { req.payload.logger.warn('DOCUMENT_CLEANUP_DEFERRED') }
}

export function replayDocumentUpload(req:PayloadRequest, siteId:unknown, stored:Obj) {
  const receipt = record(stored.receipt)
  const site = id(receipt.siteId)
  if (site !== siteId || stored.kind !== 'document-upload') fail('NOT_FOUND')
  if (!can(req.user,'upload',site,'media')) fail('DENIED')
  return { siteId:site,mediaId:positive(receipt.mediaId) }
}

export async function uploadDocument(req:PayloadRequest, siteId:string, form:FormData):Promise<Reply> {
  if (!req.user || !can(req.user,'upload',siteId,'media')) fail('DENIED')
  await documentById(req,'site',siteId)
  if ([...form.keys()].length !== 3 || ['file','requestId','alt'].some(k => form.getAll(k).length !== 1)) fail('FORMAT')
  const actorId = req.user.id, requestId = key(form.get('requestId'))
  const file = form.get('file'), alt = form.get('alt')
  if (!validPhotoText(alt,160)) fail('INVALID_PLAN','/alt','请填写原件说明。')
  if (!file || typeof file === 'string' || !file.name.toLowerCase().endsWith('.pdf') ||
      file.type !== 'application/pdf' || file.size < 5 || file.size > maxDocumentBytes) {
    fail('INVALID_PLAN','/file','请选择 32 MiB 以内的 PDF 原件。')
  }
  const bytes = Buffer.from(await file.arrayBuffer())
  if (!bytes.subarray(0,5).equals(Buffer.from('%PDF-')) || !bytes.subarray(-1024).includes('%%EOF')) {
    fail('INVALID_PLAN','/file','未识别到完整的 PDF，请核对原件。')
  }
  const digest = createHash('sha256').update(bytes).digest('hex')
  const operation = 'sites/'+siteId+'/documents/upload'
  const claim = await beginRequest(req,{ actorId,requestId,operation,inputHash:signature(operation,{alt,digest,name:file.name}) })
  if (claim.state === 'conflict') fail('KEY_REUSED')
  if (claim.state === 'ready') return { status:200,body:replayDocumentUpload(req,siteId,record(claim.result)) }
  if (claim.state === 'pending') return { status:202,body:{state:'pending',requestId} }
  const dir = privateMediaDir()
  await mkdir(dir,{recursive:true})
  const filename = randomUUID()+'.pdf', path = join(dir,filename)
  const handle = await open(path,'wx',0o600)
  pending.set(req,{ path,filename })
  try {
    await handle.writeFile(bytes)
    await handle.sync()
  } finally { await handle.close() }
  const db = await database(req)
  const media = await firstRow<{id:number}>(db,sql`INSERT INTO media
    (site_id,purpose,visibility,category,mime_type,filename,filesize,file_digest,authorized,revision)
    VALUES (${+siteId},'editorial','private','document','application/pdf',${filename},${bytes.length},${digest},0,1)
    RETURNING id`)
  if (!media?.id) fail('RETRY_LATER')
  await db.run(sql`INSERT INTO media_locales (_parent_id,_locale,alt) VALUES (${media.id},'zh',${alt.trim()})`)
  if ((await registeredPdf(req,+siteId,media.id))?.digest !== digest) fail('RETRY_LATER')
  const receipt = { siteId,mediaId:media.id }
  await appendEvent(req,{actorId,siteId,requestId,action:'document-upload',objectKind:'media',objectId:media.id,
    fromRev:null,toRev:1,outcome:'success'})
  await completeRequest(req,{actorId,siteId,requestId,result:{kind:'document-upload',receipt}})
  if (!can(req.user,'upload',siteId,'media')) fail('DENIED')
  return { status:200,body:receipt }
}
