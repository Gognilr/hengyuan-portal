import { APIError, isolateObjectProperty, type Access, type AccessResult, type CollectionBeforeChangeHook, type CollectionBeforeOperationHook, type FieldAccess, type PayloadRequest, type Where } from 'payload'
import { sql } from '@payloadcms/db-sqlite'
import { database } from '../lib/builder/store'
import type { User } from '../payload-types'
import { currentAccount, readPolicy } from './current'
import { can, scopes } from './policy'

type Inbox = 'inquiries' | 'suppliers' | 'form-submissions'
export const ordinaryQueues = ['inquiry', 'complaint', 'career'] as const
type Queue = typeof ordinaryQueues[number] | 'report'
type Resource = Queue | 'supplier' | 'form'
type InquirySource = { category?: unknown; isAnonymous?: unknown; sourcePage?: unknown }

// The legacy suppliers page submitted both named and anonymous reports as complaints.
const reportPath = '/suppliers'
export function inquiryQueue(row: InquirySource): Queue | null {
  if (row.category === 'complaint') {
    if (row.isAnonymous === true || row.isAnonymous === 1) return 'report'
    // A missing legacy origin cannot establish that this is an ordinary complaint.
    if (typeof row.sourcePage !== 'string' || !row.sourcePage.trim()) return null
    return row.sourcePage.toLowerCase().includes(reportPath) ? 'report' : 'complaint'
  }
  if (row.isAnonymous) return null
  return row.category === 'inquiry' || row.category === 'career' ? row.category : null
}

const named: Where = { or: [{ isAnonymous: { equals: false } }, { isAnonymous: { exists: false } }] }
export function queueFilter(queue: Queue): Where {
  if (queue === 'report') return { and: [
    { category: { equals: 'complaint' } },
    { or: [{ isAnonymous: { equals: true } }, { sourcePage: { like: reportPath } }] },
  ] }
  const and: Where[] = [{ category: { equals: queue } }, named]
  if (queue === 'complaint') and.push({ sourcePage: { exists: true } },
    { sourcePage: { not_equals: '' } }, { sourcePage: { not_like: '%/suppliers%' } })
  return { and }
}

// Expiry has no writer. Resolve it when a permitted handler opens a pending
// item and again under the claim transaction, without moving the first claim.
export async function needsHandler(req: PayloadRequest, owner: number | null | undefined,
  site: number, queue: Queue | 'supplier', id: number) {
  if (owner === 0) return true
  if (!owner) return false
  const policy = await readPolicy(req, owner)
  if (!policy && queue !== 'inquiry' && queue !== 'career' && queue !== 'supplier') return false
  const actor = policy ? { id: owner, accessPolicy: policy } : await req.payload.db.findOne<User>({
    req, collection:'users',select:{id:true,role:true,sites:true},where:{id:{equals:owner}},
  })
  return !can(actor, 'receive', site, queue, id) ||
    (!can(actor, 'process', site, queue, id) && !can(actor, 'claim', site, queue, id))
}

function grants(user: unknown, action: 'receive' | 'process', resource: Resource): Where[] {
  return scopes(user, action, resource).flatMap(({ site, objectId, locale }) => {
    // Incoming records have no language variant. A translation grant cannot cover them.
    if (locale) return []
    const and: Where[] = [{ site: { equals: site } }]
    if (objectId != null) and.push({ [resource === 'form' ? 'form' : 'id']: { equals: objectId } })
    return [{ and }]
  })
}

// A report can be opened by ID or in its dedicated queue. Never mix it into
// ordinary searches, counts, distinct values, bulk updates, or the dashboard.
const reportLists = new WeakSet<PayloadRequest>()
function requestsReport(where?: Where): boolean {
  // The native list wraps its URL filter in an AND when adding a search term.
  const choice = where?.isAnonymous
  const source = where?.sourcePage
  if (choice && typeof choice === 'object' && 'equals' in choice &&
    (choice.equals === true || choice.equals === 'true')) return true
  if (source && typeof source === 'object' && 'like' in source && source.like === reportPath) return true
  return Array.isArray(where?.and) && where.and.some(requestsReport)
}
export const separateReports: CollectionBeforeOperationHook = ({ args, operation, overrideAccess, req }) => {
  if (overrideAccess || (operation !== 'read' && operation !== 'count') || 'id' in args) return
  if ('where' in args && requestsReport(args.where)) {
    args.req = isolateObjectProperty(req, 'context')
    reportLists.add(args.req)
  }
}

// Channel-managed records have their own masked projection, retention deadline,
// immutable history and revision checks. Keep raw list, count, relation and bulk
// operations confined to the remaining legacy inbox.
type Managed = 'inquiry'|'career'|'form'|'supplier'
async function nativeRows(req: PayloadRequest, user: unknown, queue: Managed, id?: string|number): Promise<Where> {
  const db = await database(req,true)
  const sites = [...new Set(scopes(user,'receive',queue).map(g => g.site))]
  const source = queue === 'form' ? sql`form_submissions` : queue === 'supplier' ? sql`suppliers` : sql`inquiries`
  const rows = await db.all<{id:number}>(sql`SELECT i.id FROM ${source} i
    WHERE i.site_id IN (${sql.join(sites.map(site => sql`${site}`),sql`,`)})
    ${queue === 'inquiry' || queue === 'career' ? sql`AND i.category=${queue}` : sql``}
    ${id == null ? sql`` : sql`AND i.id=${id}`}
    AND NOT EXISTS (SELECT 1 FROM intake_cases c WHERE c.kind=${queue} AND c.record_id=i.id)`)
  return rows.length ? {id:{in:rows.map(row => row.id)}} : {id:{exists:false}}
}

export function protectCase(kind:Managed): CollectionBeforeChangeHook {
  return async ({operation,req,originalDoc,data}) => {
    if (operation !== 'update' || ((kind === 'inquiry' || kind === 'career') && originalDoc?.category !== kind)) return data
    const db = await database(req,true)
    if ((await db.all(sql`SELECT 1 FROM intake_cases WHERE kind=${kind} AND record_id=${originalDoc.id}`)).length) {
      throw new APIError('来件已转至本站收件，请在工作台重新打开。',409)
    }
    return data
  }
}

export function inboxAccess(kind: Inbox, action: 'receive' | 'process' = 'receive'): Access {
  return async ({ req, id }): Promise<AccessResult> => {
    const user = await currentAccount(req)
    if (!user) return false
    const queues: readonly Resource[] = kind === 'suppliers' ? ['supplier']
      : kind === 'form-submissions' ? ['form']
      : id != null ? [...ordinaryQueues, 'report']
      : reportLists.has(req) ? ['report'] : ordinaryQueues
    const or: Where[] = []
    for (const queue of queues) {
      const receive = grants(user, 'receive', queue)
      if (!receive.length) continue
      const and: Where[] = [{ or: receive }]
      if (queue !== 'supplier' && queue !== 'form') and.push(queueFilter(queue))
      if (queue !== 'report' && queue !== 'complaint') and.push(await nativeRows(req,user,queue,id))
      if (action === 'process') {
        const process = grants(user, 'process', queue)
        if (!process.length) continue
        and.push({ or: process })
        if (kind === 'inquiries') {
          // Keep the first claimant for audit. 0 is a frozen assignment, not an unowned row.
          and.push({ status: { not_equals: 'new' } }, { or: [
            { assignedTo: { equals: user.id } },
            { and: [{ assignedTo: { exists: false } }, { or: [
              { claimedBy: { equals: user.id } }, { claimedBy: { exists: false } },
            ] }] },
          ] })
        }
      }
      or.push({ and })
    }
    if (or.length) return { or }
    // Keep a report-only operator's detail route reachable without granting a general list.
    if (kind === 'inquiries' && id == null && grants(user, action, 'report').length) {
      return { id: { exists: false } }
    }
    return false
  }
}

export function canReadAttachment(user: unknown, row: InquirySource & { id: number; site: number }) {
  const queue = inquiryQueue(row)
  return !!queue && can(user, 'receive', row.site, queue, row.id) &&
    can(user, 'attachment', row.site, queue, row.id)
}

// Historical files linked to a submission must never become editorial material,
// even if an old record has the wrong purpose. Only project conflicting media IDs.
export async function editorialMediaFilter(req: PayloadRequest, id?: string | number): Promise<Where> {
  const db = await database(req, true)
  const linked = await db.all<{ id: number }>(sql`
    SELECT DISTINCT i.attachment_id AS id FROM inquiries i INNER JOIN media m ON i.attachment_id = m.id
    WHERE i.attachment_id IS NOT NULL AND m.purpose = 'editorial'
    ${id == null ? sql`` : sql`AND m.id = ${id}`}`)
  const filter: Where = { purpose: { equals: 'editorial' } }
  if (linked.length) filter.id = { not_in: linked.map(row => row.id) }
  return filter
}

// Called only for a named file, a direct document, or a relation batch. A
// purpose tag or a site grant alone is never evidence of an attachment owner.
export async function attachmentIds(req: PayloadRequest, user: unknown, target: number[] | string) {
  if (!user || !target.length) return []
  const condition = typeof target === 'string' ? sql`m.filename = ${target}`
    : sql`m.id IN (${sql.join(target.map(id => sql`${id}`), sql`, `)})`
  const db = await database(req, true)
  const records = await db.all<InquirySource & { id: number; site: number; mediaId: number }>(sql`
    SELECT i.id, i.site_id AS site, i.category, i.is_anonymous AS isAnonymous,
      i.source_page AS sourcePage, m.id AS mediaId
    FROM media m INNER JOIN inquiries i ON i.attachment_id = m.id AND i.site_id = m.site_id
    WHERE ${condition} AND m.visibility = 'private' AND m.purpose = i.category
      AND (i.category NOT IN ('inquiry','career') OR m.expires_at IS NULL OR julianday(m.expires_at)>julianday('now'))
      AND NOT EXISTS (SELECT 1 FROM intake_cases c WHERE c.kind=i.category AND c.record_id=i.id)
      AND NOT EXISTS (SELECT 1 FROM inquiries other WHERE other.attachment_id = m.id AND other.id <> i.id)`)
  return records.filter(row => canReadAttachment(user, row)).map(row => row.mediaId)
}

// A partial select may omit the queue or site. Never infer either from the
// caller's filter, and never expose a file ID or filename on receive alone.
export const attachmentField: FieldAccess = async ({ req, id, doc }) => {
  if (!doc || id == null) return false
  const user = await currentAccount(req)
  if (!user) return false
  const row = await req.payload.db.findOne<InquirySource & { id: number; site: number; attachment?: number }>({
    collection: 'inquiries', req, where: { id: { equals: id } },
    select: { id: true, site: true, category: true, isAnonymous: true, sourcePage: true, attachment: true },
  })
  if (!row || !canReadAttachment(user, row)) return false
  return !row.attachment || (await attachmentIds(req, user, [row.attachment])).includes(row.attachment)
}
