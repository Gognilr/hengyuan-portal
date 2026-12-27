import { createHmac } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can, hasPlatform, pageHistoryAccess, scopes } from '../../access/policy'
import { validSlug } from '../site/routes'
import { fail, fields, id, positive, type Obj } from './command-utils'
import { editionById, editionOffset, editionOption } from './edition-catalog'
import type { Edition, EditionAction, EditionJob, EditionReceipt, EditionRow, EditionTarget } from './edition-contract'
import { inspectEdition } from './edition-draft'
import { editionLimits, reserveEditions } from './edition-sites'
import { projectionScope } from './session'
import { database, firstRow } from './store'

export type Job = {
  id:number; edition_id:number; edition_version:number; owner_id:number; version:number
  phase:'pilot'|'batch'; paused:number; pilot_site:number|null; changed_at:string
}
export type Basis = {
  stamp:string;revision:number;siteRevision:number;siteVersion:number;pageVersion:number;generation:number
}
export type Report = Pick<EditionRow,'details'|'conflicts'|'message'|'value'|'attempts'|
  'beforeRevision'|'afterRevision'|'restoredRevision'> & {
  basis?:Basis; recovery?:Basis; failedAction?:'pilot'|'apply'; previousJob?:number
}
export type Item = EditionTarget & {
  version:number; state:EditionRow['state']; name:string; report:Report; changedAt:string
}
type StoredItem = {
  site_id:number; page_id:number|null; block_key:string|null; version:number; state:EditionRow['state']
  name:string; changed_at:string; report:string
}
export function fleet(req:PayloadRequest) {
  if (!hasPlatform(req.user,'fleet')) fail('DENIED')
}

// Apply the same site, page, and whole-language intersections before COUNT,
// pagination and row projection. A platform duty never expands a site grant.
function visibleTargets(req:PayloadRequest) {
  fleet(req)
  const sites = scopes(req.user,'configure','sites').map(g => g.site)
  function pageScope(action:'edit'|'arrange'|'preview') {
    const grants = scopes(req.user,action,'pages').filter(g => !g.locale)
    const all = grants.filter(g => !g.objectId).map(g => g.site)
    const some = grants.filter(g => g.objectId).map(g => g.site+'/'+g.objectId)
    return sql`(t.site_id IN (SELECT value FROM json_each(${JSON.stringify(all)}))
      OR (t.site_id||'/'||t.page_id) IN (SELECT value FROM json_each(${JSON.stringify(some)})))`
  }
  return sql`t.site_id IN (SELECT value FROM json_each(${JSON.stringify(sites)}))
    AND EXISTS (SELECT 1 FROM sites s WHERE s.id=t.site_id AND s.design_version='v1')
    AND (t.page_id IS NULL OR (${pageScope('edit')} AND ${pageScope('arrange')} AND ${pageScope('preview')}
      AND EXISTS (SELECT 1 FROM pages p WHERE p.id=t.page_id AND p.site_id=t.site_id)))`
}

export function mayRestore(req:PayloadRequest,target:EditionTarget) {
  return target.pageId ? pageHistoryAccess(req.user,target.siteId,target.pageId).restore
    : can(req.user,'restore',target.siteId,'sites',target.siteId)
}

export async function loadJob(req:PayloadRequest,jobId:string,siteId?:string) {
  const visible = visibleTargets(req)
  const db = await database(req)
  const job = await firstRow<Job & {size:number}>(db,sql`SELECT j.*,
    (SELECT COUNT(*) FROM edition_targets t WHERE t.job_id=j.id) AS size
    FROM edition_jobs j WHERE j.id=${+jobId}`)
  if (!job) fail('NOT_FOUND')
  const rows = await db.all<StoredItem>(sql`SELECT t.*,COALESCE(NULLIF(l.name,''),s.slug,'站点 '||s.id) AS name
    FROM edition_targets t JOIN sites s ON s.id=t.site_id
      LEFT JOIN sites_locales l ON l._parent_id=s.id AND l._locale='zh'
    WHERE t.job_id=${job.id} AND ${siteId ? sql`t.site_id=${+siteId}` : sql`1`} AND ${visible}
    ORDER BY t.site_id`)
  if (!rows.length) fail('NOT_FOUND')
  const items = rows.map((r):Item => ({
    siteId:String(r.site_id),...(r.page_id && {pageId:String(r.page_id)}),...(r.block_key && {blockKey:r.block_key}),
    name:r.name,version:r.version,state:r.state,changedAt:r.changed_at,report:JSON.parse(r.report) as Report,
  }))
  const edition = await editionById(req,String(job.edition_id))
  return {job,edition,items,full:job.size === items.length}
}

export function available(job:Job,edition:Edition) {
  return edition.state === 'published' && job.edition_version === edition.version
}

export function rowActions(req:PayloadRequest,job:Job,edition:Edition,item:Item):EditionAction[] {
  if (job.paused || item.state === 'skipped' || item.state === 'restored') return []
  if (item.state === 'applied') return mayRestore(req,item) ? ['restore'] : []
  if (!available(job,edition)) return ['skip']
  const result:EditionAction[] = ['check','skip']
  const operation = job.phase === 'batch' ? 'apply' : job.pilot_site === null ? 'pilot' : undefined
  if (operation && item.state === 'ready') result.push(operation)
  if (operation && item.state === 'failed' && item.report.failedAction === operation) result.push('retry')
  return result
}

function jobView(data:Awaited<ReturnType<typeof loadJob>>):EditionJob {
  const {job,items,edition,full} = data
  const pilot = items.find(item => +item.siteId === job.pilot_site && item.state === 'applied')
  const pending = items.filter(t => ['pending','ready','conflict','failed'].includes(t.state)).length
  return {
    id:String(job.id),edition,version:job.version,owner:'账号 #'+job.owner_id,phase:job.phase,
    paused:!!job.paused,changedAt:job.changed_at,...(pilot && {pilotSiteId:pilot.siteId}),
    total:items.length,done:items.filter(t => t.state === 'applied' || t.state === 'restored').length,
    failed:items.filter(t => t.state === 'failed').length,pending,canManage:full,
    canExpand:full && !job.paused && available(job,edition) && job.phase === 'pilot' && !!pilot && pending>0,
  }
}

export async function readJobs(req:PayloadRequest,body:Obj) {
  const offset = editionOffset(fields(body,['page']).page)
  const db = await database(req)
  const allowed = sql`SELECT DISTINCT t.job_id FROM edition_targets t WHERE ${visibleTargets(req)}`
  const count = await firstRow<{total:number}>(db,sql`SELECT COUNT(*) AS total FROM (${allowed})`)
  const ids = await db.all<{job_id:number}>(sql`${allowed} ORDER BY t.job_id DESC LIMIT 10 OFFSET ${offset}`)
  const jobs:EditionJob[] = []
  for (const row of ids) jobs.push(jobView(await loadJob(req,String(row.job_id))))
  return {jobs,total:count!.total}
}

export function editionSlot(edition:Edition,target:EditionTarget) {
  return [edition.spec.kind,target.pageId ?? '',target.blockKey ?? ''].join('/')
}

// Bind the operator's decision to the pilot that is still installed. Editing
// the pilot after opening the dialog invalidates just that confirmation.
async function pilotReview(req:PayloadRequest,data:Awaited<ReturnType<typeof loadJob>>):
  Promise<{job:EditionJob;issue?:string}> {
  const job = jobView(data)
  if (!job.canExpand) return {job}
  const item = data.items.find(row => row.siteId === job.pilotSiteId)!
  const {siteId,pageId} = item
  const limits = await editionLimits(req,siteId,pageId)
  const binding = await firstRow<{version:number}>(await database(req),sql`SELECT version FROM edition_bindings
    WHERE site_id=${+siteId} AND slot=${editionSlot(data.edition,item)} AND job_id=${data.job.id}`)
  if (!binding || limits.locked || limits.paused) {
    job.canExpand = false
    return {job,issue:'试点已换版、锁版或暂停。请核对本站，暂不能扩大范围。'}
  }
  const current = await inspectEdition(req,data.edition.spec,item)
  job.pilotRevision = current.revision
  if (current.value !== data.edition.spec.to || current.conflicts.length || current.stamp !== item.report.basis?.stamp) {
    job.canExpand = false
    return {job,issue:'试点内容或依赖已变化，请核对当前版本，暂不能扩大范围。'}
  }
  job.pilotProof = createHmac('sha256',req.payload.secret).update('qy/edition-pilot/v1').update(JSON.stringify([
    projectionScope(req),job.id,job.version,job.edition.id,job.edition.version,siteId,item.version,
    binding.version,limits.siteVersion,limits.pageVersion,current.stamp,current.revision,current.siteRevision,
  ])).digest('hex')
  return {job}
}

export async function readJob(req:PayloadRequest,body:Obj) {
  const data = await loadJob(req,id(fields(body,['jobId']).jobId))
  const {job,issue} = await pilotReview(req,data)
  const rows = data.items.map((item):EditionRow => {
    const {report,...info} = item
    const {basis:_basis,recovery:_recovery,failedAction:_action,previousJob:_previous,...result} = report
    if (issue && info.siteId === job.pilotSiteId) result.conflicts = [...result.conflicts,issue]
    const preview = info.pageId && (info.state === 'applied' || info.state === 'restored')
    return {...info,...result,...(preview && {previewLocale:'zh' as const}),actions:rowActions(req,data.job,data.edition,item)}
  })
  return {job,rows}
}

function selection(edition:Edition,input:unknown):EditionTarget {
  const {siteId,pageId,blockKey} = fields(input,['siteId','pageId','blockKey'])
  const target:EditionTarget = {siteId:id(siteId)}
  const {kind} = edition.spec
  if (kind === 'component' || kind === 'template') target.pageId = id(pageId)
  else if (pageId !== undefined) fail('FORMAT')
  if (kind === 'component') {
    if (!validSlug(blockKey)) fail('FORMAT')
    target.blockKey = blockKey
  } else if (blockKey !== undefined) fail('FORMAT')
  return target
}

export async function createJob(req:PayloadRequest,body:Obj):Promise<EditionReceipt> {
  fleet(req)
  const {editionId,version,targets} = fields(body,['requestId','editionId','version','targets'])
  if (!Array.isArray(targets) || targets.length < 1 || targets.length > 50) {
    fail('FORMAT','/targets','请明确选择 1 至 50 个站点。')
  }
  const edition = await editionById(req,id(editionId))
  if (edition.version !== positive(version) || edition.state !== 'published') fail('STALE')
  editionOption(edition.spec)
  const chosen = targets.map(input => selection(edition,input))
  if (new Set(chosen.map(t => t.siteId)).size !== chosen.length) fail('FORMAT','/targets','每站只能指定一个目标。')
  const db = await database(req)
  const now = new Date().toISOString()
  const job = await firstRow<{id:number}>(db,sql`INSERT INTO edition_jobs
    (edition_id,edition_version,owner_id,phase,paused,version,changed_at)
    VALUES (${+edition.id},${edition.version},${req.user!.id},'pilot',0,1,${now}) RETURNING id`)
  if (!job) fail('RETRY_LATER')
  const initial:Report = {attempts:0,details:[],conflicts:[],message:'请先预检本站差异。'}
  await db.run(sql`INSERT INTO edition_targets (job_id,site_id,page_id,block_key,state,report,version,changed_at)
    SELECT ${job.id},json_extract(value,'$.siteId'),json_extract(value,'$.pageId'),json_extract(value,'$.blockKey'),
           'pending',${JSON.stringify(initial)},1,${now} FROM json_each(${JSON.stringify(chosen)})`)
  // Entire selection is provisional until authorization and quota checks
  // include every inserted row. No silent filtering or partial creation.
  const jobId = String(job.id)
  const data = await loadJob(req,jobId)
  if (!data.full || data.items.length !== chosen.length) fail('DENIED')
  await reserveEditions(req,data.items)
  return {jobId,version:1,message:'已建立作业，请按站预检并选择一个试点。'}
}

export async function controlJob(req:PayloadRequest,action:string,body:Obj):Promise<EditionReceipt> {
  const {jobId,version} = fields(body,action === 'expand' ? ['requestId','jobId','version','pilotProof'] :
    ['requestId','jobId','version'])
  const data = await loadJob(req,id(jobId))
  const {job,full} = data
  if (!full) fail('DENIED')
  if (job.version !== positive(version)) fail('STALE')
  if (action === 'expand') {
    const {job:current} = await pilotReview(req,data)
    if (!current.canExpand || !current.pilotProof || current.pilotProof !== body.pilotProof) {
      fail('STALE','/pilotProof','试点、作业或授权已有变化，请重新读取并核对试点。')
    }
  }
  const change = action === 'claim' ? sql`owner_id=${req.user!.id}`
    : action === 'expand' && jobView(data).canExpand ? sql`phase='batch'`
    : action === 'pause' && !job.paused ? sql`paused=1`
    : action === 'resume' && job.paused ? sql`paused=0` : undefined
  if (!change) fail('STALE')
  const result = await firstRow(await database(req),sql`UPDATE edition_jobs SET ${change},
    version=version+1,changed_at=${new Date().toISOString()} WHERE id=${job.id} AND version=${job.version} RETURNING id`)
  if (!result) fail('STALE')
  return {jobId:String(job.id),version:job.version+1,message:action === 'claim' ? '已接手作业。'
    : action === 'pause' ? '已暂停，保留逐站进度。' : action === 'resume' ? '已继续，请选择待处理站点。'
    : '试点已确认，请选择本批站点。'}
}
