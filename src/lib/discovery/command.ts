import { sql } from '@payloadcms/db-sqlite'
import { fail, fields, key, positive, record, type Obj } from '../builder/command-utils'
import { beginRequest, completeRequest, firstRow } from '../builder/store'
import type { DiscoveryScope } from './access'
import type { DiscoveryCommand } from './contract'
import { discoveryRead, fingerprint, indexVersion, reviewKey } from './read'
import { changeRedirect } from './redirects'
import { includedEntries, parseSettings, singleLine } from './settings'

const actions = {
  save:'更新收录设置',redirect:'调整旧地址',rescan:'复查公开索引',assign:'指派问题',exception:'记录误报依据',review:'登记复核安排',
} satisfies Record<DiscoveryCommand['action'],string>

function command(input:unknown) {
  const action = record(input).action
  if (typeof action!=='string' || !Object.hasOwn(actions,action)) fail('FORMAT')
  const extra = {save:['settings'],redirect:['rule'],rescan:[],assign:['key','assignee'],exception:['key','reason'],
    review:['href','assignee','reviewAt','rationale']}
  const name = action as keyof typeof actions
  return {name,body:fields(input,['requestId','basis','action',...extra[name]])}
}

type Snapshot = Awaited<ReturnType<typeof discoveryRead>>
async function saveSettings(ctx:DiscoveryScope,input:unknown,snapshot:Snapshot) {
  const {site,owner,locale,db,rights} = ctx
  if (!rights.configure) fail('DENIED')
  const {entries,revision,settings,view} = snapshot
  const next = parseSettings(input)
  const available = new Set(entries.map(row=>row.href))
  if (next.excluded.some(href=>!available.has(href))) fail('STALE')
  if (!view.search && JSON.stringify(next.aliases)!==JSON.stringify(settings.aliases)) fail('DENIED')
  // A withdrawn document can return later. Saving unrelated metadata while
  // it is unavailable must not undo the operator's prior exclusion.
  next.excluded.push(...settings.excluded.filter(href=>!available.has(href)))
  if (next.excluded.length>5000) fail('INVALID_PLAN','/excluded','排除清单已满。')
  const changed = await firstRow(db,sql`INSERT INTO discovery_settings(site_id,owner,locale,revision,content)
    VALUES(${site.id},${owner},${locale},${revision+1},${JSON.stringify(next)})
    ON CONFLICT(site_id,owner,locale) DO UPDATE SET content=excluded.content,revision=excluded.revision
    WHERE discovery_settings.revision=${revision} RETURNING revision`)
  if (!changed) fail('STALE')
  return {version:indexVersion(entries,next,view.search),indexed:includedEntries(entries,next.excluded).length}
}

async function review(ctx:DiscoveryScope,body:Obj,snapshot:Snapshot) {
  const {site,owner,locale,db} = ctx
  const {view,entries} = snapshot
  const item = view.items?.find(item=>item.href===body.href)
  const entry = entries.find(row=>row.href===body.href)
  if (!item || !entry) fail('STALE')
  const subject = reviewKey(entry)
  const assignee = positive(body.assignee)
  if (!item.candidates.some(row=>row.id===assignee)) fail('DENIED')
  const rationale = singleLine(body.rationale,160)
  const date = singleLine(body.reviewAt,10)
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0,10)!==date || date<view.checkedAt.slice(0,10)) {
    fail('FORMAT','/reviewAt','请填写今天或以后的有效复核日期。')
  }
  await db.run(sql`INSERT INTO discovery_reviews(site_id,owner,locale,item,assignee,review_at,rationale)
    VALUES(${site.id},${owner},${locale},${subject},${assignee},${date},${rationale})
    ON CONFLICT(site_id,owner,locale,item) DO UPDATE SET assignee=excluded.assignee,
      review_at=excluded.review_at,rationale=excluded.rationale`)
  return subject
}

async function updateIssue(ctx:DiscoveryScope,body:Obj,snapshot:Snapshot) {
  const {site,owner,locale,db} = ctx
  const issue = snapshot.view.issues?.find(row=>row.key===body.key)
  if (!issue || !snapshot.report) fail('STALE')
  if (body.action==='assign') {
    const assignee = positive(body.assignee)
    if (!issue.candidates.some(row=>row.id===assignee)) fail('DENIED')
    await db.run(sql`INSERT INTO discovery_reviews(site_id,owner,locale,item,assignee)
      VALUES(${site.id},${owner},${locale},${issue.key},${assignee})
      ON CONFLICT(site_id,owner,locale,item) DO UPDATE SET assignee=excluded.assignee`)
  } else {
    if (issue.blocking || !issue.candidates.length) fail('DENIED')
    const reason = singleLine(body.reason,160)
    const stamp = snapshot.report.evidence.get(issue.key)
    if (!stamp) fail('STALE')
    await db.run(sql`INSERT INTO discovery_reviews(site_id,owner,locale,item,exception,evidence)
      VALUES(${site.id},${owner},${locale},${issue.key},${reason},${stamp})
      ON CONFLICT(site_id,owner,locale,item) DO UPDATE SET exception=excluded.exception,evidence=excluded.evidence`)
  }
  return issue.key
}

export async function discoveryCommand(ctx:DiscoveryScope,input:unknown) {
  const {actor,req,db,scope,rights,site,owner,locale,days} = ctx
  if (!rights.health) fail('DENIED')
  const {name,body} = command(input)
  if ((name==='save' || name==='redirect') && !rights.configure) fail('DENIED')
  const request = {actorId:actor.id,requestId:key(body.requestId)}
  const inputHash = fingerprint('command',[site.id,owner,scope,locale,days,body])
  const claim = await beginRequest(req,{...request,operation:'discovery',inputHash})
  if (claim.state==='ready') return {ok:true}
  if (claim.state!=='claimed') fail('KEY_REUSED')
  const snapshot = await discoveryRead(ctx,false)
  const {view,report,entries,settings} = snapshot
  if (!report || view.basis!==body.basis || !view.version || !view.issues) fail('STALE')
  let version = view.version
  let indexed = report.indexed
  let subject:string|null = null
  const open = [...new Set(view.issues.map(issue=>issue.key))].sort()
  const closed:string[] = []
  switch (name) {
    case 'save': {
      const updated = await saveSettings(ctx,body.settings,snapshot)
      version = updated.version
      indexed = updated.indexed
      break
    }
    case 'redirect':
      await changeRedirect(ctx,body.rule,report.redirects,entries,settings.excluded)
      subject = fingerprint('rule',body.rule)
      break
    case 'review': subject = await review(ctx,body,snapshot); break
    case 'assign': case 'exception': subject = await updateIssue(ctx,body,snapshot); break
    case 'rescan': {
      // Only a complete fresh scan closes a previous observation. A change
      // of grants, language or owner cannot convert missing visibility into a fix.
      if (!entries.length) fail('INVALID_PLAN','/index','当前语言没有可用的公开版本，无法确认问题已修复。')
      const sameScope = sql`site_id=${site.id} AND owner=${owner} AND locale=${locale} AND scope=${scope}`
      const prior = await db.all<{value:string}>(sql`SELECT DISTINCT k.value FROM discovery_events e,
        json_each(e.open_keys) k WHERE ${sameScope} AND e.id>=COALESCE(
          (SELECT MAX(id) FROM discovery_events WHERE ${sameScope} AND action=${actions.rescan}),0)`)
      const current = new Set(open)
      for (const {value} of prior) if (!current.has(value)) closed.push(value)
      break
    }
  }
  await db.run(sql`INSERT INTO discovery_events(site_id,owner,locale,scope,actor,action,at,version,indexed_count,open_keys,closed_keys,subject)
    VALUES(${site.id},${owner},${locale},${scope},${actor.id},${actions[name]},${view.checkedAt},${version},
      ${indexed},${JSON.stringify(open)},${JSON.stringify(closed)},${subject})`)
  await completeRequest(req,{...request,siteId:site.id,result:{ok:true}})
  return {ok:true}
}
