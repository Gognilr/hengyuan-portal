import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { can, hasAction, siteIds } from '../../access/policy'
import { record } from '../design/text'
import { canReadPage } from '../site/context'
import { documentById, fail, id } from './command-utils'
import { previewRules, releaseAccess, releasePermissions, releaseRule, releaseScopes } from './publication-access'
import { visibleChange, type ChangeRow } from './publication-changes'
import type { ReleaseChange, ReleaseDesk, ReleaseEvent, ReleaseField, ReleaseTarget } from './publication-contract'
import { summaryText } from './publication-fields'
import { database, getRevision } from './store'

const actions = new Map([
  ['release-submitted','submit'], ['release-approved','approve'], ['release-returned','return'],
  ['release-withdrawn','withdraw'], ['release-rule','release-rule'], ['publish','publish'],
  ['restore','restore'], ['save','save'], ['save-en-title','save'], ['save-site-en','save'],
  ['assist-create','assist-create'], ['assist-reference','assist-reference'],
  ['assist-revise','assist-revise'], ['assist-undo','assist-undo'],
  ['assist-translate','assist-translate'], ['assist-undo-title','assist-undo-title'],
])
const pageSize = 100
const numeric = (value:unknown):value is string => typeof value === 'string' &&
  /^[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(+value)
const safePath = (value:unknown):value is string => typeof value === 'string' &&
  /^\/?[a-zA-Z0-9][a-zA-Z0-9_./:~-]{0,511}$/.test(value) &&
  !/(?:^|\/)(?:api|secret|token|cookie|signature|password|preview|intake|inquiry|complaint|attachment)(?:\/|$)/i.test(value)
function details(text:string|null) {
  if (!text) return
  try { return record(JSON.parse(text)) } catch { return }
}

// The event's target and revision must both belong to the recorded change.
// One first publication has separate page events and a final site receipt.
type EventRow = {
  id:number; actor_id:string; request_id:string; action:string; time:string; details:string|null
  object_kind:'page'|'site'; object_id:string; from_rev:number|null; to_rev:number|null
}
type Snapshot = Pick<ReleaseChange,'targets'|'fields'|'scope'|'revisions'|'eventId'> & {
  ruleVersion?:number; dependencies?:Record<string,number>
}
function snapshot(row:ChangeRow):Snapshot|undefined {
  const value = details(row.snapshot)
  if (!value || !releaseScopes.some(scope => scope === value.scope) ||
      !Array.isArray(value.targets) || !value.targets.length || !Array.isArray(value.fields) ||
      !record(value.revisions) || !numeric(value.eventId)) return
  for (const target of value.targets) {
    const t = record(target)
    if (!t || !numeric(t.id) || !(t.kind === 'page' || t.kind === 'site' && t.id === row.site_id)) return
  }
  return value as Snapshot
}

function fieldText(field:ReleaseField):ReleaseField {
  const {kind,id,path,locale,label,before,after} = field
  return {kind,id,path,locale,label:summaryText(label),before:summaryText(before),after:summaryText(after)}
}
function sameTarget(a:ReleaseTarget,b:ReleaseTarget) {
  return a.kind === b.kind && a.id === b.id
}
function visibleFields(req:PayloadRequest,siteId:string,pages:Set<string>,data:Snapshot) {
  const {author,publisher} = releaseAccess(req.user,siteId,data.scope)
  return data.fields.filter(f => f && safePath(f.path) && (f.locale === 'shared' || f.locale === 'zh' || f.locale === 'en') &&
    data.targets.some(t => sameTarget(f,t)) &&
    (f.kind === 'site' ? f.id === siteId && (author || publisher) :
      pages.has(f.id) && canReadPage(req.user,siteId,f.id,f.locale === 'shared' ? undefined : f.locale)))
    .map(fieldText)
}

function ruleValues(value:unknown) {
  const rule = record(value)
  if (!rule || (rule.mode !== 'direct' && rule.mode !== 'review') ||
      !Array.isArray(rule.locales) || !rule.locales.length || rule.locales.length > 2 ||
      !rule.locales.every(item => item === 'zh' || item === 'en') ||
      (rule.mode === 'review' && !numeric(rule.reviewerId))) return
  return {
    mode:rule.mode === 'direct' ? '直接确认' : '先核对',
    locales:rule.locales.map(item => item === 'zh' ? '中文' : '英文').join('、'),
    reviewerId:rule.mode === 'direct' ? '未指定' : '账号 #' + String(rule.reviewerId),
  }
}

async function changes(req:PayloadRequest,siteId:string,pages:Set<string>,pendingOnly=false) {
  // An independent plan can only be reviewed against its complete merge.
  // History below still records its real review and publication events.
  const rows = await (await database(req)).all<ChangeRow>(sql`
    SELECT * FROM release_changes WHERE site_id=${siteId}
      AND json_extract(CASE WHEN json_valid(snapshot) THEN snapshot END,'$.redesignId') IS NULL
    ORDER BY id DESC`)
  const seen = new Set<string>()
  const result:ReleaseChange[] = []
  const rules = new Map<string,number>()
  const versions = new Map<string,number>()
  // Only check known site/page revisions here. The check command rebuilds
  // all other dependencies, grants and expiry conditions before a decision.
  async function stale(data:Snapshot) {
    const {scope} = data
    if (!rules.has(scope)) rules.set(scope,(await releaseRule(req,siteId,scope)).version)
    if (data.ruleVersion !== rules.get(scope)) return true
    const expected = { ...data.dependencies,...data.revisions }
    for (const key of Object.keys(expected)) {
      const [kind,objectId] = key.split('/')
      if (key !== 'site/'+siteId && !(kind === 'page' && key === 'page/'+objectId &&
          pages.has(objectId) && canReadPage(req.user,siteId,objectId))) continue
      if (!versions.has(key)) versions.set(key,await getRevision(req,kind === 'page' ? 'page' : 'site',objectId))
      if (versions.get(key) !== expected[key]) return true
    }
    return false
  }
  for (const row of rows) {
    // Check supersession before permissions: a newer submission by someone
    // else must not revive the former submitter's obsolete pending task.
    const older = seen.has(row.basis)
    seen.add(row.basis)
    if (pendingOnly && (older || row.state === 'withdrawn' || row.state === 'published')) continue
    if (older && (row.state === 'submitted' || row.state === 'approved')) continue
    const data = snapshot(row)
    if (!data || data.targets.some(t => t.kind === 'page' && !pages.has(t.id))) continue
    const change = visibleChange(req,row)
    if (!change) continue
    if ((row.state === 'submitted' || row.state === 'approved') && await stale(data)) {
      change.stale = true
      change.canPublish = false
      change.canReview = false
    }
    change.fields = pendingOnly ? [] : visibleFields(req,siteId,pages,data)
    if (change.path && !safePath(change.path)) delete change.path
    if (older) change.canWithdraw = false
    result.push(change)
  }
  return result
}

async function audit(req:PayloadRequest,siteId:string,pages:Set<string>,before?:string) {
  const db = await database(req)
  const boundary = before === undefined ? Number.MAX_SAFE_INTEGER : +id(before)
  // Read only this desk's actions. Missing receipts use the actual event ID
  // preserved by the change and never invent an actor, timestamp or revision.
  const rows = await db.all<EventRow>(sql`
    WITH receipts AS (
      SELECT id AS change_id, CASE WHEN json_valid(snapshot) THEN json_extract(snapshot,'$.eventId') END AS receipt
      FROM release_changes WHERE site_id=${siteId}
    )
    SELECT id,actor_id,request_id,action,time,details,object_kind,object_id,from_rev,to_rev
      FROM builder_events WHERE site_id=${siteId} AND id<${boundary}
        AND (object_kind='page' OR (object_kind='site' AND object_id=${siteId}))
        AND action IN (SELECT value FROM json_each(${JSON.stringify([...actions.keys()])}))
    UNION ALL
    SELECT CAST(receipt AS integer),'','','missing','',json_object('changeId',CAST(change_id AS text)),
           'site',${siteId},NULL,NULL
      FROM receipts WHERE CAST(receipt AS integer) BETWEEN 1 AND ${boundary-1}
        AND NOT EXISTS (SELECT 1 FROM builder_events e WHERE e.site_id=${siteId} AND e.id=CAST(receipt AS integer))
    ORDER BY id DESC LIMIT ${pageSize+1}`)
  const page = rows.slice(0,pageSize).map(row => ({row,info:details(row.details)}))
  const ids = [...new Set(page.map(e => e.info?.changeId).filter(numeric))]
  const linked = ids.length ? await db.all<ChangeRow>(sql`
    SELECT * FROM release_changes WHERE site_id=${siteId}
      AND id IN (SELECT value FROM json_each(${JSON.stringify(ids.map(Number))}))`) : []
  const records = new Map(linked.map(row => [String(row.id),snapshot(row)]))
  const events:ReleaseEvent[] = []
  for (const {row,info} of page) {
    if (!numeric(row.object_id)) continue
    const scope = releaseScopes.find(s => s === info?.scope)
    const changeId = numeric(info?.changeId) ? info.changeId : undefined
    const action = actions.get(row.action) ?? '记录缺失'
    const paths = Array.isArray(info?.paths) ? [...new Set(info.paths.filter(safePath))] : []
    const event:ReleaseEvent = {
      eventId:String(row.id),action,scope,changeId,kind:row.object_kind,id:row.object_id,
      requestId:/^[a-zA-Z0-9_-]{8,64}$/.test(row.request_id) ? row.request_id : '',
      actorId:numeric(row.actor_id) ? row.actor_id : '',time:Number.isFinite(Date.parse(row.time)) ? row.time : '',
      fromRev:row.from_rev,toRev:row.to_rev,paths,
    }
    if (!event.actorId || !event.requestId || !event.time) event.missing = true
    if (action === 'release-rule' && event.kind === 'site') {
      const from = ruleValues(info?.previous), to = ruleValues(info?.rule)
      if (!from || !to || !scope) event.missing = true
      else if (releasePermissions(req.user,siteId).releaseRules) {
        const names = {mode:'核对方式',locales:'语言',reviewerId:'核对人'}
        event.fields = []
        for (const key of ['mode','locales','reviewerId'] as const) {
          if (from[key] !== to[key]) event.fields.push({kind:'site',id:siteId,locale:'shared',
            path:'/site/'+siteId+'/shared/'+key,label:names[key],before:from[key],after:to[key]})
        }
      }
    }
    if (action === 'publish' || row.action === 'missing' || (row.action.startsWith('release-') && action !== 'release-rule')) {
      const data = changeId && records.get(changeId)
      if (!data || scope !== data.scope || !data.targets.some(t => sameTarget(t,event)) ||
          data.revisions[event.kind+'/'+event.id] !== event.fromRev ||
          event.toRev !== (action === 'publish' ? Number(event.fromRev)+1 : event.fromRev)) {
        event.missing = true
      } else {
        const fields = visibleFields(req,siteId,pages,data).filter(f =>
          (action !== 'publish' || sameTarget(event,f)) && paths.includes(f.path))
        if (fields.length) event.fields = fields
      }
    }
    events.push(event)
  }
  return {events,...(rows.length > pageSize && {nextBefore:String(rows[pageSize-1].id)})}
}

// Project handovers need only the references that would be visible in A17.
// Do not include field values, review comments, audit history or rule membership.
export async function pendingReleaseRefs(req:PayloadRequest,siteId:string) {
  if (!can(req.user,'configure',siteId,'sites')) fail('DENIED')
  const owned = await (await database(req)).all<{id:number}>(sql`SELECT id FROM pages WHERE site_id=${+id(siteId)}`)
  const visible = await changes(req,siteId,new Set(owned.map(page => String(page.id))),true)
  return visible.map(item => ({id:item.changeId,version:item.version,state:item.state,stale:!!item.stale}))
}

export async function readReleaseDesk(req:PayloadRequest,siteId:string,before?:string):Promise<ReleaseDesk> {
  if (!req.user) fail('LOGIN')
  if (!siteIds(req.user).includes(+id(siteId))) fail('NOT_FOUND')
  const {releaseAudit,releaseRules} = releasePermissions(req.user,siteId)
  const queue = can(req.user,'configure',siteId,'sites') || can(req.user,'publish',siteId,'sites') ||
    hasAction(req.user,'edit',siteId,'pages') || hasAction(req.user,'publish',siteId,'pages')
  if ((!queue && !releaseAudit && !releaseRules) || (before !== undefined && !releaseAudit)) fail('DENIED')
  await documentById(req,'site',siteId,'zh',false)
  const owned = await (await database(req)).all<{id:number}>(sql`SELECT id FROM pages WHERE site_id=${+siteId}`)
  const pages = new Set(owned.map(p => String(p.id)))
  return {
    siteId,changes:queue && before === undefined ? await changes(req,siteId,pages) : [],
    ...(releaseRules && before === undefined && {rules:await previewRules(req,siteId)}),
    ...(releaseAudit && await audit(req,siteId,pages,before)),
  }
}
