import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { fail, fields, id, key, positive, record, signature } from './command-utils'
import type { ExchangeCommand, ExchangeConfig, ExchangeInput, ExchangeMapping } from './exchange-contract'
import { exchangeDecision, exchangeStamp } from './exchange-input'
import { database, firstRow } from './store'

export type Check = {column:string;current:string;problem:string}
export type LocalRow = ExchangeMapping & {
  value:string;baseline:string;problem:string;attempts:number;closed?:'accepted'|'kept'|'unchanged'
}
type Sender = {actorId:string;authority:string}
export type LocalBatch = {
  batchId:string;updatedAt:string;fingerprint:string;eventId:string;rows:LocalRow[]
  sender:Sender;authorized:boolean
}
export type Adapter = {
  connectionId:string;ownerId:string;authority:string;config:ExchangeConfig
  paused:boolean;offline:boolean;revoked:boolean;basis:Map<string,string>
  batches:Map<string,LocalBatch>;latest:Map<string,LocalBatch>
}
type Event = {
  eventId:string;requestId:string;actorId:string;authority:string;connectionId:string
  action:ExchangeCommand['action']
}
export type Boundary = {siteId:string;transfer:number;epoch:number}

// Exit needs a count, never access to page values or source data. Old grants
// do not cross a transfer, even if the same enterprise later owns the site.
export async function exchangeCount(req:PayloadRequest,siteId:string,transfer:number,epoch:number):Promise<number> {
  const row = await firstRow<{total:number}>(await database(req,true),sql`
    SELECT COALESCE(SUM(CASE action WHEN 'exchange-configure' THEN 1 ELSE -1 END),0) AS total
    FROM builder_events WHERE site_id=${id(siteId)} AND id>${transfer}
      AND object_kind='exchange' AND action IN ('exchange-configure','exchange-revoke')
      AND outcome='success' AND json_extract(details,'$.epoch')=${epoch}
      AND json_extract(details,'$.transfer')=${transfer}`)
  if (!row || !Number.isSafeInteger(row.total) || row.total < 0) fail('RETRY_LATER')
  return row.total
}

export function batchFingerprint(input:ExchangeInput) {
  const rows = [...input.rows].sort((a,b) => a.column < b.column ? -1 : a.column === b.column ? 0 : 1)
  return signature('exchange-batch',{batchId:input.batchId,updatedAt:input.updatedAt,rows})
}
function checked(checks:Check[],column:string) {
  const check = checks.find(item => item.column === column)
  if (!check) fail('RETRY_LATER')
  return check
}
export function mappedBatch(adapter:Adapter,input:ExchangeInput,checks:Check[],eventId:string,sender:Sender):LocalBatch {
  const rows = input.rows.map(({column,value}):LocalRow => {
    const {problem,current} = checked(checks,column)
    const mapping = adapter.config.mappings.find(item => item.column === column)
    const baseline = adapter.basis.get(column)
    if (!mapping || baseline === undefined) fail('RETRY_LATER')
    return {...mapping,value,baseline,attempts:1,problem,
      ...(!problem && value === current && {closed:'unchanged' as const})}
  })
  return {batchId:input.batchId,updatedAt:input.updatedAt,fingerprint:batchFingerprint(input),eventId,rows,
    sender:{actorId:sender.actorId,authority:sender.authority},authorized:true}
}
function apply(adapter:Adapter,command:ExchangeCommand,checks:Check[],eventId:string,sender:Sender) {
  if (adapter.revoked) fail('RETRY_LATER')
  switch (command.action) {
    case 'configure':
    case 'preview': fail('RETRY_LATER')
    case 'pause': adapter.paused = true; return
    case 'resume': adapter.paused = false; return
    case 'offline': adapter.offline = true; return
    case 'online': adapter.offline = false; return
    case 'revoke': adapter.revoked = true; return
    case 'receive': {
      const batch = mappedBatch(adapter,command,checks,eventId,sender)
      if (adapter.batches.has(batch.batchId)) fail('RETRY_LATER')
      adapter.batches.set(batch.batchId,batch)
      for (const row of batch.rows) {
        adapter.latest.set(row.column,batch)
        if (row.closed === 'unchanged') adapter.basis.set(row.column,row.value)
      }
      return
    }
    default: {
      const batch = adapter.batches.get(command.batchId)
      if (!batch || !checks.length) fail('RETRY_LATER')
      for (const check of checks) {
        const row = batch.rows.find(item => item.column === check.column)
        if (!row || row.closed || batch !== adapter.latest.get(row.column) ||
            (command.column !== undefined && command.column !== row.column)) fail('RETRY_LATER')
        if (command.action === 'replay') {
          row.attempts++
          row.problem = check.problem
          if (!row.problem && row.value === check.current) row.closed = 'unchanged'
        } else {
          row.closed = command.action === 'keep' ? 'kept' : 'accepted'
        }
        if (row.closed) adapter.basis.set(row.column,row.closed === 'kept' ? check.current : row.value)
      }
    }
  }
}

type Stored = {
  id:number;request_id:string;actor_id:string;action:string;object_id:string
  from_rev:number;to_rev:number;details:string
}
export async function exchangeHistory(req:PayloadRequest,{siteId,transfer,epoch}:Boundary) {
  const rows = await (await database(req,true)).all<Stored>(sql`
    SELECT id,request_id,actor_id,action,object_id,from_rev,to_rev,details FROM builder_events
    WHERE site_id=${siteId} AND id>${transfer} AND object_kind='exchange' AND outcome='success'
      AND json_extract(details,'$.epoch')=${epoch} ORDER BY id`)
  const adapters = new Map<string,Adapter>()
  const events = new Map<string,Event>()
  let last = '0'
  for (const row of rows) {
    const data = record(JSON.parse(row.details))
    const command = exchangeDecision(data.command)
    if (data.siteId !== siteId || data.transfer !== transfer || data.epoch !== epoch ||
        row.action !== 'exchange-'+command.action || !Array.isArray(data.checks) ||
        positive(row.from_rev) > positive(row.to_rev)) fail('RETRY_LATER')
    const checks = data.checks.map(input => {
      const {column,current,problem} = fields(input,['column','current','problem'])
      if (typeof column !== 'string' || typeof current !== 'string' || typeof problem !== 'string') fail('RETRY_LATER')
      return {column,current,problem}
    })
    const authority = exchangeStamp(data.authority)
    const actorId = id(row.actor_id)
    const eventId = id(String(row.id))
    const connectionId = command.action === 'configure' ? eventId : command.connectionId
    if (command.action === 'configure') {
      const {action:_action,...config} = command
      if (row.object_id !== config.pageId) fail('RETRY_LATER')
      const basis = new Map(config.mappings.map(({column}) => [column,checked(checks,column).current]))
      adapters.set(connectionId,{connectionId,ownerId:actorId,authority,config,basis,paused:false,offline:false,
        revoked:false,batches:new Map(),latest:new Map()})
    } else {
      const adapter = adapters.get(connectionId)
      if (!adapter || row.object_id !== adapter.config.pageId) fail('RETRY_LATER')
      apply(adapter,command,checks,eventId,{actorId,authority})
    }
    events.set(eventId,{eventId,actorId,connectionId,authority,requestId:key(row.request_id),action:command.action})
    last = eventId
  }
  return {adapters,events,last}
}
