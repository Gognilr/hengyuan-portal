import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { currentAccount, readPolicy, type Actor } from '../../access/current'
import { needsHandler } from '../../access/inbox'
import { can, scopes } from '../../access/policy'
import { publicReceipt, verifyReceipt } from '../../access/receipt'
import { fail, fields, positive, signature } from '../builder/command-utils'
import { builderSessionScope, sessionMatches } from '../builder/session'
import { database, firstRow } from '../builder/store'
import { deskFilters, type DeskDetail, type DeskItem, type DeskPage, type DeskQuery, type DeskQueue } from './desk-contract'
import { liveCase } from './desk-history'
import { attachmentTicket } from './desk-file'
import { handlers } from './rules'

export type Desk = {
  req:PayloadRequest
  actor:Actor
  site:number
  queue:DeskQueue
  sessionScope:string
}

export async function deskScope(req:PayloadRequest,site:number,queue:DeskQueue,binding:string|null,privateFile=false):Promise<Desk> {
  const actor = await currentAccount(req)
  if (!actor?._sid) fail('LOGIN')
  const sessionScope = builderSessionScope(req.payload.secret,actor,actor._sid)
  // Files carry a short-lived MAC bound to this same session and the original.
  if (!privateFile && !sessionMatches(sessionScope,binding,false)) fail('DENIED')
  if (!scopes(actor,'receive',queue).some(g => g.site === site && !g.locale)) fail('DENIED')
  return {req,actor,site,queue,sessionScope}
}

type Summary = {
  id:number; formId:number|null; receipt:string; createdAt:string; updatedAt:string
  status:'new'|'processing'|'resolved'|'archived'; state:DeskItem['state']|null
  claimedBy:number|null; assignedTo:number|null; claimedAt:string|null
  caseId:number|null; version:number|null; expiresAt:string|null; recipient:number|null
  notification:DeskItem['notification']; attempts:number|null; notifiedAt:string|null; title:string|null
}
export type RecordRow = Summary & {
  snapshot:string|null; notes:string|null; reply:string|null; internal:string|null; submission:string|null
  contact:string|null; company:string|null; email:string|null; phone:string|null; message:string|null
  product:string|null; quantity:string|null; selection:string|null; attachmentNote:string|null
}
const pageSize = 20
const form = sql`r.form_id`
const inquiry = sql`r.id`

// Match the exact form (or individual inquiry) in SQL before pagination.
// A mismatched case must never fall back to the legacy path.
function source({site,actor,queue}:Desk) {
  const grants = scopes(actor,'receive',queue).filter(g => g.site === site && !g.locale)
  if (!grants.length) fail('DENIED')
  const forms = queue === 'form'
  const targets = grants.some(g => !g.objectId) ? sql`` : sql`AND ${forms ? form : inquiry} IN
    (${sql.join(grants.map(g => sql`${g.objectId}`),sql`,`)})`
  const relation = forms ? sql`form_submissions` : sql`inquiries`
  const assignee = forms ? sql`c` : sql`r`
  const owner = sql`COALESCE(${assignee}.assigned_to,${assignee}.claimed_by)`
  return {
    owner,
    columns:sql`r.id,r.receipt_no AS receipt,r.created_at AS createdAt,r.updated_at AS updatedAt,
      COALESCE(r.status,'new') AS status,${forms ? form : sql`NULL`} AS formId,
      ${assignee}.assigned_to AS assignedTo,${assignee}.claimed_by AS claimedBy,${assignee}.claimed_at AS claimedAt,
      c.id AS caseId,c.version,c.state,c.expires_at AS expiresAt,c.recipient_id AS recipient,
      COALESCE(c.notification,'legacy') AS notification,c.attempts,c.notified_at AS notifiedAt,
      ${forms ? sql`json_extract(c.snapshot,'$.form.title')` : sql`NULL`} AS title`,
    from:sql`FROM ${relation} r LEFT JOIN intake_cases c ON c.record_id=r.id AND c.kind=${queue}
      WHERE r.site_id=${site} ${targets}
      ${forms ? sql`AND r.form_id>0` : sql`AND r.category='inquiry' AND COALESCE(r.is_anonymous,0)=0`}
      AND (c.id IS NULL OR (c.site_id=r.site_id AND ${forms ? sql`c.form_id=r.form_id` : sql`c.form_id IS NULL`} AND ${liveCase}))`,
  }
}

export function subject(row:Summary) { return row.formId ?? row.id }
export function ownerOf(row:Summary) { return row.assignedTo ?? row.claimedBy }

// Temporary assignments may expire without an account write. Include these
// records in the unassigned pool, without altering the immutable first claim.
async function orphanIds(desk:Desk,from:ReturnType<typeof sql>,owner:ReturnType<typeof sql>) {
  const db = await database(desk.req,true)
  const pending = await db.all<{id:number;owner:number;object:number}>(sql`
    SELECT r.id,${owner} AS owner,${desk.queue === 'form' ? form : inquiry} AS object ${from}
    AND r.status='processing' AND ${owner}>0`)
  if (!pending.length) return []
  const people = new Map((await handlers(desk.req)).map(user => [user.id,user]))
  return pending.flatMap(row => {
    const person = people.get(row.owner)
    return can(person,'receive',desk.site,desk.queue,row.object) &&
      (can(person,'process',desk.site,desk.queue,row.object) || can(person,'claim',desk.site,desk.queue,row.object))
      ? [] : [row.id]
  })
}

function summary(desk:Desk,row:Summary):DeskItem {
  if (!can(desk.actor,'receive',desk.site,desk.queue,subject(row)) ||
      row.expiresAt && !(Date.parse(row.expiresAt)>Date.now())) fail('NOT_FOUND')
  const owner = ownerOf(row)
  const state = row.status !== 'processing' ? row.status : !owner ? 'transfer' :
    row.state ?? (row.claimedAt ? 'claimed' : 'working')
  return {
    id:row.id,receipt:row.receipt.length>20 ? row.receipt.slice(0,11)+'…'+row.receipt.slice(-6) : '历史回执 #'+row.id,
    subject:row.formId ? row.title || '历史表单 #'+row.formId : '商务咨询',
    createdAt:row.createdAt,state,mine:owner === desk.actor.id,
    reminder:row.notification === 'sent' && row.recipient === desk.actor.id,
    notification:row.notification,attempts:row.attempts ?? 0,notifiedAt:row.notifiedAt,expiresAt:row.expiresAt,
  }
}

export async function listCases(desk:Desk,input:unknown):Promise<DeskPage> {
  const q = fields(input,['filter','page','receipt'])
  if (typeof q.filter !== 'string' || !Object.hasOwn(deskFilters,q.filter) || typeof q.receipt !== 'string' ||
      q.receipt.length>100 || positive(q.page)>1000000) fail('FORMAT')
  const {filter,page,receipt} = q as DeskQuery
  const {owner,columns,from} = source(desk)
  const number = receipt.trim().toUpperCase()
  const match = number.includes('.') ? verifyReceipt(desk.req.payload.secret,desk.site,number) : number
  const orphans = filter === 'open' ? await orphanIds(desk,from,owner) : []
  const filters = {
    all:sql``, open:sql`AND (COALESCE(r.status,'new')='new' OR (r.status='processing' AND
      (COALESCE(${owner},0)=0 OR r.id IN (SELECT value FROM json_each(${JSON.stringify(orphans)})))))`,
    mine:sql`AND r.status='processing' AND ${owner}=${desk.actor.id}`,
    reminders:sql`AND c.notification='sent' AND c.recipient_id=${desk.actor.id}`,
    failed:sql`AND c.notification IN ('pending','failed')`,closed:sql`AND r.status IN ('resolved','archived')`,
  }
  const db = await database(desk.req,true)
  const rows = await db.all<Summary>(sql`SELECT ${columns} ${from} ${filters[filter]}
    ${number ? sql`AND r.receipt_no=${match}` : sql``}
    ORDER BY r.created_at DESC,r.id DESC LIMIT ${pageSize+1} OFFSET ${(page-1)*pageSize}`)
  return {kind:'intake-list',siteId:String(desk.site),queue:desk.queue,
    rows:rows.slice(0,pageSize).map(row => summary(desk,filter === 'open' ? {...row,assignedTo:0} : row)),
    more:rows.length>pageSize}
}

export async function caseRow(desk:Desk,id:number):Promise<RecordRow> {
  const {columns,from} = source(desk)
  const extra = desk.queue === 'inquiry'
    ? sql`r.contact_name AS contact,r.company_name AS company,r.phone,r.email,r.message,r.internal_notes AS internal,
        r.product_interest AS product,r.quantity_or_budget AS quantity,r.selection,r.attachment_note AS attachmentNote`
    : sql`r.submission_data AS submission,r.contact_phone AS phone,NULL AS internal`
  const db = await database(desk.req,true)
  const row = await firstRow<RecordRow>(db,sql`SELECT ${columns},${extra},r.public_reply AS reply,c.snapshot,c.notes
    ${from} AND r.id=${id}`)
  if (!row) fail('NOT_FOUND')
  summary(desk,row)
  return row
}

export function revision(row:Summary) {
  return signature('intake-case',{record:row.id,version:row.version,status:row.status,
    updatedAt:row.updatedAt,owner:ownerOf(row),first:row.claimedBy,notice:row.notification,attempts:row.attempts})
}

export function permits(desk:Desk,row:RecordRow,action:'process'|'claim'|'assign'|'attachment') {
  return can(desk.actor,action,desk.site,desk.queue,subject(row))
}
export async function available(desk:Desk,row:RecordRow) {
  const owner = ownerOf(row)
  if (row.status === 'new') return owner == null && !row.claimedAt && !row.claimedBy
  if (row.status !== 'processing') return false
  if (!owner) return true
  if (desk.queue === 'inquiry') return needsHandler(desk.req,owner,desk.site,'inquiry',row.id)
  const person = {id:owner,accessPolicy:await readPolicy(desk.req,owner)}
  return !can(person,'receive',desk.site,'form',subject(row)) ||
    !(can(person,'process',desk.site,'form',subject(row)) || can(person,'claim',desk.site,'form',subject(row)))
}

export async function successors(desk:Desk,row:RecordRow,to?:number) {
  const {req,actor,site} = desk
  return (await handlers(req)).flatMap(user => (!to || to === user.id) && user.id !== actor.id &&
    can(user,'receive',site,'inquiry',row.id) && can(user,'process',site,'inquiry',row.id)
    ? [{id:user.id,name:user.displayName}] : [])
}

type Snapshot = {
  purpose?:string; noticeVersion?:string; query?:boolean; placement?:string; version?:string; locale?:string
  form?:{id:number;updatedAt:string;fields:{name:string;label:string}[]}
}
function snapshot(row:RecordRow):Snapshot {
  const data:Snapshot = JSON.parse(row.snapshot ?? '{}')
  if (row.formId && row.notification !== 'legacy' && data.form?.id !== row.formId) fail('NOT_FOUND')
  return data
}
export const queryEnabled = (row:RecordRow) => row.notification === 'legacy' || snapshot(row).query === true

function originalFields(desk:Desk,row:RecordRow) {
  const source = snapshot(row)
  const values:DeskDetail['fields'] = []
  function add(label:string,value:unknown) {
    if (typeof value === 'string' && value) values.push({label,value})
  }
  add('提交用途',source.purpose)
  add('告知版次',source.noticeVersion)
  add('渠道版本',source.version)
  add('提交位置',source.placement)
  if (row.formId) {
    add('表单版本',source.form?.updatedAt ?? '历史表单，按提交时的原字段展示')
    const data:Record<string,unknown> = JSON.parse(row.submission ?? '{}')
    if (source.form) {
      for (const field of source.form.fields) if (Object.hasOwn(data,field.name)) add(field.label,data[field.name])
    } else {
      for (const [name,value] of Object.entries(data)) add(name,value)
    }
  } else {
    add('联系人',row.contact); add('单位',row.company); add('电话',row.phone); add('邮箱',row.email)
    add('意向产品',row.product); add('预计采购量',row.quantity); add('需求说明',row.message)
    const selected = row.selection && JSON.parse(row.selection)
    if (selected) {
      add('选材快照',selected.productName); add('所选牌号',selected.gradeCodes?.join(' / '))
      add('交付形态',selected.formName)
      add('应用',selected.applicationLabel); add('产品版本',selected.productUpdatedAt)
      add('提交语言',selected.locale)
    }
    if (permits(desk,row,'attachment')) add('附件备注',row.attachmentNote)
  }
  return values
}

export async function detail(desk:Desk,row:RecordRow):Promise<DeskDetail> {
  const process = row.status === 'processing' && ownerOf(row) === desk.actor.id && permits(desk,row,'process')
  const assign = process && desk.queue === 'inquiry' && permits(desk,row,'assign')
  const db = await database(desk.req,true)
  const attemptsLog = row.caseId ? await db.all<DeskDetail['attemptsLog'][number]>(sql`
    SELECT at,attempt,outcome FROM intake_attempts WHERE case_id=${row.caseId} ORDER BY attempt DESC`) : []
  const candidates = assign ? await successors(desk,row) : []
  const attachment = desk.queue === 'inquiry' && permits(desk,row,'attachment') ? await attachmentTicket(desk,row.id) : undefined
  const unassigned = await available(desk,row)
  const claim = permits(desk,row,'claim') && unassigned
  const legacyProcessing = !row.caseId && desk.queue === 'form' && !claim &&
    permits(desk,row,'process') && (row.status === 'new' || row.status === 'processing')
  const query = queryEnabled(row)
  return {
    ...summary(desk,unassigned ? {...row,assignedTo:0} : row),kind:'intake-detail',siteId:String(desk.site),queue:desk.queue,
    receipt:publicReceipt(desk.req.payload.secret,desk.site,row.receipt),revision:revision(row),
    first:row.claimedBy,firstAt:row.claimedAt,owner:unassigned ? null : ownerOf(row),claim,legacyProcessing,process,assign,candidates,
    retry:(row.notification === 'failed' || row.notification === 'pending') && permits(desk,row,'process'),attemptsLog,
    fields:originalFields(desk,row),internal:row.internal,query,reply:query ? row.reply : null,
    history:JSON.parse(row.notes ?? '[]'),attachment,
  }
}
