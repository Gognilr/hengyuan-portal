import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import { createLocalReq, type Payload, type PayloadRequest } from 'payload'
import { currentAccount } from '../../access/current'
import { accountPolicy, can } from '../../access/policy'
import { withScheduledExecution } from '../../access/scheduled'
import { withStudioAction } from '../../access/tenantAccess'
import { CommandError, fail, id, record } from './command-utils'
import { writeNews } from './news-command'
import { writeMarket } from './market-command'
import { closeMarketWindow } from './market-schedule'
import { publish } from './publication'
import { grantStamp, responsible } from './publication-access'
import { withVersionAuthors } from './publication-authors'
import { write } from './request'
import { canSchedule, sourceOf, transitionSchedule, type ScheduleRow } from './schedule-records'
import { BuilderStoreError, database, firstRow, readRequest, withBuilderTransaction } from './store'

type Due = Pick<ScheduleRow,'id'|'version'|'state'>

async function pending(req:PayloadRequest,task:Due) {
  return firstRow<ScheduleRow>(await database(req),sql`SELECT * FROM release_schedules
    WHERE id=${task.id} AND state=${task.state} AND version=${task.version}`)
}

// The deadline lives on the published post. Anonymous reads already enforce
// it even if this process was down, the actor left or the site was paused.
// A new publication may have renewed the term. Never modify a newer draft.
async function closeWindow(req:PayloadRequest,row:ScheduleRow) {
  if (row.scope==='market') return closeMarketWindow(req,row)
  if (!row.expires_at || !(Date.parse(row.expires_at)<=Date.now()) || row.scope!=='news') return
  const post = await firstRow<{public_until:string|null}>(await database(req),sql`
    SELECT public_until FROM posts WHERE site_id=${+row.site_id} AND id=${+row.object_id}
      AND category IN ('company_news','industry_news') AND _status='published'`)
  const ended = post?.public_until===row.expires_at
  await transitionSchedule(req,row,ended ? 'expired' : 'superseded',randomUUID(),
    ended ? '公开期限已到，访客入口已关闭。' : '原公开版本已撤回或已重新核定期限。')
}

async function execute(req:PayloadRequest,row:ScheduleRow) {
  const source = sourceOf(req,row)
  const {site_id:siteId,actor_id:actorId,scope,object_id:objectId,expires_at:expiresAt} = row
  if (!(Date.parse(row.run_at)<=Date.now())) return
  if (expiresAt && !(Date.now()<Date.parse(expiresAt))) {
    await transitionSchedule(req,row,'expired',source.executionKey,'到达截止时间，未执行发布。')
    return
  }
  const actor = await responsible(req,actorId)
  function entitled(user:unknown) {
    if (process.env.PORTAL_BUILDER_V1!=='1' || grantStamp(user,siteId)!==source.grant ||
        scope!=='market' && (!canSchedule(user,siteId,scope,objectId) ||
          expiresAt && !can(user,'withdraw',siteId,'posts',objectId)))
      fail('DENIED')
  }
  if (!actor || String(actor.id)!==actorId) fail('DENIED')
  entitled(actor)
  req.user = {...actor,collection:'users'}
  const {target,executionKey:requestId} = source
  await withScheduledExecution(req,{actorId,siteId,version:accountPolicy(actor).version,
    transaction:req.transactionID,scheduleId:String(row.id),projection:source.projection,
    commitment:source.commitment,expiresAt:expiresAt ?? undefined},async()=>{
    const account = await currentAccount(req)
    if (!account) fail('DENIED')
    req.user = account
    entitled(account)
    // Publication, its ordinary receipt and the plan transition share one
    // physical write transaction. A queued row with an existing execution
    // receipt is inconsistent and must never be dispatched a second time.
    if (await readRequest(req,{actorId,requestId})) fail('STALE')
    const body = {...target,requestId}
    const result = 'market' in target
      ? await writeMarket(req,siteId,{id:target.id,siteRevision:target.siteRevision,baseRevision:target.baseRevision,
          action:target.action,revisionSet:target.revisionSet,requestId})
      : 'scope' in target
      ? await withVersionAuthors(req,()=>write(req,'sites/'+siteId+'/publish',body,{
        siteId,kind:target.scope==='page'?'page':'site',objectId,action:'publish',first:target.scope==='first',
        ...((target.scope==='navigation'||target.scope==='footer') && {settings:true as const}),
      },k=>withStudioAction(req,'publish',()=>publish(req,siteId,body,k))))
      : await writeNews(req,siteId,body)
    if (result.status!==200) fail('RETRY_LATER')
    const eventId = id(record(result.body).eventId)
    await transitionSchedule(req,row,'published',requestId,undefined,eventId)
    entitled(await currentAccount(req))
    if (expiresAt && !(Date.now()<Date.parse(expiresAt))) fail('STALE')
  })
}

function pauseMessage(error:unknown) {
  const code = error instanceof CommandError || error instanceof BuilderStoreError ? error.code : undefined
  if (code==='DENIED' || code==='LOGIN') return '发布授权已变化或到期，请由当前有权人员重新核对。'
  if (code==='NOT_FOUND') return '站点或来源已不可用，请重新核对范围和权限。'
  if (code==='PUBLISH_BLOCKED' || code==='INVALID_PLAN') return '发布检查未通过，请核对站点、原稿和素材有效期。'
  if (code && code!=='RETRY_LATER') return '版本、来源、核对记录或授权已变化，请重新检查。'
  return '执行中断，未发现已生效的回执。请重新检查后安排。'
}

export async function processDueSchedules(payload:Payload) {
  if (process.env.PORTAL_BUILDER_V1!=='1') return
  const now = new Date().toISOString()
  const due = await payload.db.drizzle.all<Due>(sql`SELECT id,version,state FROM release_schedules
    WHERE (state='queued' AND run_at<=${now}) OR
          (state='published' AND expires_at IS NOT NULL AND expires_at<=${now})
    ORDER BY CASE WHEN state='queued' THEN run_at ELSE expires_at END,id LIMIT 32`)
  for (const task of due) {
    try {
      const local = await createLocalReq({fallbackLocale:false},payload)
      await withBuilderTransaction(local,async req=>{
        const row = await pending(req,task)
        if (!row) return
        if (row.state==='published') await closeWindow(req,row)
        else if (row.state==='queued') await execute(req,row)
      })
    } catch (error) {
      // The commit may have succeeded even if the driver lost its reply.
      // Re-read the original version under a new lock before recording failure.
      // A busy database or a failed expiry receipt can wait for the next tick.
      if (task.state!=='queued' || error instanceof BuilderStoreError && error.code==='RETRY_LATER') continue
      const local = await createLocalReq({fallbackLocale:false},payload)
      await withBuilderTransaction(local,async req=>{
        const row = await pending(req,task)
        if (row) await transitionSchedule(req,row,'paused',randomUUID(),pauseMessage(error))
      })
    }
  }
}
