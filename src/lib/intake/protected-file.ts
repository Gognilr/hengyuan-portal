import { createHmac } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import { can } from '../../access/policy'
import { privateHeaders } from '../../access/receipt'
import { fail } from '../builder/command-utils'
import { sessionMatches } from '../builder/session'
import { database, firstRow } from '../builder/store'
import { applicationFile } from './applications'
import { maxApplicationBase64 } from './contract'
import { downloadOriginal, safeOriginal, type Original } from './desk-file'
import { protectedAudit } from './protected-rules'
import { protectedWhere, type ProtectedDesk } from './protected-scope'

type Private = {caseId:number;version:number;digest:string}
async function source(desk:ProtectedDesk,id:number) {
  const {req,actor,site,queue} = desk
  if (!can(actor,'attachment',site,queue,id) || !can(actor,'receive',site,queue,id)) return
  const db = await database(req)
  const file = await firstRow<Private>(db,sql`SELECT c.id AS caseId,c.version,f.digest
    FROM protected_cases c JOIN protected_files f ON f.case_id=c.id
    WHERE c.id=${id} AND c.legacy_id IS NULL AND json_type(c.snapshot,'$.attachment')='true'
      AND ${protectedWhere(desk)}`)
  if (file) return file
  const legacy = await firstRow<Original>(db,sql`SELECT m.id,m.filename,m.mime_type AS mime,m.filesize AS size,
      m.file_digest AS digest,m.updated_at AS updatedAt,c.version
    FROM protected_cases c JOIN inquiries i ON i.id=c.legacy_id AND i.site_id=c.site_id
    JOIN media m ON m.id=i.attachment_id AND m.site_id=i.site_id
    WHERE c.id=${id} AND ${protectedWhere(desk)}
      AND m.visibility='private' AND m.purpose='complaint'
      AND (m.expires_at IS NULL OR julianday(m.expires_at)>julianday('now'))
      AND NOT EXISTS (SELECT 1 FROM inquiries other WHERE other.attachment_id=m.id AND other.id<>i.id)`)
  return safeOriginal(legacy) ? legacy : undefined
}

function ticket(desk:ProtectedDesk,id:number,file:Private|Original,expires:number) {
  const {req,sessionScope,site,owner,queue} = desk
  return createHmac('sha256',req.payload.secret).update('protected:original:v1')
    .update(JSON.stringify([sessionScope,site,owner,queue,id,file,expires])).digest('base64url')
}
export async function protectedTicket(desk:ProtectedDesk,id:number) {
  const file = await source(desk,id)
  if (!file) return
  const expires = Date.now()+60_000
  return {expires,token:ticket(desk,id,file,expires)}
}

export async function protectedFile(desk:ProtectedDesk,id:number,params:URLSearchParams) {
  const expires = Number(params.get('expires'))
  const verify = async () => {
    const file = await source(desk,id)
    if (!file || !(expires>Date.now()) || !sessionMatches(ticket(desk,id,file,expires),params.get('token'),false)) {
      fail('NOT_FOUND')
    }
    return file
  }
  const file = await verify()
  const {req,site,queue,actor} = desk
  await protectedAudit(req,site,queue,id,actor.id,'file')
  if (!('caseId' in file)) return downloadOriginal(file,verify)
  const row = await firstRow<{content:string}>(await database(req),sql`
    SELECT f.content FROM protected_files f JOIN protected_cases c ON c.id=f.case_id
    WHERE c.id=${id} AND c.version=${file.version} AND ${protectedWhere(desk)}
      AND f.digest=${file.digest} AND length(f.content)<=${maxApplicationBase64}`)
  const original = applicationFile(row?.content)
  if (!original || original.digest!==file.digest) fail('NOT_FOUND')
  await verify()
  return new Response(new Uint8Array(Buffer.from(original.content,'base64')),{
    headers:{...privateHeaders,'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff',
      'Content-Disposition':'attachment; filename="attachment.pdf"'},
  })
}
