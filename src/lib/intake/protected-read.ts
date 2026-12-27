import { sql } from '@payloadcms/db-sqlite'
import { can, hasAction } from '../../access/policy'
import { verifyReceipt } from '../../access/receipt'
import { fail, fields, positive } from '../builder/command-utils'
import { database, firstRow } from '../builder/store'
import { handlers } from './rules'
import { protectedActions, type ProtectedAction, type ProtectedDetail, type ProtectedItem,
  type ProtectedPage } from './protected-contract'
import { verifyProtectedReceipt } from './protected-receipt'
import { handlesProtected, protectedAudit } from './protected-rules'
import { protectedWhere, type ProtectedDesk } from './protected-scope'
import { protectedTicket } from './protected-file'

type Summary = {
  id:number; receipt:string; state:ProtectedItem['state']; version:number
  createdAt:string; expiresAt:string|null; handler:number|null; recipient:number|null
}
export type ProtectedRecord = Summary & {
  first:number|null; internal:string|null; proposed:string|null; proposedBy:number|null; reply:string|null
  query:number|null; legacy:number|null; purpose:string|null; noticeVersion:string|null
  message:string; contact:string|null; phone:string|null; topic:string|null; previous:string|null
}

const columns = sql`c.id,c.receipt,c.state,c.version,c.owner_id AS handler,c.recipient_id AS recipient,
  c.created_at AS createdAt,c.expires_at AS expiresAt`
function item(desk:ProtectedDesk,row:Summary):ProtectedItem {
  const {actor,site,queue} = desk
  if (!can(actor,'receive',site,queue,row.id) || row.state === 'sealed' && !can(actor,'inspectSealed',site,queue,row.id)
      || row.expiresAt !== null && !(Date.parse(row.expiresAt)>Date.now())) fail('NOT_FOUND')
  return {
    id:row.id,state:row.state,createdAt:row.createdAt,expiresAt:row.expiresAt,revision:row.version,
    receipt:/^(?:CS|JB|TS)-\d{8}-[A-F0-9]{32}$/.test(row.receipt)
      ? row.receipt.slice(0,11)+'…'+row.receipt.slice(-6) : '历史回执 #'+row.id,
    mine:row.state==='working' && row.handler===actor.id,
    reminder:row.recipient===actor.id && (row.state==='new' || row.state==='working'),
  }
}

// The private desk accepts exact numbers only. A visitor signature supplied
// instead of the internal number must belong to this channel and owner.
function exact(desk:ProtectedDesk,value:string) {
  const text = value.trim().toUpperCase()
  if (!text.includes('.')) return text
  const {req,site,owner,queue} = desk
  if (text.startsWith('TS-')) return verifyReceipt(req.payload.secret,site,text)
  return verifyProtectedReceipt(req.payload.secret,site,owner,queue,'zh',text) ??
    verifyProtectedReceipt(req.payload.secret,site,owner,queue,'en',text)
}

const size = 20
// Expiry can happen without an account command. Include orphaned work in
// the same desk's claim pool, never in a general-purpose notification feed.
async function waitingForClaim(desk:ProtectedDesk) {
  const db = await database(desk.req)
  const assigned = await db.all<{id:number;handler:number}>(sql`
    SELECT c.id,c.owner_id AS handler FROM protected_cases c
    WHERE ${protectedWhere(desk)} AND c.state='working' AND c.owner_id>0`)
  if (!assigned.length) return []
  const people = new Map((await handlers(desk.req)).map(person => [person.id,person]))
  return assigned.flatMap(row => handlesProtected(people.get(row.handler),desk.site,desk.queue,row.id) ? [] : [row.id])
}

export async function protectedList(desk:ProtectedDesk,input:unknown,download=false):Promise<ProtectedPage> {
  const {site,actor,queue,req,configure,receive} = desk
  const {filter,receipt,page} = fields(input,['filter','receipt','page'])
  const sealed = receive && hasAction(actor,'inspectSealed',site,queue)
  const exportable = queue==='complaint' && can(actor,'receive',site,queue) && can(actor,'exportLedger',site,queue)
  if (download && (!exportable || filter==='sealed') || filter==='sealed' && !sealed) fail('DENIED')
  const unassigned = receive && filter==='new' ? await waitingForClaim(desk) : []
  const filters = {
    all:sql``,mine:sql`AND c.state='working' AND c.owner_id=${actor.id}`,
    new:sql`AND (c.state='new' OR (c.state='working' AND (c.owner_id IS NULL
      OR c.id IN (SELECT value FROM json_each(${JSON.stringify(unassigned)})))))`,
    resolved:sql`AND c.state='resolved'`,sealed:sql``,
    reminders:sql`AND c.state IN ('new','working') AND c.recipient_id=${actor.id}`,
  }
  if (typeof filter !== 'string' || !Object.hasOwn(filters,filter) || typeof receipt !== 'string' ||
      receipt.length>100 || positive(page)>1_000_000) fail('FORMAT')
  const base = {siteId:String(site),queue,configure,receive,exportable,sealed}
  if (!receive) return {...base,rows:[],more:false}
  const db = await database(req)
  const from = sql`FROM protected_cases c WHERE ${protectedWhere(desk)}
    AND ${filter==='sealed' ? sql`c.state='sealed'` : sql`c.state<>'sealed'`} ${filters[filter as keyof typeof filters]}
    ${receipt.trim() ? sql`AND c.receipt=${exact(desk,receipt)}` : sql``}`
  const rows = await db.all<Summary>(sql`SELECT ${columns} ${from}
    ORDER BY c.created_at DESC,c.id DESC LIMIT ${size+1} OFFSET ${(Number(page)-1)*size}`)
  const total = queue==='complaint' && filter!=='sealed' && !download
    ? (await firstRow<{n:number}>(db,sql`SELECT count(*) AS n ${from}`))?.n : undefined
  const selected = rows.slice(0,size).map(row => item(desk,filter==='new' ? {...row,state:'new',handler:null} : row))
  if (download) {
    for (const row of selected) await protectedAudit(req,site,queue,row.id,actor.id,'export')
  } else await protectedAudit(req,site,queue,null,actor.id,receipt.trim()?'lookup':'list')
  return {...base,rows:selected,more:rows.length>size,...(total!=null && {total})}
}

export async function protectedRecord(desk:ProtectedDesk,id:number) {
  const db = await database(desk.req)
  const row = await firstRow<ProtectedRecord>(db,sql`SELECT ${columns},c.first_by AS first,c.internal,
    c.proposed,c.proposed_by AS proposedBy,c.reply,c.legacy_id AS legacy,
    json_extract(c.snapshot,'$.query') AS query,json_extract(c.snapshot,'$.purpose') AS purpose,
    json_extract(c.snapshot,'$.noticeVersion') AS noticeVersion,
    COALESCE(c.message,i.message) AS message,i.product_interest AS topic,i.internal_notes AS previous,
    CASE WHEN c.anonymous=0 THEN COALESCE(c.contact_name,i.contact_name) END AS contact,
    CASE WHEN c.anonymous=0 THEN COALESCE(c.phone,i.phone) END AS phone
    FROM protected_cases c LEFT JOIN inquiries i ON i.id=c.legacy_id AND i.site_id=c.site_id AND i.category='complaint'
    WHERE c.id=${id} AND ${protectedWhere(desk)}`)
  if (!row) fail('NOT_FOUND')
  item(desk,row)
  return row
}

export async function caseRights(desk:ProtectedDesk,row:ProtectedRecord) {
  const {site,queue,actor,req} = desk
  const actions:ProtectedAction[] = []
  const candidates:ProtectedDetail['candidates'] = []
  const process = can(actor,'process',site,queue,row.id)
  if (row.state==='sealed') {
    if (process && can(actor,'inspectSealed',site,queue,row.id)) actions.push('note')
    return {actions,candidates}
  }
  // Restrict immediately, even before the first claim. Never forward a copy.
  if (process) actions.push('seal')
  if (row.state==='resolved') return {actions,candidates}
  const working = row.state==='working' && row.handler===actor.id
  const mayAssign = working && process && can(actor,'assign',site,queue,row.id)
  const people = mayAssign || row.handler && !working ? await handlers(req) : []
  const valid = (person:unknown) => handlesProtected(person,site,queue,row.id)
  if (!working && process && can(actor,'claim',site,queue,row.id) &&
      (!row.handler || !valid(people.find(user => user.id===row.handler)))) actions.push('claim')
  const answer = queue==='complaint' && row.query===1 && !row.legacy
  if (working && process) {
    actions.push('note','resolve')
    if (answer) actions.push('propose')
    if (mayAssign) {
      actions.push('assign')
      for (const user of people) {
        if (user.id!==actor.id && valid(user)) candidates.push({id:user.id,name:user.displayName})
      }
    }
  }
  if (answer && row.proposed && row.proposedBy && row.proposedBy!==actor.id &&
      can(actor,'reviewReply',site,queue,row.id)) actions.push('approve')
  return {actions,candidates}
}

const labels:Record<string,string> = {
  ...protectedActions,submit:'已收件',query:'回执核验',handover:'岗位交接',file:'读取附件',
  detail:'核阅',blocked:'已拦截不合规转交',cleanup:'到期清理',export:'导出脱敏台账',
}
export async function protectedDetail(desk:ProtectedDesk,id:number):Promise<ProtectedDetail> {
  const row = await protectedRecord(desk,id)
  const {req,actor,site,queue} = desk
  const {actions,candidates} = await caseRights(desk,row)
  const attachment = await protectedTicket(desk,id)
  await protectedAudit(req,site,queue,id,actor.id,'detail')
  const db = await database(req)
  const history = await db.all<ProtectedDetail['history'][number]>(sql`
    SELECT actor,action,at,target AS "to" FROM protected_audit
    WHERE case_id=${id} AND site_id=${site} AND queue=${queue} ORDER BY id DESC LIMIT 100`)
  const values:ProtectedDetail['fields'] = []
  for (const [label,value] of [['收件用途',row.purpose],['告知版本',row.noticeVersion],['联系人',row.contact],
    ['联系电话',row.phone],['事项',row.topic],['详细说明',row.message],['历史内注',row.previous]]) {
    if (value && label) values.push({label,value})
  }
  const summary = item(desk,row)
  // The handler may refer to the internal number, never to a visitor's signed credential.
  return {...summary,receipt:row.legacy ? summary.receipt : row.receipt,
    siteId:String(site),queue,fields:values,actions,candidates,first:row.first,owner:row.handler,
    internal:row.internal,proposed:row.proposed,reply:row.reply,attachment,
    history:history.map(event => ({...event,action:labels[event.action] ?? '办理记录'}))}
}
