import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can, siteIds } from '../../access/policy'
import { fail, id, positive, record, type Obj } from './command-utils'
import { displayRights } from './news-state'
import { grantStamp, releaseAccess, releaseScope } from './publication-access'
import { releaseDigest } from './release-candidate'
import { scheduleZone, type ScheduleItem, type ScheduleReceipt, type ScheduleScope,
  type ScheduleState, type ScheduleTarget } from './schedule-contract'
import { database, firstRow } from './store'

export type PlanSource = {
  target:ScheduleTarget | {market:true;id:string;siteRevision:number;baseRevision:number;action:'publish'
    revisionSet:Record<string,number>;locales:['zh']}; timeZone:typeof scheduleZone; localTime:string; expiresLocal?:string
  grant:string; commitment:string; projection:string; executionKey:string
}
export type ScheduleRow = {
  id:number; site_id:string; actor_id:string; scope:ScheduleScope|'market'; object_id:string
  state:ScheduleState; run_at:string; expires_at:string|null; source:string; seal:string
  version:number; event_id:string; publication_event_id:string|null; changed_at:string; message:string|null
}

const clock = new Intl.DateTimeFormat('sv-SE',{timeZone:scheduleZone,year:'numeric',month:'2-digit',
  day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
export function instant(value:unknown,path:string) {
  if (typeof value==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) {
    const time = Date.parse(value+':00+08:00')
    if (Number.isFinite(time) && clock.format(time).replace(' ','T')===value) return new Date(time).toISOString()
  }
  fail('INVALID_PLAN',path,'请按北京时间填写有效日期和时间。')
}

export function scheduleObject(siteId:string,target:ScheduleTarget):{scope:ScheduleScope;objectId:string} {
  if ('scope' in target) return {scope:target.scope,objectId:target.scope==='page' ? target.targets[0].id : siteId}
  return target.action==='publish' ? {scope:'news',objectId:id(target.postId)} : {scope:'newsDisplay',objectId:siteId}
}

export function canSchedule(user:unknown,site:string,scope:ScheduleRow['scope'],objectId:string) {
  // Market schedules are private to the corresponding collection and
  // native object. The generic page/news desk has no such authority.
  if (scope==='market') return false
  if (!siteIds(user).includes(+site)) return false
  if (scope==='news') return can(user,'read',site,'posts',objectId) && can(user,'publish',site,'posts',objectId)
  if (scope==='newsDisplay') return objectId===site && displayRights(user,site).publishRules
  return (scope==='page' || objectId===site) &&
    releaseAccess(user,site,releaseScope(scope),scope==='page' ? objectId : undefined).publisher
}

export function replaySchedule(req:PayloadRequest,siteId:unknown,stored:Obj):ScheduleReceipt {
  const site = id(siteId), receipt = record(stored.receipt)
  if (receipt.siteId!==site || stored.grant!==grantStamp(req.user,site) ||
      !canSchedule(req.user,site,stored.scope as ScheduleScope,id(stored.objectId))) fail('DENIED')
  if (receipt.state!=='queued' && receipt.state!=='cancelled') fail('NOT_FOUND')
  return {siteId:site,scheduleId:id(receipt.scheduleId),version:positive(receipt.version),
    eventId:id(receipt.eventId),state:receipt.state}
}

export function planSeal(req:PayloadRequest,row:ScheduleRow) {
  return releaseDigest(req,{purpose:'schedule/v1',id:row.id,site:row.site_id,actor:row.actor_id,
    scope:row.scope,object:row.object_id,runAt:row.run_at,expiresAt:row.expires_at,source:row.source})
}
export function sourceOf(req:PayloadRequest,row:ScheduleRow) {
  if (planSeal(req,row)!==row.seal) fail('STALE')
  const source:PlanSource = JSON.parse(row.source)
  if ('market' in source.target) {
    if (row.scope!=='market' || row.object_id!==source.target.id || source.timeZone!==scheduleZone ||
        row.run_at!==source.localTime || (source.expiresLocal ?? null)!==row.expires_at ||
        row.expires_at && row.expires_at<=row.run_at) fail('STALE')
    return source
  }
  const {scope,objectId} = scheduleObject(row.site_id,source.target)
  if (row.scope!==scope || row.object_id!==objectId || source.timeZone!==scheduleZone ||
      instant(source.localTime,'/localTime')!==row.run_at ||
      (source.expiresLocal ? instant(source.expiresLocal,'/expiresLocal') : null)!==row.expires_at ||
      row.expires_at && (row.scope!=='news' || row.expires_at<=row.run_at)) fail('STALE')
  return source
}

export function scheduleItem(req:PayloadRequest,row:ScheduleRow):ScheduleItem {
  if (row.scope==='market') fail('DENIED')
  const source = sourceOf(req,row)
  const {target} = source
  const baseRevision = 'scope' in target
    ? target.revisionSet[(target.scope==='page' ? 'page/' : 'site/')+row.object_id] : target.baseRevision
  return {siteId:row.site_id,scheduleId:String(row.id),scope:row.scope,objectId:row.object_id,
    eventId:row.event_id,baseRevision,version:row.version,state:row.state,runAt:row.run_at,timeZone:source.timeZone,
    locales:source.target.locales,updatedAt:row.changed_at,expiresAt:row.expires_at ?? undefined,
    message:row.message ?? undefined,publicationEventId:row.publication_event_id ?? undefined}
}

export async function transitionSchedule(req:PayloadRequest,row:ScheduleRow,state:Exclude<ScheduleState,'queued'>,
  requestId:string,message?:string,publicationEventId?:string) {
  const db = await database(req)
  const time = new Date().toISOString()
  // Pausing and expiry are system decisions, including after the owner's
  // account is removed. They never perform writes on that person's behalf.
  const actor = state==='cancelled' ? String(req.user!.id) : row.actor_id
  const details = JSON.stringify({scope:row.scope,objectId:row.object_id,system:state!=='cancelled',
    runAt:row.run_at,expiresAt:row.expires_at,publicationEventId,message})
  const event = await firstRow<{id:number}>(db,sql`INSERT INTO builder_events
    (actor_id,site_id,action,object_kind,object_id,from_rev,to_rev,time,outcome,request_id,details)
    VALUES (${actor},${row.site_id},${'schedule-'+state},'schedule',${String(row.id)},${row.version},
      ${row.version+1},${time},${state==='paused'?'blocked':'success'},${requestId},${details}) RETURNING id`)
  if (!event) fail('RETRY_LATER')
  const next = await firstRow<ScheduleRow>(db,sql`UPDATE release_schedules SET
    state=${state},version=version+1,event_id=${String(event.id)},changed_at=${time},message=${message ?? null},
    publication_event_id=COALESCE(${publicationEventId ?? null},publication_event_id)
    WHERE id=${row.id} AND site_id=${row.site_id} AND state=${row.state} AND version=${row.version}
      AND seal=${row.seal} RETURNING *`)
  if (!next || next.version!==row.version+1 || next.state!==state) fail('STALE')
  return next
}
