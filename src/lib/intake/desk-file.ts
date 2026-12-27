import { createHash, createHmac } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { join } from 'node:path'
import { sql } from '@payloadcms/db-sqlite'
import { privateMediaDir } from '../../access/mediaStorage'
import { can } from '../../access/policy'
import { privateHeaders } from '../../access/receipt'
import { hasAsciiControl } from '../ascii-controls'
import { fail } from '../builder/command-utils'
import { sessionMatches } from '../builder/session'
import { database, firstRow } from '../builder/store'
import { liveCase } from './desk-history'
import { maxApplicationBase64, maxApplicationBytes } from './contract'
import type { Desk } from './desk-read'

export type Original = {id:number; filename:string; mime:string; size:number; digest:string|null; updatedAt:string; version:number|null}
type PrivatePdf = {caseId:number; digest:string; version:number}
const extensions = new Map([['application/pdf','pdf'],['image/png','png'],['image/jpeg','jpg'],['image/webp','webp']])
export function safeOriginal(row:Original|undefined):row is Original {
  return !!row?.filename && !row.filename.startsWith('.') && !/[\\/:]/.test(row.filename) &&
    !hasAsciiControl(row.filename) && extensions.has(row.mime)
}
async function findFile({actor,req,site,queue}:Desk,id:number) {
  if (queue === 'form' || !can(actor,'receive',site,queue,id) || !can(actor,'attachment',site,queue,id)) return
  const db = await database(req,true)
  if (queue === 'career' || queue === 'supplier') {
    const relation = queue === 'supplier' ? sql`suppliers` : sql`inquiries`
    const file = await firstRow<PrivatePdf>(db,sql`SELECT c.id AS caseId,f.digest,c.version
      FROM intake_cases c JOIN intake_files f ON f.case_id=c.id
      JOIN ${relation} r ON r.id=c.record_id AND r.site_id=c.site_id
      WHERE c.site_id=${site} AND c.kind=${queue} AND c.record_id=${id} AND ${liveCase}
        AND c.form_id IS NULL AND c.notification<>'legacy' AND json_extract(c.snapshot,'$.attachments')=1
        AND json_extract(c.snapshot,'$.placement')=${queue}
        ${queue === 'career' ? sql`AND r.category='career' AND COALESCE(r.is_anonymous,0)=0` : sql``}`)
    if (file || queue === 'supplier') return file
  }
  // Only historical applications may use a pre-existing private media relation.
  const row = await firstRow<Original>(db,sql`SELECT m.id,m.filename,m.mime_type AS mime,m.filesize AS size,
    m.file_digest AS digest,m.updated_at AS updatedAt,c.version
    FROM inquiries i JOIN media m ON m.id=i.attachment_id AND m.site_id=i.site_id
    LEFT JOIN intake_cases c ON c.kind=i.category AND c.record_id=i.id
    WHERE i.id=${id} AND i.site_id=${site} AND i.category=${queue} AND COALESCE(i.is_anonymous,0)=0
      AND m.purpose=i.category AND m.visibility='private'
      AND (m.expires_at IS NULL OR julianday(m.expires_at)>julianday('now'))
      AND (c.id IS NULL OR (c.site_id=i.site_id AND c.notification='legacy' AND ${liveCase}))
      AND NOT EXISTS (SELECT 1 FROM inquiries other WHERE other.attachment_id=m.id AND other.id<>i.id)`)
  return safeOriginal(row) ? row : undefined
}

function token(desk:Desk,id:number,file:Original|PrivatePdf,expires:number) {
  return createHmac('sha256',desk.req.payload.secret).update('intake:original:v1\0')
    .update(JSON.stringify([desk.sessionScope,desk.site,desk.queue,id,file,expires])).digest('base64url')
}
export async function attachmentTicket(desk:Desk,id:number) {
  const file = await findFile(desk,id)
  if (!file) return
  const expires = Date.now()+60_000
  return {expires,token:token(desk,id,file,expires)}
}

export async function downloadAttachment(inspect:()=>Promise<Desk>,id:number,params:URLSearchParams) {
  const expires = Number(params.get('expires'))
  const verify = async () => {
    const desk = await inspect()
    const file = await findFile(desk,id)
    if (!file || !(expires>Date.now()) || !sessionMatches(token(desk,id,file,expires),params.get('token'),false)) fail('NOT_FOUND')
    return {desk,file}
  }
  const {desk,file} = await verify()
  if ('caseId' in file) {
    const db = await database(desk.req,true)
    const row = await firstRow<{content:string}>(db,sql`SELECT f.content FROM intake_files f
      JOIN intake_cases c ON c.id=f.case_id WHERE c.id=${file.caseId} AND c.version=${file.version}
      AND c.site_id=${desk.site} AND c.kind=${desk.queue} AND c.record_id=${id} AND ${liveCase}
      AND f.digest=${file.digest} AND length(f.content)<=${maxApplicationBase64}`)
    if (!row) fail('NOT_FOUND')
    const bytes = new Uint8Array(Buffer.from(row.content,'base64'))
    if (!bytes.length || bytes.length>maxApplicationBytes ||
        createHash('sha256').update(bytes).digest('hex') !== file.digest) fail('NOT_FOUND')
    await verify()
    return new Response(bytes,{headers:{...privateHeaders,'Content-Type':'application/octet-stream',
      'X-Content-Type-Options':'nosniff','Content-Disposition':'attachment; filename="attachment.pdf"'}})
  }
  return downloadOriginal(file,verify)
}

export async function downloadOriginal(file:Original,verify:()=>Promise<unknown>) {
  if (!safeOriginal(file)) fail('NOT_FOUND')
  const path = join(privateMediaDir(),file.filename)
  const info = await lstat(path)
  if (!info.isFile() || info.isSymbolicLink() || info.size !== file.size || !info.size || info.size>32*1024*1024) fail('NOT_FOUND')
  const handle = await open(path,constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.ino !== info.ino || stat.dev !== info.dev || stat.size !== info.size) fail('NOT_FOUND')
    const bytes = new Uint8Array(stat.size)
    let pos = 0
    while (pos<bytes.length) {
      const read = await handle.read(bytes,pos,bytes.length-pos,pos)
      if (!read.bytesRead) fail('NOT_FOUND')
      pos += read.bytesRead
    }
    if ((await handle.stat()).size !== bytes.length ||
        (file.digest && createHash('sha256').update(bytes).digest('hex') !== file.digest.toLowerCase())) fail('NOT_FOUND')
    await verify()
    return new Response(bytes,{headers:{...privateHeaders,'Content-Type':'application/octet-stream',
      'X-Content-Type-Options':'nosniff','Content-Disposition':'attachment; filename="attachment.'+extensions.get(file.mime)+'"'}})
  } finally { await handle.close() }
}
