import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { hasAsciiControl } from '../ascii-controls'
import { channelOwner } from '../builder/channel-access'
import { fail, fields, language, positive } from '../builder/command-utils'
import { database, firstRow } from '../builder/store'
import { handlers } from './rules'
import type { ProtectedQueue, ProtectedRoute } from './protected-contract'

export function protectedText(raw:unknown, length:number, required = true) {
  if (typeof raw !== 'string' || raw.length > length || hasAsciiControl(raw,'TAB+LF') ||
      /[\p{Cs}\p{Cf}]/u.test(raw) || required && !raw.trim()) fail('FORMAT')
  return raw.trim()
}
function flag(value:unknown) {
  if (typeof value !== 'boolean') fail('FORMAT')
  return value
}

export function parseProtectedRoutes(input:unknown):ProtectedRoute[] {
  if (!Array.isArray(input) || input.length > 2) fail('FORMAT')
  const routes = input.map(raw => {
    const row = fields(raw,['locale','approved','open','guidance','authority','recipientId','purpose','reason',
      'notice','noticeVersion','retentionDays','query','attachment','anonymous'])
    const locale = language(row.locale), approved = flag(row.approved), open = flag(row.open)
    const {retentionDays} = row
    const anonymous = flag(row.anonymous)
    const recipientId = row.recipientId === null ? null : positive(row.recipientId)
    if (typeof retentionDays !== 'number' ||
        !Number.isSafeInteger(retentionDays) || retentionDays < 0 || retentionDays > 3650) fail('FORMAT')
    if (open && (!approved || !recipientId || !retentionDays)) fail('INVALID_PLAN')
    return {
      locale, approved, open, anonymous, recipientId, retentionDays, guidance:protectedText(row.guidance,1000,approved),
      authority:protectedText(row.authority,200,approved), purpose:protectedText(row.purpose,200,open),
      reason:protectedText(row.reason,500,open), notice:protectedText(row.notice,3000,open),
      noticeVersion:protectedText(row.noticeVersion,80,open),
      query:flag(row.query), attachment:flag(row.attachment),
    }
  })
  if (new Set(routes.map(r => r.locale)).size !== routes.length) fail('FORMAT')
  return routes
}

export async function protectedRules(req:PayloadRequest,site:number,queue:ProtectedQueue) {
  const db = await database(req,true)
  const company = await channelOwner(db,String(site))
  if (!company) fail('NOT_FOUND')
  const {owner} = company
  const row = await firstRow<{version:number;content:string}>(db,sql`SELECT version,content FROM protected_rules
    WHERE site_id=${site} AND queue=${queue} AND owner=${owner}`)
  const routes = row ? parseProtectedRoutes(JSON.parse(row.content)) : []
  return {owner,revision:row?.version ?? 1,routes}
}

export function handlesProtected(user:unknown,site:number,queue:ProtectedQueue,id?:number) {
  return can(user,'receive',site,queue,id) && can(user,'process',site,queue,id)
}
export async function eligible(req:PayloadRequest,site:number,queue:ProtectedQueue) {
  return (await handlers(req)).flatMap(user => handlesProtected(user,site,queue) &&
    can(user,'claim',site,queue) ? [{id:user.id,name:user.displayName}] : [])
}

// No subject, name, receipt, message, note, attachment or free-text reason in the trail.
export async function protectedAudit(req:PayloadRequest, site:number, queue:ProtectedQueue, caseId:number|null,
  actor:number|null, action:string, to:number|null = null) {
  const db = await database(req)
  await db.run(sql`INSERT INTO protected_audit(site_id,queue,case_id,actor,action,target,at)
    VALUES(${site},${queue},${caseId},${actor},${action},${to},${new Date().toISOString()})`)
}

// Reject legacy mappings even if an earlier migration already created them.
export const liveProtected = sql`c.legacy_id IS NULL AND c.cleared_at IS NULL
  AND julianday(c.expires_at)>julianday('now')`
