import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { fail } from './command-utils'
import { ends, starts } from './market-input'
import type { MarketContext, MarketRow } from './market-records'
import { grantStamp } from './publication-access'
import { scheduleZone } from './schedule-contract'
import { planSeal, sourceOf, transitionSchedule, type PlanSource, type ScheduleRow } from './schedule-records'
import { projectionScope } from './session'
import { database, firstRow } from './store'

// Market times are part of the approved source, not a second time picker.
// Both immediate and future publications share the existing expiry worker.
export async function marketPlan(req:PayloadRequest,ctx:MarketContext,row:MarketRow,eventId:string,
  commitment:string,revisionSet:Record<string,number>,queued:boolean) {
  const {siteId} = ctx, {id,revision,work} = row
  const runAt = starts(work.draft), expiresAt = ends(work.draft) || null
  if (!queued && !expiresAt) return
  const source:PlanSource = {timeZone:scheduleZone,localTime:runAt,expiresLocal:expiresAt ?? undefined,
    target:{market:true,action:'publish',id,siteRevision:ctx.siteRevision,baseRevision:revision,locales:['zh'],revisionSet},
    projection:projectionScope(req),executionKey:randomUUID(),grant:grantStamp(req.user,siteId),commitment}
  const db = await database(req)
  if (await firstRow(db,sql`SELECT 1 FROM release_schedules WHERE site_id=${siteId} AND scope='market'
      AND object_id=${id} AND state='queued'`)) fail('STALE')
  const created = await firstRow<ScheduleRow>(db,sql`INSERT INTO release_schedules
    (site_id,actor_id,scope,object_id,state,run_at,expires_at,source,seal,event_id,publication_event_id,changed_at,version)
    VALUES (${siteId},${String(req.user!.id)},'market',${id},${queued?'queued':'published'},${runAt},${expiresAt},
      ${JSON.stringify(source)},'',${eventId},${queued?null:eventId},${new Date().toISOString()},1) RETURNING *`)
  if (!created) fail('RETRY_LATER')
  const seal = planSeal(req,created)
  if (!await firstRow(db,sql`UPDATE release_schedules SET seal=${seal} WHERE id=${created.id}
      AND site_id=${siteId} AND seal='' RETURNING id`)) fail('RETRY_LATER')
}

export async function closeMarketWindow(req:PayloadRequest,row:ScheduleRow) {
  if (!row.expires_at || Date.parse(row.expires_at)>Date.now()) return
  const {target} = sourceOf(req,row)
  if (!('market' in target)) fail('STALE')
  const current = await firstRow<{revision:number}>(await database(req),sql`
    SELECT json_extract(content,'$.liveRevision') revision FROM market_records
      WHERE site_id=${row.site_id} AND record_key=${row.object_id}`)
  const ended = current?.revision===target.baseRevision+1
  await transitionSchedule(req,row,ended?'expired':'superseded',randomUUID(),
    ended ? '公开期限已到，按核准范围保留历史或停止展示。' : '该版已撤回或被后续核准版本替代。')
}
