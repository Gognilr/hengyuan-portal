import { sql } from '@payloadcms/db-sqlite'
import { claimInTransaction } from '../../access/claimInquiry'
import { hasAsciiControl } from '../ascii-controls'
import { fail, fields, key, positive, signature } from '../builder/command-utils'
import { beginRequest, completeRequest, database, firstRow } from '../builder/store'
import { actionLabels, inquirySource, type DeskCommand, type DeskEvent } from './desk-contract'
import { liveCase } from './desk-history'
import { available, caseRow, detail, ownerOf, permits, queryEnabled, revision, successors, type Desk, type RecordRow } from './desk-read'
import { retryNotification } from './notification'

function parse(input:unknown) {
  const c = fields(input,['action','requestId','revision','note','reply','to'])
  if (typeof c.action !== 'string' || !Object.hasOwn(actionLabels,c.action) ||
      typeof c.revision !== 'string' || !/^[a-f0-9]{64}$/.test(c.revision)) fail('FORMAT')
  key(c.requestId)
  if (c.action === 'assign') positive(c.to)
  else if (c.to !== undefined) fail('FORMAT')
  if (c.action === 'claim' || c.action === 'retry') {
    if (c.note !== undefined || c.reply !== undefined) fail('FORMAT')
  } else if (typeof c.note !== 'string' || !c.note.trim() || c.note.length>2000 || hasAsciiControl(c.note,'TAB+LF')) fail('FORMAT')
  if (c.reply !== undefined && (c.action === 'assign' || typeof c.reply !== 'string' || c.reply.length>600 ||
      hasAsciiControl(c.reply,'TAB+LF'))) fail('FORMAT')
  return c as DeskCommand
}

async function adopt(desk:Desk,row:RecordRow) {
  const db = await database(desk.req)
  if (row.caseId) return row.caseId
  // Attach history only on first handling. Legacy submissions have neither
  // an invented consent text nor a new notification or retention policy.
  const created = await firstRow<{id:number}>(db,sql`INSERT INTO intake_cases
    (site_id,kind,record_id,form_id,snapshot,notification,attempts,version)
    VALUES (${desk.site},${desk.queue},${row.id},${row.formId},'{}','legacy',0,1) RETURNING id`)
  if (!created) fail('STALE')
  return created.id
}

async function updateOriginal(desk:Desk,row:RecordRow,c:DeskCommand,at:string) {
  const {queue,req,site,actor} = desk
  const db = await database(req)
  const {action} = c
  if (queue === 'supplier') {
    // Procurement results are statuses. Neither the historical review note
    // nor this handler's private event is a visitor-facing reply.
    const status = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'reviewing'
    const changed = await firstRow(db,sql`UPDATE suppliers SET updated_at=${at},status=${status}
      WHERE id=${row.id} AND site_id=${site} AND status=${row.supplierStatus}
        AND updated_at=${row.updatedAt} RETURNING id`)
    if (!changed) fail('STALE')
    return
  }
  const inbox = inquirySource(queue)
  const table = inbox ? sql`inquiries` : sql`form_submissions`
  const assignment = action === 'assign' && inbox ? sql`assigned_to=${c.to},` : sql``
  const reply = c.reply !== undefined ? sql`public_reply=${c.reply.trim() || null},` : sql``
  const guard = inbox
    ? sql`category=${queue} AND COALESCE(is_anonymous,0)=0 AND COALESCE(assigned_to,claimed_by)=${actor.id}`
    : sql`form_id=${row.formId}`
  const changed = await firstRow(db,sql`UPDATE ${table} SET ${assignment} ${reply} updated_at=${at},
    status=${action === 'resolved' ? 'resolved' : 'processing'}
    WHERE id=${row.id} AND site_id=${site} AND COALESCE(status,'new')=${row.status}
      AND updated_at=${row.updatedAt} AND ${guard} RETURNING id`)
  if (!changed) fail('STALE')
}

async function apply(desk:Desk,row:RecordRow,c:DeskCommand) {
  const {req,site,actor,queue} = desk
  const {action} = c
  const owner = ownerOf(row)
  if (c.revision !== revision(desk,row)) fail('STALE')
  if (action === 'claim') {
    if (!await available(desk,row)) fail('STALE')
  } else if (action === 'retry') {
    if ((row.notification !== 'failed' && row.notification !== 'pending') || !row.caseId) fail('STALE')
  } else {
    if (row.status !== 'processing' || owner !== actor.id) fail('STALE')
    if (c.reply !== undefined && !queryEnabled(row)) fail('DENIED')
    if (action === 'assign' && !(await successors(desk,row,c.to)).length) fail('STALE')
  }
  const caseId = await adopt(desk,row)
  if (action === 'claim' && inquirySource(queue)) {
    // The original endpoint and this desk compete for the same physical claim.
    const receipt = await claimInTransaction(req,row.id)
    if (receipt.http !== 200) fail(receipt.http === 409 ? 'STALE' : 'DENIED')
    return
  }
  const db = await database(req)
  const at = new Date().toISOString()
  const event:DeskEvent = {actor:actor.id,at,action}
  if (c.note) event.note = c.note.trim()
  if (action === 'assign' || action === 'claim') {
    event.from = owner
    event.to = action === 'assign' ? c.to : actor.id
  }
  if (action === 'retry') await retryNotification(req,caseId)
  else await updateOriginal(desk,row,c,at)
  const assignment = action === 'claim'
    ? sql`assigned_to=${actor.id},claimed_by=COALESCE(claimed_by,${actor.id}),claimed_at=COALESCE(claimed_at,${at}),`
    : action === 'assign' && queue === 'supplier' ? sql`assigned_to=${c.to},` : sql``
  const state = action === 'retry' ? row.state : action === 'claim' || action === 'assign' ? 'claimed'
    : action === 'approve' || action === 'reject' ? 'resolved' : action
  const changed = await firstRow(db,sql`UPDATE intake_cases AS c SET ${assignment} state=${state},
    version=version+1,notes=json_insert(COALESCE(notes,'[]'),'$[#]',json(${JSON.stringify(event)}))
    WHERE id=${caseId} AND site_id=${site} AND kind=${queue} AND record_id=${row.id}
      ${inquirySource(queue) ? sql`` : sql`AND COALESCE(assigned_to,claimed_by) IS ${owner}`}
      AND version=${row.version ?? 1} AND ${liveCase} RETURNING id`)
  if (!changed) fail('STALE')
}

export async function changeCase(desk:Desk,id:number,input:unknown) {
  const c = parse(input)
  const row = await caseRow(desk,id)
  if (!permits(desk,row,c.action === 'claim' ? 'claim' : 'process') ||
      (desk.queue === 'supplier' && (c.reply !== undefined || c.action === 'resolved')) ||
      (desk.queue !== 'supplier' && (c.action === 'approve' || c.action === 'reject')) ||
      (desk.queue === 'form' && (c.action === 'transfer' || c.action === 'assign')) ||
      (c.action === 'assign' && !permits(desk,row,'assign'))) fail('DENIED')
  const key = {actorId:desk.actor.id,requestId:c.requestId}
  const operation = 'intake/'+desk.queue+'/'+c.action
  const inputHash = signature(operation,{...c,id,site:desk.site})
  const result = await beginRequest(desk.req,{...key,operation,inputHash})
  if (result.state === 'ready') return {...await detail(desk,row),replayed:true}
  if (result.state !== 'claimed') fail('KEY_REUSED')
  await apply(desk,row,c)
  const updated = await detail(desk,await caseRow(desk,id))
  // The shared request store carries no receipt number, private note or reply.
  await completeRequest(desk.req,{...key,siteId:desk.site,result:{kind:'intake',id,revision:updated.revision}})
  return updated
}
