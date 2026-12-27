import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { fail, fields, id, key, positive, record, type Obj } from './command-utils'
import { exitActions, exitChecks, type ExitAction, type ExitCommand, type ExitView } from './exit-contract'
import { parseMappings } from './exit-addresses'
import { database, firstRow } from './store'

export type Participant = {id:string; grant:string}
export type Plan = {
  sender:Participant; recipient:Participant; days:number; mappings:ExitView['mappings']
  packageId:string; binding:string; digest:string; inventory:ExitView['inventory']; counts:ExitView['counts']
}
type Row = {
  id:number; object_id:string; actor_id:string; request_id:string; action:string; outcome:string
  time:string; details:string; from_rev:number; to_rev:number
}
const actions = Object.keys(exitActions) as ExitAction[]
const checkKeys = Object.keys(exitChecks) as (keyof typeof exitChecks)[]
export const day = 86400000

function digest(value:unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) fail('FORMAT')
  return value
}
function windowDays(value:unknown) {
  const days = positive(value)
  if (days > 3650) fail('INVALID_PLAN','/days','请按已核定的恢复期填写 1 至 3650 天。')
  return days
}
function checks(value:unknown) {
  if (!Array.isArray(value) || value.length !== checkKeys.length || !checkKeys.every(name => value.includes(name))) {
    fail('INVALID_PLAN','/checks','请逐项核对域名、账号、旧链、接续与留存安排。')
  }
  return checkKeys
}
function decision(input:Obj):ExitCommand {
  const action = actions.find(name => input.action === name)
  if (!action) fail('FORMAT')
  switch (action) {
    case 'prepare':
      fields(input,['action','recipientId','days','mappings','equivalent'])
      if (input.equivalent !== true) fail('INVALID_PLAN','/mappings','请确认跳转两端内容等价，其余旧址标为下架。')
      return {action,recipientId:id(input.recipientId),days:windowDays(input.days),
        mappings:parseMappings(input.mappings),equivalent:true}
    case 'accept':
      fields(input,['action','digest','readable'])
      if (input.readable !== true) fail('INVALID_PLAN','/readable','请先核对可读内容与校验报告。')
      return {action,digest:digest(input.digest),readable:true}
    case 'close':
      fields(input,['action','checks'])
      return {action,checks:checks(input.checks)}
    default:
      fields(input,['action'])
      return {action}
  }
}
export function parseExit(input:unknown) {
  const {requestId,version,...rest} = record(input)
  return {requestId:key(requestId),version:digest(version),command:decision(rest)}
}

function party(value:unknown):Participant {
  const item = record(value)
  return {id:id(item.id),grant:digest(item.grant)}
}
function count(value:unknown) {
  return value === 0 ? 0 : positive(value)
}
function readPlan(data:Obj):Plan {
  const sender = party(data.sender), recipient = party(data.recipient)
  if (sender.id === recipient.id || data.equivalent !== true) fail('RETRY_LATER')
  const inventory = record(data.inventory), counts = record(data.counts)
  return {sender,recipient,days:windowDays(data.days),mappings:parseMappings(data.mappings),
    packageId:digest(data.packageId),binding:digest(data.binding),digest:digest(data.digest),
    counts:{entries:positive(counts.entries),assets:count(counts.assets),excluded:count(counts.excluded)},
    inventory:{domains:count(inventory.domains),aliases:count(inventory.aliases),
      certificates:count(inventory.certificates),connections:count(inventory.connections)}}
}
function timestamp(value:unknown) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString() !== value) fail('RETRY_LATER')
  return value
}
function event(row:Row,siteId:string,transfer:number) {
  const action = actions.find(name => row.action === 'offboard-'+name)
  const data = record(JSON.parse(row.details))
  if (!action || row.outcome !== 'success' || row.object_id !== siteId || row.id <= transfer ||
      data.siteId !== siteId || data.transfer !== transfer || row.to_rev !== row.from_rev ||
      data.revision !== positive(row.from_rev)) fail('RETRY_LATER')
  return {action,at:timestamp(row.time),eventId:String(positive(row.id)),accountId:id(row.actor_id),
    digest:digest(data.digest),requestId:key(row.request_id),grant:digest(data.grant),data}
}
const columns = sql`id,object_id,actor_id,request_id,action,outcome,time,details,from_rev,to_rev`

// Pausing a local adapter is the only operational effect of this exercise.
// A later rehearsal or a new owner cannot resurrect its old authorization.
export async function exchangeFence(req:PayloadRequest,siteId:string,transfer:number) {
  const row = await firstRow<Row>(await database(req),sql`
    SELECT ${columns} FROM builder_events WHERE site_id=${siteId} AND object_kind='offboard'
      AND id>${transfer} AND action IN ('offboard-close','offboard-reopen') ORDER BY id DESC LIMIT 1`)
  if (!row) return {blocked:false,epoch:0}
  const value = event(row,siteId,transfer)
  if (value.action === 'close') checks(value.data.checks)
  return {blocked:value.action === 'close',epoch:row.id}
}

export async function exitState(req:PayloadRequest,siteId:string,transfer:number) {
  const db = await database(req)
  const scope = sql`site_id=${siteId} AND object_kind='offboard' AND id>${transfer}`
  const recent = await db.all<Row>(sql`SELECT ${columns} FROM builder_events WHERE ${scope} ORDER BY id DESC LIMIT 30`)
  const events = recent.map(row => event(row,siteId,transfer))
  const history = events.map(({action,eventId,accountId,at,digest}) => ({action,eventId,accountId,at,digest}))
  const last = events[0]
  const fence = await exchangeFence(req,siteId,transfer)
  if (!last) return {history,last,fence,plan:null,planId:null,phase:'new' as const,recoverUntil:null,received:false}
  const first = await firstRow<Row>(db,sql`SELECT ${columns} FROM builder_events
    WHERE ${scope} AND action='offboard-prepare' ORDER BY id DESC LIMIT 1`)
  if (!first) fail('RETRY_LATER')
  const start = event(first,siteId,transfer)
  const plan = readPlan(start.data)
  if (start.accountId !== plan.sender.id || start.grant !== plan.sender.grant) fail('RETRY_LATER')
  // Read the current cycle only. Domain/account identifiers and download
  // contents are never stored in this trail.
  const changes = await db.all<Row>(sql`SELECT ${columns} FROM builder_events
    WHERE ${scope} AND id>${first.id} ORDER BY id`)
  let phase:ExitView['phase'] = 'prepared'
  let recoverUntil:string|null = null
  let received = false
  for (const row of changes) {
    const item = event(row,siteId,transfer)
    if (item.digest !== plan.digest || item.data.planId !== start.eventId) fail('RETRY_LATER')
    const sender = item.accountId === plan.sender.id && item.grant === plan.sender.grant
    const receiver = item.accountId === plan.recipient.id && item.grant === plan.recipient.grant
    const open:boolean = phase === 'prepared' || phase === 'accepted'
    if (item.action === 'download' && open && (sender || receiver)) {
      if (receiver) received = true
    } else if (item.action === 'accept' && phase === 'prepared' && received && receiver && item.data.readable === true) {
      phase = 'accepted'
    } else if (item.action === 'close' && phase === 'accepted' && sender) {
      checks(item.data.checks)
      recoverUntil = timestamp(item.data.recoverUntil)
      const duration = Date.parse(recoverUntil)-Date.parse(item.at)
      if (duration <= 0 || duration > plan.days*day) fail('RETRY_LATER')
      phase = 'closed'
    } else if (item.action === 'reopen' && phase === 'closed' && recoverUntil && item.at < recoverUntil) {
      phase = 'reopened'
    } else if (item.action === 'cancel' && open) {
      phase = 'cancelled'
    } else fail('RETRY_LATER')
  }
  if (fence.blocked !== (phase === 'closed')) fail('RETRY_LATER')
  return {history,last,fence,plan,planId:start.eventId,phase,recoverUntil,received}
}
