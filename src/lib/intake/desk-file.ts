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
import type { Desk } from './desk-read'

type Original = {id:number; filename:string; mime:string; size:number; digest:string|null; updatedAt:string; version:number|null}
const extensions = new Map([['application/pdf','pdf'],['image/png','png'],['image/jpeg','jpg'],['image/webp','webp']])
async function findFile({actor,req,site,queue}:Desk,id:number) {
  if (queue !== 'inquiry' || !can(actor,'receive',site,queue,id) || !can(actor,'attachment',site,queue,id)) return
  const db = await database(req,true)
  const row = await firstRow<Original>(db,sql`SELECT m.id,m.filename,m.mime_type AS mime,m.filesize AS size,
    m.file_digest AS digest,m.updated_at AS updatedAt,c.version
    FROM inquiries i JOIN media m ON m.id=i.attachment_id AND m.site_id=i.site_id
    LEFT JOIN intake_cases c ON c.kind='inquiry' AND c.record_id=i.id
    WHERE i.id=${id} AND i.site_id=${site} AND i.category='inquiry' AND COALESCE(i.is_anonymous,0)=0
      AND m.purpose='inquiry' AND m.visibility='private'
      AND (m.expires_at IS NULL OR julianday(m.expires_at)>julianday('now'))
      AND (c.id IS NULL OR (c.site_id=i.site_id AND ${liveCase}))
      AND NOT EXISTS (SELECT 1 FROM inquiries other WHERE other.attachment_id=m.id AND other.id<>i.id)`)
  if (!row?.filename || row.filename.startsWith('.') || /[\\/:]/.test(row.filename) ||
      hasAsciiControl(row.filename) || !extensions.has(row.mime)) return
  return row
}

function token(desk:Desk,id:number,file:Original,expires:number) {
  return createHmac('sha256',desk.req.payload.secret).update('intake:original:v1\0')
    .update(JSON.stringify([desk.sessionScope,desk.site,id,file,expires])).digest('base64url')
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
    return file
  }
  const file = await verify()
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
