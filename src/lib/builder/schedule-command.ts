import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { hasAction, siteIds } from '../../access/policy'
import { fail, fields, id, key, positive, record, signature, type Obj, type Reply } from './command-utils'
import { planNews } from './news-command'
import { planPublication } from './publication'
import { grantStamp } from './publication-access'
import { scheduleZone, type ScheduleList, type ScheduleReceipt } from './schedule-contract'
import { canSchedule, instant, planSeal, replaySchedule, scheduleItem, scheduleObject, transitionSchedule,
  type PlanSource, type ScheduleRow } from './schedule-records'
import { projectionScope } from './session'
import { appendEvent, beginRequest, completeRequest, database, firstRow } from './store'

function access(req:PayloadRequest,siteId:string) {
  if (!siteIds(req.user).includes(+siteId)) fail('NOT_FOUND')
  if (!['posts','sites','pages'].some(resource=>hasAction(req.user,'publish',siteId,resource))) fail('DENIED')
}

export async function readSchedules(req:PayloadRequest,siteId:string):Promise<ScheduleList> {
  access(req,siteId)
  const db = await database(req)
  const rows = await db.all<ScheduleRow>(sql`SELECT * FROM release_schedules WHERE site_id=${siteId}
    ORDER BY CASE WHEN state='queued' THEN 0 WHEN state='published' AND expires_at IS NOT NULL THEN 1 ELSE 2 END,
      CASE WHEN state='queued' THEN run_at END ASC,changed_at DESC,id DESC`)
  const items = rows.filter(row=>canSchedule(req.user,siteId,row.scope,row.object_id)).map(row=>scheduleItem(req,row))
  return {siteId,items}
}

async function enqueue(req:PayloadRequest,siteId:string,input:Obj,requestId:string) {
  const {timeZone,localTime,expiresLocal} = fields(input,['requestId','action','target','timeZone','localTime','expiresLocal'])
  if (timeZone!==scheduleZone || typeof localTime!=='string' || expiresLocal!==undefined && typeof expiresLocal!=='string')
    fail('FORMAT','/timeZone','请核对排期时区与时间。')
  const runAt = instant(localTime,'/localTime')
  const expiresAt = expiresLocal===undefined ? null : instant(expiresLocal,'/expiresLocal')
  const when = Date.parse(runAt)
  if (when<=Date.now() || expiresAt && expiresAt<=runAt)
    fail('INVALID_PLAN','/localTime','请选择未来的发布时间，截止时间应晚于发布时间。')
  const target = record(input.target)
  if ('scope' in target && expiresAt) fail('SCOPE_VIOLATION')
  const plan = 'scope' in target ? await planPublication(req,siteId,target,when)
    : await planNews(req,siteId,target,when,expiresAt ?? undefined)
  const {scope,objectId} = scheduleObject(siteId,plan.target)
  if (!canSchedule(req.user,siteId,scope,objectId)) fail('DENIED')
  const actorId = String(req.user!.id)
  const source:PlanSource = {target:plan.target,grant:grantStamp(req.user,siteId),
    commitment:plan.confirmation.commitment,projection:projectionScope(req),executionKey:randomUUID(),
    timeZone,localTime,expiresLocal}
  const db = await database(req)
  // All builder mutations use BEGIN IMMEDIATE. A concurrent reservation cannot
  // slip between this lookup and insertion, even with a different request key.
  if (await firstRow(db,sql`SELECT 1 FROM release_schedules WHERE site_id=${siteId} AND state='queued'
      AND scope=${scope} AND object_id=${objectId} LIMIT 1`))
    fail('STALE','/target','已有待执行的计划，请先查看或取消原计划。')
  const created = await firstRow<ScheduleRow>(db,sql`INSERT INTO release_schedules
    (site_id,actor_id,scope,object_id,state,run_at,expires_at,source,seal,event_id,changed_at,version)
    VALUES (${siteId},${actorId},${scope},${objectId},'queued',${runAt},${expiresAt},${JSON.stringify(source)},
      '','',${new Date().toISOString()},1) RETURNING *`)
  if (!created) fail('RETRY_LATER')
  const seal = planSeal(req,created)
  const event = await appendEvent(req,{actorId,siteId,requestId,action:'schedule-queued',objectKind:'schedule',
    objectId:String(created.id),fromRev:null,toRev:1,outcome:'success',
    details:JSON.stringify({scope,objectId,locales:plan.target.locales,timeZone,runAt,expiresAt})})
  const row = await firstRow<ScheduleRow>(db,sql`UPDATE release_schedules SET event_id=${event},seal=${seal}
    WHERE id=${created.id} AND site_id=${siteId} AND version=1 AND state='queued' RETURNING *`)
  if (!row || row.event_id!==event || row.seal!==seal) fail('RETRY_LATER')
  plan.confirmation.assertFresh()
  if (Date.now()>=when) fail('STALE','/localTime','发布时间已到，请重新核对时间。')
  return row
}

async function cancel(req:PayloadRequest,siteId:string,input:Obj,requestId:string) {
  const body = fields(input,['requestId','action','scheduleId','version'])
  const db = await database(req)
  const row = await firstRow<ScheduleRow>(db,sql`SELECT * FROM release_schedules
    WHERE id=${+id(body.scheduleId)} AND site_id=${siteId}`)
  if (!row) fail('NOT_FOUND')
  if (!canSchedule(req.user,siteId,row.scope,row.object_id)) fail('DENIED')
  if (row.version!==positive(body.version) || row.state!=='queued')
    fail('STALE','/version','计划状态已变化，请查看执行记录。')
  return transitionSchedule(req,row,'cancelled',requestId)
}

export async function writeSchedule(req:PayloadRequest,siteId:string,input:Obj):Promise<Reply> {
  access(req,siteId)
  if (input.action!=='schedule' && input.action!=='cancel') fail('FORMAT')
  const requestId = key(input.requestId), actorId = req.user!.id
  const operation = 'sites/'+siteId+'/schedules'
  const claim = await beginRequest(req,{actorId,requestId,operation,inputHash:signature(operation,input)})
  if (claim.state==='conflict') fail('KEY_REUSED')
  if (claim.state==='pending') return {status:202,body:{requestId,state:'pending'}}
  if (claim.state==='ready') return {status:200,body:replaySchedule(req,siteId,record(claim.result))}
  const row = input.action==='schedule' ? await enqueue(req,siteId,input,requestId) : await cancel(req,siteId,input,requestId)
  const receipt:ScheduleReceipt = {siteId,scheduleId:String(row.id),version:row.version,state:row.state,eventId:row.event_id}
  await completeRequest(req,{actorId,requestId,siteId,result:{kind:'schedule',scope:row.scope,objectId:row.object_id,
    grant:grantStamp(req.user,siteId),receipt}})
  return {status:200,body:receipt}
}
