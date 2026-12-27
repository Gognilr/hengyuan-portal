import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { scheduledExecution } from '../../access/scheduled'
import { documentById, fail, fields, id, positive, type Obj } from './command-utils'
import { assignedReviewer, grantStamp, hasPublisher, releaseAccess, releaseRule, requireRelease, responsible } from './publication-access'
import type { ReleaseChange, ReleaseCheck, ReleaseScope, ReleaseState, ReleaseTarget } from './publication-contract'
import { releaseConfirmation, releaseDigest, type ReleaseCandidate } from './release-candidate'
import type { LockScope } from './request'
import { appendEvent, database, firstRow } from './store'

export type Candidate = ReleaseCandidate<ReleaseTarget> & {scope:ReleaseScope;redesignId?:string}
type Snapshot = Pick<ReleaseChange,'scope'|'targets'|'locales'|'submittedBy'|'reviewedBy'|'reviewerId'|
  'path'|'fields'|'revisions'|'eventId'> & {
    submitGrant:string;reviewGrant?:string;ruleVersion:number;dependencies:Record<string,number>
    submittedAt:string;timing:'immediate'|'scheduled';scheduleId?:string;redesignId?:string
  }
export type ChangeRow = {
  id:number;site_id:string;basis:string;state:ReleaseState;snapshot:string;version:number;changed_at:string
}
type Stored = {row:ChangeRow;data:Snapshot}
const stale = ():never => fail('STALE','/changeId','变更单、依赖或人员授权已经变化，请重新核对。')
const pageOf = (c:Pick<Snapshot,'scope'|'targets'>) => c.scope === 'page' ? c.targets[0].id : undefined

function unpack(row:ChangeRow):Stored {
  const data:Snapshot = JSON.parse(row.snapshot)
  if (!data.targets.length || data.targets.some(t => t.kind === 'site' && t.id !== row.site_id) ||
      (data.scope === 'page' && (data.targets.length !== 1 || data.targets[0].kind !== 'page'))) fail('RETRY_LATER')
  return {row,data}
}
async function getChange(req:PayloadRequest,siteId:string,changeId:string) {
  const row = await firstRow<ChangeRow>(await database(req),sql`
    SELECT * FROM release_changes WHERE site_id=${siteId} AND id=${+id(changeId)}`)
  if (!row) fail('NOT_FOUND')
  const item = unpack(row)
  if (item.data.redesignId) fail('NOT_FOUND')
  const {publisher} = requireRelease(req.user,siteId,item.data.scope,pageOf(item.data))
  if (!publisher && item.data.submittedBy !== String(req.user!.id)) fail('NOT_FOUND')
  return item
}

async function decisionsCurrent(req:PayloadRequest,item:Stored) {
  const {data,row:{site_id:siteId}} = item
  const submitter = await responsible(req,data.submittedBy)
  if (!submitter || grantStamp(submitter,siteId) !== data.submitGrant) return false
  const {author,publisher} = releaseAccess(submitter,siteId,data.scope,pageOf(data))
  if (!author && !publisher) return false
  if (!data.reviewedBy) return item.row.state !== 'approved'
  const reviewer = await responsible(req,data.reviewedBy)
  return !!reviewer && grantStamp(reviewer,siteId) === data.reviewGrant &&
    releaseAccess(reviewer,siteId,data.scope,pageOf(data)).publisher &&
    (!data.reviewerId || data.reviewedBy === data.reviewerId)
}

export function visibleChange(req:PayloadRequest,row:ChangeRow):ReleaseChange|undefined {
  const {data} = unpack(row)
  const actor = String(req.user!.id)
  const own = actor === data.submittedBy
  const {author,publisher} = releaseAccess(req.user,row.site_id,data.scope,pageOf(data))
  if (!publisher && !(own && author)) return
  const {scope,targets,locales,submittedBy,reviewedBy,reviewerId,path,fields,revisions,eventId,dependencies} = data
  return {changeId:String(row.id),version:row.version,scope,targets,locales,state:row.state,
    submittedBy,reviewedBy,reviewerId,path,updatedAt:row.changed_at,fields,revisions,eventId,dependencies,
    canWithdraw:own && (row.state === 'submitted' || row.state === 'approved' || row.state === 'returned'),
    canReview:publisher && row.state === 'submitted' && (!reviewerId || actor === reviewerId),
    canPublish:publisher && row.state === 'approved'}
}

export async function changeLock(req:PayloadRequest,siteId:string,body:Obj):Promise<LockScope> {
  const item = await getChange(req,siteId,id(body.changeId))
  const pageId = pageOf(item.data)
  return {siteId,kind:pageId ? 'page':'site',objectId:pageId ?? siteId,submitRelease:item.data.scope}
}

// Every transition, including direct publication, is tied to the current
// server projection and policy. A review never grants permission to publish.
export async function decisionFor(req:PayloadRequest,candidate:Candidate,revisionSet:Record<string,number>,
  changeId:unknown,supplied?:unknown) {
  const {siteId,scope,locales} = candidate
  const {publisher} = requireRelease(req.user,siteId,scope,pageOf(candidate))
  const rule = await releaseRule(req,siteId,scope)
  const reviewerId = assignedReviewer(rule,locales)
  const reviewer = reviewerId ? await responsible(req,reviewerId) : undefined
  const paused = reviewerId ? !reviewer || !releaseAccess(reviewer,siteId,scope).publisher
    : !publisher && !await hasPublisher(req,siteId,scope,pageOf(candidate))
  const basis = releaseDigest(req,{content:candidate.basis,rule,reviewer:reviewer ? grantStamp(reviewer,siteId) : null})
  const row = await firstRow<ChangeRow>(await database(req),sql`
    SELECT * FROM release_changes WHERE site_id=${siteId} AND basis=${basis} ORDER BY id DESC LIMIT 1`)
  if (changeId !== undefined) {
    const selected = await getChange(req,siteId,id(changeId))
    if (!row || selected.row.id !== row.id || selected.row.basis !== basis) stale()
  }
  const active = row && row.state !== 'withdrawn' && row.state !== 'published' ? unpack(row) : undefined
  if (active && active.data.redesignId !== candidate.redesignId) stale()
  const valid = active && await decisionsCurrent(req,active)
  const change = active && visibleChange(req,active.row)
  if (changeId !== undefined && (!valid || !change)) stale()
  const canSubmit = !paused && (!active || !valid || (active.row.state === 'returned' && change?.canWithdraw === true))
  const canReview = !paused && !!valid && !!change?.canReview
  const canConfirm = publisher && !paused && (active ? !!valid && !!change?.canPublish : !reviewerId)
  const decision = row && {changeId:String(row.id),version:row.version,state:row.state}
  const confirmation = await releaseConfirmation(req,{...candidate,basis},revisionSet,decision,supplied)
  const release:ReleaseCheck = {
    mode:reviewerId || active || !publisher ? 'review' : 'direct',reviewerId,
    fields:candidate.fields,dependencies:candidate.dependencies,visitorPath:candidate.visitorPath,
    canSubmit,canReview,canConfirm,change,expiresAt:new Date(confirmation.expiresAt).toISOString(),
    message:paused ? '当前范围没有可用的核对及发布人员，请联系规则负责人。' :
      active && !valid ? '原核对人员授权已变化，请重新提交核对。' :
      active && !change ? '此版本已有待处理的变更单。' :
      change?.state === 'returned' ? '请按退回的字段修改，保存后重新核对。' :
      change?.state === 'submitted' ? '已提交核对。通过后仍需单独确认发布。' :
      change?.state === 'approved' ? '核对已通过，尚未发布。' : undefined,
  }
  return {candidate,basis,active,release,confirmation,ruleVersion:rule.version}
}
type Decision = Awaited<ReturnType<typeof decisionFor>>

async function createChange(req:PayloadRequest,decision:Decision,state:'submitted'|'published') {
  const {candidate,basis,release} = decision
  const {siteId,scope,locales,targets,fields,revisions} = candidate
  const data:Snapshot = {scope,targets,locales,fields,revisions,submittedBy:String(req.user!.id),
    ...(candidate.redesignId && {redesignId:candidate.redesignId}),
    dependencies:candidate.dependencies,ruleVersion:decision.ruleVersion,timing:'immediate',submittedAt:new Date().toISOString(),
    submitGrant:grantStamp(req.user,siteId),reviewerId:release.reviewerId,eventId:''}
  const row = await firstRow<ChangeRow>(await database(req),sql`
    INSERT INTO release_changes(site_id,basis,state,snapshot,version,changed_at)
    VALUES(${siteId},${basis},${state},${JSON.stringify(data)},1,${new Date().toISOString()}) RETURNING *`)
  if (!row) fail('RETRY_LATER')
  return {row,data}
}
async function transition(req:PayloadRequest,item:Stored,state:ReleaseState,eventId:string,created=false) {
  const {row,data} = item
  const snapshot = JSON.stringify({...data,eventId})
  const next = row.version + (created ? 0 : 1)
  const saved = await firstRow<ChangeRow>(await database(req),sql`
    UPDATE release_changes SET state=${state},snapshot=${snapshot},version=${next},changed_at=${new Date().toISOString()}
    WHERE site_id=${row.site_id} AND id=${row.id} AND version=${row.version} AND state=${row.state}
      AND basis=${row.basis} RETURNING *`)
  if (!saved || saved.version !== next || saved.snapshot !== snapshot || saved.state !== state) stale()
  return {siteId:row.site_id,result:{changeId:String(row.id),version:next,state,eventId}}
}
async function recordDecision(req:PayloadRequest,item:Stored,state:ReleaseState,requestId:string) {
  const {row,data} = item
  const page = pageOf(data)
  const target = page ? 'page/'+page : 'site/'+row.site_id
  const eventId = await appendEvent(req,{siteId:row.site_id,actorId:req.user!.id,requestId,
    action:'release-'+state,objectKind:page ? 'page':'site',objectId:page ?? row.site_id,
    fromRev:data.revisions[target],toRev:data.revisions[target],outcome:'success',
    details:JSON.stringify({scope:data.scope,locales:data.locales,changeId:String(row.id),
      paths:data.path ? [data.path] : data.fields.map(field => field.path)})})
  return transition(req,item,state,eventId,state === 'submitted')
}
export async function withdrawChange(req:PayloadRequest,siteId:string,body:Obj,requestId:string) {
  fields(body,['action','changeId','version','requestId'])
  const item = await getChange(req,siteId,id(body.changeId))
  if (item.data.submittedBy !== String(req.user!.id)) fail('DENIED')
  if (!visibleChange(req,item.row)?.canWithdraw || positive(body.version) !== item.row.version) stale()
  const page = pageOf(item.data)
  const doc = await documentById(req,page ? 'page':'site',page ?? siteId)
  if (page && String(doc.site) !== siteId) fail('NOT_FOUND')
  return recordDecision(req,item,'withdrawn',requestId)
}

// Closing a complete redesign invalidates only the decisions attached to
// that branch. Preserve each review and its field snapshot for the audit log.
export async function closeRedesignReviews(req:PayloadRequest,siteId:string,redesignId:string,
  targets:string[],requestId:string) {
  const rows = await (await database(req)).all<ChangeRow>(sql`
    SELECT * FROM release_changes WHERE site_id=${siteId} AND state IN ('submitted','approved','returned')
      AND json_extract(CASE WHEN json_valid(snapshot) THEN snapshot END,'$.redesignId')=${redesignId}`)
  for (const row of rows) {
    const item = unpack(row)
    const {data} = item
    if (data.redesignId !== redesignId || data.targets.length !== 1 ||
        !targets.includes(data.targets[0].kind+'/'+data.targets[0].id) ||
        !requireRelease(req.user,siteId,data.scope,pageOf(data)).publisher) fail('DENIED')
    await recordDecision(req,item,'withdrawn',requestId)
  }
}

export async function actOnChange(req:PayloadRequest,decision:Decision,body:Obj,requestId:string) {
  const {release,active,confirmation} = decision
  confirmation.assertFresh()
  if (body.action === 'submit') {
    if (body.changeId !== undefined || body.version !== undefined || body.path !== undefined) fail('FORMAT')
    if (!release.canSubmit) stale()
    return recordDecision(req,await createChange(req,decision,'submitted'),'submitted',requestId)
  }
  if (!active || !release.canReview || id(body.changeId) !== String(active.row.id) ||
      positive(body.version) !== active.row.version) fail('STALE','/changeId','请重新查看变更单和核对权限。')
  if (body.action === 'return') {
    if (typeof body.path !== 'string' || !active.data.fields.some(field => field.path === body.path)) fail('FORMAT')
    active.data.path = body.path
  } else if (body.action !== 'approve' || body.path !== undefined) fail('FORMAT')
  active.data.reviewedBy = String(req.user!.id)
  active.data.reviewGrant = grantStamp(req.user,active.row.site_id)
  return recordDecision(req,active,body.action === 'return' ? 'returned' : 'approved',requestId)
}

export async function beginPublication(req:PayloadRequest,decision:Decision) {
  if (!decision.release.canConfirm) fail('PUBLISH_BLOCKED','/changeId','本次范围尚未核对通过，请先处理变更单。')
  const item = decision.active ?? await createChange(req,decision,'published')
  const job = scheduledExecution(req)
  if (job) {
    item.data.timing = 'scheduled'
    item.data.scheduleId = job.scheduleId
  }
  const changeId = String(item.row.id)
  return {changeId,finish:async (eventId:string) => {
    decision.confirmation.assertFresh()
    if (!await decisionsCurrent(req,item)) stale()
    await transition(req,item,'published',eventId,!decision.active)
  }}
}
