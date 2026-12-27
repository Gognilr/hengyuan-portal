import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { fail, fields, id, key, language, positive, record, signature } from './command-utils'
import { monitorActions, monitorCauses, monitorDevices, monitorMeasures, monitorPaths, monitorPoints,
  monitorQueues, monitorResults, monitorReviews, monitorSources, type MonitorObservation,
  type MonitorSample, type NotificationSummary } from './monitor-contract'
import { database, firstRow } from './store'

export type Channel = NotificationSummary['channel']
export type Decision =
  | {action:'observe';observation:MonitorObservation}
  | {action:'claim'|'resolve'}
  | {action:'mitigate';measure:keyof typeof monitorMeasures}
  | {action:'verify';passed:boolean}
  | {action:'review';improvement:keyof typeof monitorReviews}
export type MonitorEvent = {
  id:string; at:string; revision:number; actorId:string; authority:string; requestId:string
  incidentId:string; decision:Decision; channel:Channel|null; failed:string[]; points:string[]
  since:string|null; evidence:string|null; deliveredAt:string|null
}
export type Observed = MonitorEvent & {sample:MonitorSample}

function option<T extends object>(labels:T,value:unknown):keyof T {
  if (typeof value !== 'string' || !Object.hasOwn(labels,value)) fail('FORMAT')
  return value as keyof T
}
export function digest(value:unknown) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) fail('FORMAT')
  return value
}
function measurement(input:unknown,allowed:boolean,shift=false) {
  if (input === null) return null
  if (!allowed || typeof input !== 'number' || !Number.isFinite(input) || input < 0 ||
      (shift ? input > 100 : input > 600000 || !Number.isInteger(input))) fail('FORMAT')
  return input
}
function observation(input:unknown):MonitorObservation {
  const data = fields(input,['path','source','device','locale','point','cause','result','lcp','inp','cls'])
  const path = option(monitorPaths,data.path)
  const source = option(monitorSources,data.source)
  const point = option(monitorPoints,data.point)
  const cause = option(monitorCauses,data.cause)
  const result = option(monitorResults,data.result)
  if (cause !== 'single' && (source !== 'synthetic' || point !== (cause === 'sharedEdge' ? 'edge' : 'alternate'))) fail('FORMAT')
  const measured = source === 'synthetic' && (result === 'pass' || result === 'fail')
  return {path,source,point,cause,result,locale:language(data.locale),device:option(monitorDevices,data.device),
    lcp:measurement(data.lcp,measured),inp:measurement(data.inp,measured),cls:measurement(data.cls,measured,true)}
}
function decision(input:unknown):Decision {
  const body = record(input)
  const action = option(monitorActions,body.action)
  switch (action) {
    case 'observe':
      fields(body,['action','observation'])
      return {action,observation:observation(body.observation)}
    case 'mitigate':
      fields(body,['action','measure'])
      return {action,measure:option(monitorMeasures,body.measure)}
    case 'verify':
      fields(body,['action','passed'])
      if (typeof body.passed !== 'boolean') fail('FORMAT')
      return {action,passed:body.passed}
    case 'review':
      fields(body,['action','improvement'])
      return {action,improvement:option(monitorReviews,body.improvement)}
    default:
      fields(body,['action'])
      return {action}
  }
}
export function parseMonitorCommand(input:unknown) {
  const {requestId,version,incidentId,...action} = record(input)
  const command = decision(action)
  if (command.action === 'observe' && incidentId !== undefined) fail('FORMAT')
  return {requestId:key(requestId),version:digest(version),command,
    incidentId:command.action === 'observe' ? null : digest(incidentId)}
}

export function conditionKey({path,source,point,cause,locale,device}:MonitorObservation) {
  return [path,source,point,cause,locale,device].join('/')
}
// Sharing is explicit and restricted to the two local exercise fixtures.
// A matching failure description or a nearby publication is never a cause.
export function groupId(siteId:string,transfer:number,item:MonitorObservation|Channel) {
  const group = typeof item === 'string' ? 'notification/'+item :
    item.cause === 'single' ? conditionKey(item) : item.cause
  return signature('monitor-group',{siteId,transfer,group})
}

type Row = {
  id:number; actor_id:string; request_id:string; action:string; object_id:string; time:string
  from_rev:number; to_rev:number; outcome:string; details:string
}
function timestamp(value:unknown) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString() !== value) fail('RETRY_LATER')
  return value
}
function readEvent(row:Row,siteId:string,transfer:number):MonitorEvent {
  const data = record(JSON.parse(row.details))
  const change = decision(data.decision)
  const channel = data.channel === null ? null : option(monitorQueues,data.channel)
  const incidentId = digest(row.object_id)
  if (data.transfer !== transfer || row.outcome !== 'success' || data.siteId !== siteId ||
      row.from_rev !== row.to_rev || row.action !== 'monitor-'+change.action || !Array.isArray(data.failed) ||
      !Array.isArray(data.points) || (!channel && data.failed.length) ||
      (channel && (data.points.length || incidentId !== groupId(siteId,transfer,channel))) ||
      (change.action === 'observe' && (channel || incidentId !== groupId(siteId,transfer,change.observation)))) fail('RETRY_LATER')
  return {id:id(String(row.id)),actorId:id(row.actor_id),requestId:key(row.request_id),at:timestamp(row.time),
    incidentId,revision:positive(row.to_rev),authority:digest(data.authority),decision:change,channel,
    failed:data.failed.map(digest),points:data.points.map(value => id(value)),
    since:data.since === null ? null : timestamp(data.since),
    deliveredAt:data.deliveredAt === null ? null : timestamp(data.deliveredAt),
    evidence:data.evidence === null ? null : digest(data.evidence)}
}
export async function monitorEvents(req:PayloadRequest,siteId:string,transfer:number) {
  const db = await database(req,true)
  const rows = await db.all<Row>(sql`
    SELECT id,actor_id,request_id,action,object_id,time,from_rev,to_rev,outcome,details
    FROM builder_events WHERE site_id=${siteId} AND object_kind='monitor' AND id>${transfer} ORDER BY id`)
  // Page publications and withdrawals may change the live task without a
  // site draft revision change. Fence evidence against both generations.
  const release = await firstRow<{stamp:number}>(db,sql`
    SELECT COALESCE(MAX(id),0) AS stamp FROM builder_events WHERE site_id=${siteId} AND id>${transfer}
    AND outcome='success' AND (action='publish' OR action LIKE '%-publish' OR action LIKE '%-withdraw'
      OR action IN ('withdraw','page-unpublish','brand','domain-switch','domain-activateAlias','domain-detach',
        'domain-rollback','news-publishRules','edition-apply','edition-pilot','edition-restore'))`)
  if (!release || !Number.isSafeInteger(release.stamp)) fail('RETRY_LATER')
  const events:MonitorEvent[] = []
  const observations:Observed[] = []
  for (const row of rows) {
    const event = readEvent(row,siteId,transfer)
    events.push(event)
    if (event.decision.action === 'observe') {
      const sample = {...event.decision.observation,id:event.id,at:event.at,revision:event.revision}
      observations.push({...event,sample})
    }
  }
  return {events,observations,release:release.stamp}
}
