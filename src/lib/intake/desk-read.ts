import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { accountForAssignment, currentAccount, type Actor } from '../../access/current'
import { needsHandler } from '../../access/inbox'
import { can, scopes } from '../../access/policy'
import { publicReceipt, verifyReceipt } from '../../access/receipt'
import { fail, fields, positive, signature } from '../builder/command-utils'
import { builderSessionScope, sessionMatches } from '../builder/session'
import { database, firstRow } from '../builder/store'
import { deskFilters, inquirySource, type DeskDetail, type DeskItem, type DeskPage, type DeskQuery, type DeskQueue } from './desk-contract'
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

const supplierStates = {
  pending:'待初审', reviewing:'资质核验与审厂中', approved:'已准入（合格供方）', rejected:'未通过/退回补充',
}
const supplyCategories = {
  raw_material:'化工大宗原料 / 油浆 / 烃类', chemical_aux:'催化剂 / 化学助剂 / 辅料',
  equipment:'静设备 / 动设备 / 仪表阀门', engineering:'工程 EPC / 检维修施工',
  logistics:'危化物流 / 港口仓储 / 包装', service:'分析仪器 / 数字化 IT 服务',
}
const employmentTypes = {fulltime:'社会招聘 · 全职', campus:'校园招聘 · 管培生', expert:'高层次研发专家'}

type Summary = {
  id:number; formId:number|null; receipt:string; createdAt:string; updatedAt:string
  status:'new'|'processing'|'resolved'|'archived'; state:DeskItem['state']|null
  supplierStatus:keyof typeof supplierStates|null
  claimedBy:number|null; assignedTo:number|null; claimedAt:string|null
  caseId:number|null; version:number|null; expiresAt:string|null; recipient:number|null
  notification:DeskItem['notification']; attempts:number|null; notifiedAt:string|null; title:string|null
}
export type RecordRow = Summary & {
  snapshot:string|null; notes:string|null; reply:string|null; internal:string|null; submission:string|null
  contact:string|null; company:string|null; email:string|null; phone:string|null; message:string|null
  companyAddress?:string|null; product:string|null; quantity:string|null; selection:string|null; attachmentNote:string|null
  creditCode:string; supplyCategory:keyof typeof supplyCategories; qualifications:string; reviewNote:string|null
}
const pageSize = 20

// Match the exact form or individual record in SQL before pagination.
// A mismatched case must never fall back to the legacy path.
type DeskScope = Pick<Desk,'req'|'site'|'actor'|'queue'>
function source({site,actor,queue}:DeskScope,action:'receive'|'statistics'='receive') {
  const grants = scopes(actor,action,queue).filter(g => g.site === site && !g.locale)
  if (!grants.length) fail('DENIED')
  const forms = queue === 'form'
  const supplier = queue === 'supplier'
  const object = forms ? sql`r.form_id` : sql`r.id`
  const targets = grants.some(g => !g.objectId) ? sql`` : sql`AND ${object} IN
    (${sql.join(grants.map(g => sql`${g.objectId}`),sql`,`)})`
  const relation = forms ? sql`form_submissions` : supplier ? sql`suppliers` : sql`inquiries`
  const assignee = inquirySource(queue) ? sql`r` : sql`c`
  const owner = sql`COALESCE(${assignee}.assigned_to,${assignee}.claimed_by)`
  const status = supplier ? sql`CASE r.status WHEN 'pending' THEN 'new' WHEN 'reviewing' THEN 'processing'
    WHEN 'approved' THEN 'resolved' WHEN 'rejected' THEN 'resolved' END` : sql`COALESCE(r.status,'new')`
  const title = forms ? sql`json_extract(c.snapshot,'$.form.title')`
    : queue === 'career' ? sql`json_extract(c.snapshot,'$.job.title')` : sql`NULL`
  const scope = forms ? sql`r.form_id>0` : supplier ? sql`r.status IN ('pending','reviewing','approved','rejected')`
    : sql`r.category=${queue} AND COALESCE(r.is_anonymous,0)=0
      AND NOT EXISTS (SELECT 1 FROM intake_cases other WHERE other.record_id=r.id
        AND other.kind=${queue === 'career' ? 'inquiry' : 'career'})`
  return {
    owner,status,object,
    columns:sql`r.id,r.receipt_no AS receipt,r.created_at AS createdAt,r.updated_at AS updatedAt,
      ${status} AS status,${supplier ? sql`r.status` : sql`NULL`} AS supplierStatus,${forms ? object : sql`NULL`} AS formId,
      ${assignee}.assigned_to AS assignedTo,${assignee}.claimed_by AS claimedBy,${assignee}.claimed_at AS claimedAt,
      c.id AS caseId,c.version,c.state,c.expires_at AS expiresAt,c.recipient_id AS recipient,
      COALESCE(c.notification,'legacy') AS notification,c.attempts,c.notified_at AS notifiedAt,
      ${title} AS title`,
    from:sql`FROM ${relation} r LEFT JOIN intake_cases c ON c.record_id=r.id AND c.kind=${queue}
      WHERE r.site_id=${site} AND ${scope} ${targets}
      AND (c.id IS NULL OR (c.site_id=r.site_id AND ${forms ? sql`c.form_id=r.form_id` : sql`c.form_id IS NULL`} AND ${liveCase}))`,
  }
}

export function subject(row:Summary) { return row.formId ?? row.id }
export function ownerOf(row:Summary) { return row.assignedTo ?? row.claimedBy }

// Temporary assignments may expire without an account write. Include these
// records in the unassigned pool, without altering the immutable first claim.
async function orphanIds(desk:DeskScope,{from,owner,object,status}:ReturnType<typeof source>) {
  const db = await database(desk.req,true)
  const pending = await db.all<{id:number;owner:number;object:number}>(sql`
    SELECT r.id,${owner} AS owner,${object} AS object ${from}
    AND ${status}='processing' AND ${owner}>0`)
  if (!pending.length) return []
  const people = new Map((await handlers(desk.req)).map(user => [user.id,user]))
  return pending.flatMap(row => {
    const person = people.get(row.owner)
    return can(person,'receive',desk.site,desk.queue,row.object) &&
      (can(person,'process',desk.site,desk.queue,row.object) || can(person,'claim',desk.site,desk.queue,row.object))
      ? [] : [row.id]
  })
}

// Only the four ordinary desks use this source. A reporting grant never
// confers record, attachment or receipt access, even for a one-row result.
export async function deskTotals(desk:DeskScope,since:string,until:string) {
  const {actor,site,queue} = desk
  if (!['inquiry','career','supplier','form'].includes(queue) || !can(actor,'statistics',site,queue)) fail('DENIED')
  const selection = source(desk,'statistics')
  const {status,owner} = selection
  const from = sql`${selection.from} AND julianday(r.created_at) BETWEEN julianday(${since}) AND julianday(${until})`
  const orphans = await orphanIds(desk,{...selection,from})
  const open = sql`${status} IN ('new','processing')`
  const [row] = await (await database(desk.req)).all<{
    accepted:number;pending:number;unassigned:number;oldest:string|null
  }>(sql`SELECT COUNT(*) AS accepted, COUNT(CASE WHEN ${open} THEN 1 END) AS pending,
    COUNT(CASE WHEN ${status}='new' OR (${status}='processing' AND
      (COALESCE(${owner},0)=0 OR r.id IN (SELECT value FROM json_each(${JSON.stringify(orphans)})))) THEN 1 END) AS unassigned,
    MIN(CASE WHEN ${open} THEN date(r.created_at) END) AS oldest ${from}`)
  if (!row) fail('RETRY_LATER')
  return {queue,accepted:row.accepted,pending:row.pending,unassigned:row.unassigned,
    ...(row.oldest && {oldest:row.oldest}),follow:can(actor,'receive',site,queue)}
}

function summary(desk:Desk,row:Summary):DeskItem {
  if (!can(desk.actor,'receive',desk.site,desk.queue,subject(row)) ||
      row.expiresAt && !(Date.parse(row.expiresAt)>Date.now())) fail('NOT_FOUND')
  const owner = ownerOf(row)
  const state = row.status !== 'processing' ? row.status : !owner ? 'transfer' :
    row.state ?? (row.claimedAt ? 'claimed' : 'working')
  return {
    id:row.id,receipt:row.receipt.length>20 ? row.receipt.slice(0,11)+'…'+row.receipt.slice(-6) : '历史回执 #'+row.id,
    subject:row.formId ? row.title || '历史表单 #'+row.formId : desk.queue === 'supplier' ? '供方准入'
      : desk.queue === 'career' ? row.title || '应聘投递' : '商务咨询',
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
  const selection = source(desk)
  const {owner,columns,from,status} = selection
  const number = receipt.trim().toUpperCase()
  const match = number.includes('.') ? verifyReceipt(desk.req.payload.secret,desk.site,number) : number
  const orphans = filter === 'open' ? await orphanIds(desk,selection) : []
  const filters = {
    all:sql``, open:sql`AND (${status}='new' OR (${status}='processing' AND
      (COALESCE(${owner},0)=0 OR r.id IN (SELECT value FROM json_each(${JSON.stringify(orphans)})))))`,
    mine:sql`AND ${status}='processing' AND ${owner}=${desk.actor.id}`,
    reminders:sql`AND c.notification='sent' AND c.recipient_id=${desk.actor.id}`,
    failed:sql`AND c.notification IN ('pending','failed')`,closed:sql`AND ${status} IN ('resolved','archived')`,
  }
  const db = await database(desk.req,true)
  const rows = await db.all<Summary>(sql`SELECT ${columns} ${from} ${filters[filter]}
    ${number ? sql`AND r.receipt_no=${match}` : sql``}
    ORDER BY r.created_at DESC,r.id DESC LIMIT ${pageSize+1} OFFSET ${(page-1)*pageSize}`)
  return {kind:'intake-list',siteId:String(desk.site),queue:desk.queue,
    rows:rows.slice(0,pageSize).map(row => {
      const item = summary(desk,filter === 'open' ? {...row,assignedTo:0} : row)
      if (filter !== 'open' && filter !== 'mine') return item
      // The open query already resolves orphaned assignments in bulk.
      const unassigned = filter === 'open' && (row.status === 'processing' || unclaimed(row))
      const {claim,process,legacyProcessing} = caseRights(desk,row,unassigned)
      return {...item,actionable:claim || process || legacyProcessing}
    }),
    more:rows.length>pageSize}
}

export async function caseRow(desk:Desk,id:number):Promise<RecordRow> {
  const {columns,from} = source(desk)
  const extra = desk.queue === 'form'
    ? sql`r.submission_data AS submission,r.contact_phone AS phone,NULL AS internal,r.public_reply AS reply`
    : desk.queue === 'supplier'
    ? sql`r.contact_name AS contact,r.company_name AS company,r.phone,r.email,r.internal_notes AS internal,
        r.credit_code AS creditCode,r.supply_category AS supplyCategory,r.qualifications,r.review_note AS reviewNote,
        NULL AS reply`
    : sql`r.contact_name AS contact,r.company_name AS company,r.phone,r.email,r.message,r.internal_notes AS internal,
        r.company_address AS companyAddress,r.product_interest AS product,r.quantity_or_budget AS quantity,r.selection,r.attachment_note AS attachmentNote,
        r.public_reply AS reply`
  const db = await database(desk.req,true)
  const row = await firstRow<RecordRow>(db,sql`SELECT ${columns},${extra},c.snapshot,c.notes
    ${from} AND r.id=${id}`)
  if (!row) fail('NOT_FOUND')
  summary(desk,row)
  return row
}

export function revision(desk:Desk,row:Summary) {
  return signature('intake-case',{site:desk.site,queue:desk.queue,record:row.id,caseId:row.caseId,
    version:row.version,status:row.supplierStatus ?? row.status,
    updatedAt:row.updatedAt,owner:ownerOf(row),first:row.claimedBy,notice:row.notification,attempts:row.attempts})
}

export function permits(desk:Desk,row:Summary,action:'process'|'claim'|'assign'|'attachment') {
  return can(desk.actor,action,desk.site,desk.queue,subject(row))
}
function unclaimed(row:Summary) {
  return ownerOf(row) == null && !row.claimedAt && !row.claimedBy
}

// Use the original record (or form) scope before masking the owner for display.
function caseRights(desk:Desk,row:Summary,unassigned:boolean) {
  const process = row.status === 'processing' && ownerOf(row) === desk.actor.id && permits(desk,row,'process')
  const claim = permits(desk,row,'claim') && unassigned
  const legacyProcessing = !row.caseId && !claim && !process && permits(desk,row,'process') && (
    (desk.queue === 'form' && (row.status === 'new' || row.status === 'processing')) ||
    desk.queue === 'supplier' || (desk.queue === 'career' && row.status !== 'new' &&
      (ownerOf(row) == null || ownerOf(row) === desk.actor.id)))
  return {claim,process,legacyProcessing}
}

export async function available(desk:Desk,row:RecordRow) {
  const owner = ownerOf(row)
  if (row.status === 'new') return unclaimed(row)
  if (row.status !== 'processing') return false
  if (!owner) return true
  if (desk.queue !== 'form') return needsHandler(desk.req,owner,desk.site,desk.queue,row.id)
  const person = await accountForAssignment(desk.req,owner)
  return !can(person,'receive',desk.site,'form',subject(row)) ||
    !(can(person,'process',desk.site,'form',subject(row)) || can(person,'claim',desk.site,'form',subject(row)))
}

export async function successors(desk:Desk,row:RecordRow,to?:number) {
  const {req,actor,site,queue} = desk
  return (await handlers(req)).flatMap(user => (!to || to === user.id) && user.id !== actor.id &&
    can(user,'receive',site,queue,subject(row)) && can(user,'process',site,queue,subject(row))
    ? [{id:user.id,name:user.displayName}] : [])
}

type Snapshot = {
  purpose?:string; noticeVersion?:string; query?:boolean; placement?:string; version?:string; locale?:string
  form?:{id:number;updatedAt:string;fields:{name:string;label:string}[]}
  job?:{id:number; title:string; jobCode?:string|null; department:string; location:string
    employmentType?:keyof typeof employmentTypes|null; deadline:string; updatedAt:string}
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
  } else if (desk.queue === 'career') {
    // Never resolve a historical application against today's editable job.
    const job = source.job
    add('应聘岗位',job?.title ?? row.product)
    if (job) {
      add('岗位 ID',String(job.id)); add('岗位编号',job.jobCode)
      add('所属部门',job.department); add('工作地点',job.location)
      add('招聘类别',job.employmentType && employmentTypes[job.employmentType])
      add('投递截止日期',job.deadline); add('投递时岗位版本',job.updatedAt)
    }
    add('投递人',row.contact); add('毕业院校 / 现任职单位',row.company); add('电话',row.phone); add('邮箱',row.email)
    add('个人简介',row.message)
    if (permits(desk,row,'attachment')) add('附件备注',row.attachmentNote)
  } else if (desk.queue === 'supplier') {
    add('准入审核状态',row.supplierStatus && supplierStates[row.supplierStatus])
    add('供应商企业全称',row.company); add('统一社会信用代码',row.creditCode)
    add('主营供货大类',supplyCategories[row.supplyCategory] ?? row.supplyCategory)
    add('业务联系人',row.contact); add('联系电话',row.phone); add('企业邮箱',row.email)
    add('核心资质、体系证号及代表业绩',row.qualifications)
  } else {
    add('联系人',row.contact); add('单位',row.company); add('电话',row.phone); add('邮箱',row.email)
    add('公司地址',row.companyAddress)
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
  const unassigned = await available(desk,row)
  const {claim,process,legacyProcessing} = caseRights(desk,row,unassigned)
  const assign = process && desk.queue !== 'form' && permits(desk,row,'assign')
  const db = await database(desk.req,true)
  const attemptsLog = row.caseId ? await db.all<DeskDetail['attemptsLog'][number]>(sql`
    SELECT at,attempt,outcome FROM intake_attempts WHERE case_id=${row.caseId} ORDER BY attempt DESC`) : []
  const candidates = assign ? await successors(desk,row) : []
  const attachment = desk.queue !== 'form' && permits(desk,row,'attachment') ? await attachmentTicket(desk,row.id) : undefined
  const query = queryEnabled(row)
  const internal = desk.queue === 'supplier' && row.reviewNote
    ? [row.internal,'历史审核备注（仅内部可见）　'+row.reviewNote].filter(Boolean).join('\n') : row.internal
  return {
    ...summary(desk,unassigned ? {...row,assignedTo:0} : row),kind:'intake-detail',siteId:String(desk.site),queue:desk.queue,
    receipt:publicReceipt(desk.req.payload.secret,desk.site,row.receipt),revision:revision(desk,row),
    first:row.claimedBy,firstAt:row.claimedAt,owner:unassigned ? null : ownerOf(row),claim,legacyProcessing,process,assign,candidates,
    retry:(row.notification === 'failed' || row.notification === 'pending') && permits(desk,row,'process'),attemptsLog,
    fields:originalFields(desk,row),internal,query,reply:query ? row.reply : null,
    history:JSON.parse(row.notes ?? '[]'),attachment,
  }
}
