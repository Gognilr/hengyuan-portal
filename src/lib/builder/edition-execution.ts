import { isDeepStrictEqual } from 'node:util'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { CommandError, fail, fields, id, positive, type Obj } from './command-utils'
import type { Edition, EditionAction, EditionReceipt, EditionRow } from './edition-contract'
import { prepareEdition } from './edition-draft'
import { editionSlot, loadJob, rowActions, type Basis, type Item, type Job, type Report } from './edition-jobs'
import { editionLimits } from './edition-sites'
import { appendEvent, BuilderStoreError, database, firstRow } from './store'

// Only an exception from an authorized, selected row can request a failure
// receipt. The caller first lets the draft transaction unwind completely.
export class EditionAttemptError extends Error {
  constructor(readonly reason:'stale'|'invalid'|'interrupted') { super(reason) }
}

function attemptError(error:unknown):never {
  if (error instanceof CommandError || error instanceof BuilderStoreError) {
    if (error.code === 'DENIED' || error.code === 'LOGIN' || error.code === 'NOT_FOUND') throw error
    if (error.code === 'STALE') throw new EditionAttemptError('stale')
    if (error.code !== 'RETRY_LATER') throw new EditionAttemptError('invalid')
  }
  if (error && typeof error === 'object' && 'status' in error) {
    if ([401,403,404].includes(Number(error.status))) throw error
    if ([409,423].includes(Number(error.status))) throw new EditionAttemptError('stale')
  }
  throw new EditionAttemptError('interrupted')
}

async function binding(req:PayloadRequest,edition:Edition,item:Item) {
  const slot = editionSlot(edition,item)
  const row = await firstRow<{job_id:number|null;version:number;number:number|null;manifest:string|null}>(
    await database(req),sql`SELECT b.job_id,b.version,c.number,c.manifest
      FROM edition_bindings b LEFT JOIN edition_jobs j ON j.id=b.job_id
      LEFT JOIN edition_catalog c ON c.id=j.edition_id WHERE b.site_id=${+item.siteId} AND b.slot=${slot}`)
  const prior = row?.manifest ? (JSON.parse(row.manifest) as Pick<Edition,'spec'>).spec : undefined
  return {slot,generation:row?.version ?? 0,job:row?.job_id ?? null,number:row?.number,prior}
}

async function updateBinding(req:PayloadRequest,item:Item,previous:Awaited<ReturnType<typeof binding>>,jobId:number|null) {
  const {slot,generation} = previous
  const updated = await firstRow(await database(req),sql`INSERT INTO edition_bindings(site_id,slot,job_id,version)
    VALUES (${+item.siteId},${slot},${jobId},1) ON CONFLICT(site_id,slot) DO UPDATE
    SET job_id=excluded.job_id,version=version+1 WHERE version=${generation} RETURNING version`)
  if (!updated) fail('STALE')
}

type Outcome = {state:EditionRow['state'];report:Report}

function failed(item:Item,action:EditionAction,error:EditionAttemptError):Outcome {
  const restore = action === 'restore'
  const failedAction = action === 'retry' ? item.report.failedAction :
    action === 'apply' || action === 'pilot' ? action : undefined
  const issue = error.reason === 'stale' ? '稿件版本或编辑锁有变化。'
    : error.reason === 'invalid' ? '当前稿件不满足保存条件。' : '处理未完成，本站没有写入草稿。'
  return {state:restore ? 'applied' : 'failed',report:{
    ...item.report,attempts:item.report.attempts+1,failedAction,conflicts:[issue],
    message:restore ? '未恢复，请核对本站后重新选择恢复。' :
      failedAction ? '本站未采用，请核对差异后重试或跳过。' : '预检未完成，请重新预检。',
  }}
}

async function execute(req:PayloadRequest,job:Job,edition:Edition,item:Item,action:EditionAction):Promise<Outcome> {
  const restore = action === 'restore'
  const check = action === 'check'
  const spec = restore ? {...edition.spec,from:edition.spec.to,to:edition.spec.from} : edition.spec
  const {siteId,pageId,blockKey} = item
  const limits = await editionLimits(req,siteId,pageId)
  const prior = await binding(req,edition,item)
  const prepared = await prepareEdition(req,spec,{siteId,pageId,blockKey},restore)
  const {stamp,value,revision,siteRevision,details,conflicts} = prepared.report
  const before = item.report
  const basis:Basis = {stamp,revision,siteRevision,siteVersion:limits.siteVersion,
    pageVersion:limits.pageVersion,generation:prior.generation}
  const report:Report = {
    ...before,attempts:before.attempts+1,details,conflicts,value,failedAction:undefined,
    ...(!restore && {beforeRevision:revision,basis}),
  }
  const follows = prior.prior?.subject === spec.subject && prior.prior.to === value
  if (prior.number) details.push('上次采用版本 v'+prior.number+(follows ? '，当前设置一致。':'，本站设置已有调整。'))
  if (limits.locked) conflicts.push('站点或页面已锁版，请先联系本站管理员核对。')
  if (limits.paused) conflicts.push('本站已暂停，请先核对站点开放状态。')
  if (restore) {
    if (prior.job !== job.id || !follows || value !== spec.from) {
      conflicts.push('本位置已另行调整，不能覆盖较新的版式。请查看本站历史。')
    }
    if (stamp !== before.basis?.stamp) conflicts.push('原图位、依赖或版式已变化，请在本站核对原映射。')
    if (conflicts.length) {
      return {state:'applied',report:{...report,recovery:undefined,message:'未恢复，保留当前稿件。'}}
    }
    if (!isDeepStrictEqual(before.recovery,basis)) {
      return {state:'applied',report:{...report,recovery:basis,
        message:'当前稿件或锁版状态有变化，尚未恢复。请核对以上差异，再次确认恢复。'}}
    }
  } else {
    if (!check && !isDeepStrictEqual(before.basis,basis)) conflicts.push('预检后稿件、资源或锁版状态已变化，请重新预检。')
    if (conflicts.length) return {state:'conflict',report:{...report,message:'请保留本站改动，处理后重新预检或跳过。'}}
    if (value === spec.to) return {state:'skipped',report:{...report,message:'本站已是目标设置，已跳过，未写入。'}}
    if (check) return {state:'ready',report:{...report,message:'预检完成，请核对差异后选择本站。'}}
  }

  const saved = await prepared.commit(revision)
  await updateBinding(req,item,prior,restore ? before.previousJob ?? null : job.id)
  if (restore) return {state:'restored',report:{...report,restoredRevision:saved,recovery:undefined,
    message:'已按旧映射生成恢复草稿，请在本站预览并核对发布。'}}
  return {state:'applied',report:{...report,afterRevision:saved,
    previousJob:follows && prior.job ? prior.job : undefined,
    recovery:{...basis,revision:saved,siteRevision:pageId ? siteRevision : saved,generation:prior.generation+1},
    message:job.phase === 'pilot' ? '已生成试点草稿。请核对三端、空态和本站内容，再决定是否扩大范围。'
      : '已生成本站草稿，请到本站预览并核对发布。'}}
}

export async function operateRow(req:PayloadRequest,action:EditionAction,body:Obj,requestId:string,
  failure?:EditionAttemptError):Promise<EditionReceipt> {
  fields(body,['requestId','jobId','siteId','version','jobVersion'])
  const jobId = id(body.jobId)
  const siteId = id(body.siteId)
  const {job,edition,items} = await loadJob(req,jobId,siteId)
  const item = items[0]
  if (job.version !== positive(body.jobVersion) || item.version !== positive(body.version) ||
      !rowActions(req,job,edition,item).includes(action)) fail('STALE','/version','作业或本站结果已变化，请刷新。')

  let result:Outcome
  if (action === 'skip') result = {state:'skipped',report:{...item.report,message:'已跳过，保留本站当前稿件。'}}
  else if (failure) result = failed(item,action,failure)
  else {
    try { result = await execute(req,job,edition,item,action) }
    catch (error) { return attemptError(error) }
  }
  const {state,report} = result
  const db = await database(req)
  const now = new Date().toISOString()
  const row = await firstRow<{version:number}>(db,sql`UPDATE edition_targets SET state=${state},
    report=${JSON.stringify(report)},version=version+1,changed_at=${now}
    WHERE job_id=${job.id} AND site_id=${+siteId} AND version=${item.version} RETURNING version`)
  if (!row) fail('STALE')
  const wrote = state === 'restored' || state === 'applied' && item.state !== 'applied'
  const pilot = wrote && state === 'applied' && job.phase === 'pilot'
  const undoPilot = state === 'restored' && job.pilot_site === +siteId
  const change = pilot ? sql`pilot_site=${+siteId},version=version+1,` :
    undoPilot ? sql`pilot_site=NULL,phase='pilot',version=version+1,` : sql``
  const saved = await firstRow(db,sql`UPDATE edition_jobs SET ${change} changed_at=${now}
    WHERE id=${job.id} AND version=${job.version} AND paused=0 RETURNING id`)
  if (!saved) fail('STALE')
  const revision = state === 'restored' ? report.restoredRevision : report.afterRevision
  await appendEvent(req,{actorId:req.user!.id,siteId,requestId,action:'edition-'+action,
    objectKind:wrote ? (item.pageId ? 'page':'site') : 'edition-target',objectId:wrote ? item.pageId ?? siteId : jobId,
    fromRev:wrote ? revision! - 1 : item.version,toRev:wrote ? revision! : row.version,
    outcome:failure ? 'failed' : wrote ? 'success' : state === 'applied' ? 'blocked' : state,
    details:JSON.stringify({jobId,editionId:edition.id,state,attempt:report.attempts})})
  return {siteId,jobId,version:row.version,message:report.message}
}
