import { randomUUID } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import { hasAction } from '../../access/policy'
import { withStudioAction } from '../../access/tenantAccess'
import { pageRouteEnabled, specialPage } from '../site/routes'
import { documentById, fail, fields, key, positive, record, scoped, type Obj } from './command-utils'
import { listRecords, putRecord, readRecord } from './project-store'
import { planRedesignPublication } from './publication'
import { grantStamp, responsible } from './publication-access'
import { closeRedesignReviews } from './publication-changes'
import { redesignAccess } from './redesign-access'
import type { RedesignList, RedesignRecord, RedesignReview, RedesignSummary } from './redesign-contract'
import { cleanInput, newValue } from './redesign-fields'
import { baseline, currentSite, mergeTarget, targetRight, titleOf, type Edit } from './redesign-projection'
import { releaseDigest } from './release-candidate'
import { readSchedules } from './schedule-command'

type Branch = Pick<RedesignSummary,'state'|'name'|'changedAt'> & {
  targets:Awaited<ReturnType<typeof baseline>>[];edits:Edit[];generation:number
  author:string;grant:string;receipts?:RedesignRecord['receipts']
}
type Entry = {recordId:string;version:number;data:Branch}
const stale = ():never => fail('STALE','/version','改版、日常稿或关联版本已变化，请重新读取后再核对。')
const allowed = (user:unknown,siteId:string,data:Branch,edit=false) => redesignAccess(user,siteId) &&
  data.targets.every(t=>targetRight(user,siteId,t.key,edit))

function summary({recordId,version,data}:Entry):RedesignSummary {
  const {name,state,changedAt} = data
  return {recordId,version,name,state,changedAt}
}

async function get(req:PayloadRequest,siteId:string,recordId:unknown,editing=false) {
  const entry = await readRecord<Branch>(req,siteId,'redesign',key(recordId))
  if (!entry || !allowed(req.user,siteId,entry.data,editing)) fail('NOT_FOUND')
  return entry
}
export async function replayRedesign(req:PayloadRequest,siteId:string,recordId:string,action:string) {
  await get(req,siteId,recordId,['create','edit','resolve'].includes(action))
}
export async function redesignPending(req:PayloadRequest,siteId:string) {
  if (!redesignAccess(req.user,siteId)) return []
  return (await listRecords<Branch>(req,siteId,'redesign')).flatMap(({recordId,version,data})=>
    data.state==='open' && allowed(req.user,siteId,data) ? [{recordId,version,label:data.name+' · 第 '+version+' 版'}] : [])
}

async function catalogue(req:PayloadRequest,siteId:string):Promise<RedesignList> {
  const records = (await listRecords<Branch>(req,siteId,'redesign')).filter(row=>allowed(req.user,siteId,row.data)).map(summary)
  const choices:RedesignList['choices'] = []
  const site = await documentById(req,'site',siteId,'zh',false)
  if (site._status!=='published' || site.siteStatus!=='active') return {records,choices,schedule:[]}
  if (targetRight(req.user,siteId,'site/'+siteId,true)) choices.push({key:'site/'+siteId,label:'全站导航'})
  if (hasAction(req.user,'publish',siteId,'pages')) {
    const pages = await req.payload.find({...scoped(req),collection:'pages',draft:false,sort:'id',
      pagination:false,limit:0,where:{and:[{site:{equals:+siteId}},{_status:{equals:'published'}}]},
      select:{site:true,title:true,isHome:true,slug:true,pageRole:true,featureKind:true,_status:true}})
    for (const page of pages.docs) {
      const name = 'page/'+page.id
      if (page.site===+siteId && page._status==='published' && !specialPage(page) &&
          pageRouteEnabled(site,page.slug,!!page.isHome) && targetRight(req.user,siteId,name,true)) {
        choices.push({key:name,label:titleOf(record(page))})
      }
    }
  }
  const schedule = (await readSchedules(req,siteId)).items.flatMap(item=>{
    const type = {first:'首次开放',page:'页面',navigation:'导航',appearance:'外观',footer:'页脚',
      news:'新闻',newsDisplay:'新闻展示'}[item.scope]
    if (item.state==='queued') return [{label:type+'发布',time:item.runAt}]
    return item.state==='published' && item.expiresAt ? [{label:type+'到期',time:item.expiresAt}] : []
  }).sort((a,b)=>a.time.localeCompare(b.time))
  return {records,choices,schedule}
}

async function merge(req:PayloadRequest,siteId:string,entry:Entry,check:boolean) {
  const {recordId,data} = entry
  const ctx = await currentSite(req,siteId)
  const edits = new Map(data.edits.map(edit=>[edit.key,edit]))
  const rows:Awaited<ReturnType<typeof mergeTarget>>[] = []
  for (const target of data.targets) rows.push(await mergeTarget(req,ctx,target,edits,check))
  const blockers = rows.flatMap(row=>row.blockers)
  const snapshot = releaseDigest(req,{siteId,recordId,generation:data.generation,edits:data.edits,
    author:data.author,grant:data.grant,targets:rows.map(row=>[row.stamp,row.removed])})
  return {snapshot,rows,blockers}
}

async function validAuthor(req:PayloadRequest,siteId:string,data:Branch) {
  const author = await responsible(req,data.author)
  return !!author && allowed(author,siteId,data,true) && grantStamp(author,siteId)===data.grant
}

async function plans(req:PayloadRequest,siteId:string,entry:Entry,mergeResult:Awaited<ReturnType<typeof merge>>,
  proofs?:unknown) {
  const {snapshot,rows,blockers} = mergeResult
  if (blockers.length) fail('PUBLISH_BLOCKED','/scope',blockers[0])
  if (!await validAuthor(req,siteId,entry.data)) {
    fail('PUBLISH_BLOCKED','/scope','制稿授权已变动，请由当前负责人重新保存改版。')
  }
  const proposed = rows.filter(row=>row.projection).sort((a,b)=>
    Number(a.projection?.scope==='navigation')-Number(b.projection?.scope==='navigation'))
  if (!proposed.length) fail('INVALID_PLAN','/scope','当前没有需要切换的改动，请先调整改版稿。')
  const supplied = proofs===undefined ? undefined : fields(proofs,proposed.map(row=>row.target.key))
  const result = []
  for (const {target,projection} of proposed) {
    const proof = supplied?.[target.key]
    if (supplied && (typeof proof!=='string'||!/^confirmation\/[0-9a-f]{64}$/.test(proof))) stale()
    const plan = await planRedesignPublication(req,siteId,projection!,entry.recordId,snapshot,typeof proof==='string'?proof:undefined)
    const {canConfirm,canReview,canSubmit,mode,fields:diff,expiresAt,message,visitorPath} = plan.release
    const display:RedesignReview = {key:target.key,label:target.label,canConfirm,canReview,
      canSubmit:mode==='review' && canSubmit,fields:diff,expiresAt,message,visitorPath,
      returnedPath:plan.release.change?.path,warnings:plan.issues.map(issue=>issue.message),proof:plan.proof}
    result.push({plan,display})
  }
  return result
}

export async function readRedesign(req:PayloadRequest,siteId:string,body:Obj):Promise<object> {
  if (!redesignAccess(req.user,siteId)) fail('DENIED')
  if (body.action==='list') {
    fields(body,['action'])
    return catalogue(req,siteId)
  }
  fields(body,['action','recordId','version'])
  const check = body.action==='check'
  if (!check && body.action!=='open') fail('FORMAT')
  const entry = await get(req,siteId,body.recordId)
  if (body.version!==entry.version) stale()
  const data = entry.data
  if (data.state!=='open') {
    if (check) stale()
    return {...summary(entry),targets:[],blockers:[],snapshot:'',receipts:data.receipts}
  }
  const merged = await merge(req,siteId,entry,check)
  const result:RedesignRecord = {...summary(entry),targets:merged.rows.map(row=>row.target),
    blockers:merged.blockers,snapshot:merged.snapshot}
  if (!check && !await validAuthor(req,siteId,data)) result.renewAuthor=true
  if (check && !result.blockers.length) result.checks = (await plans(req,siteId,entry,merged)).map(row=>row.display)
  return result
}

const baseKeys = ['action','recordId','version']
function updateEdits(data:Branch,body:Obj,rows:Awaited<ReturnType<typeof merge>>['rows']) {
  const input = fields(body.changes,rows.flatMap(row=>row.target.fields.map(field=>field.key)))
  const edits = new Map(data.edits.map(edit=>[edit.key,edit]))
  for (const {target,stamp} of rows) for (const field of target.fields) {
    if (!Object.hasOwn(input,field.key)) continue
    const next = input[field.key]
    if (body.action==='resolve') {
      const edit = edits.get(field.key)
      if (!field.conflict || !edit || (next!=='current' && next!=='proposed')) fail('FORMAT')
      edit.resolution=next
      edit.stamp=stamp
    } else if (next===null || next===field.value) edits.delete(field.key)
    else edits.set(field.key,{key:field.key,value:newValue(field,next)})
  }
  if (!Object.keys(input).length && body.action==='resolve') fail('FORMAT')
  data.edits = [...edits.values()]
  data.generation++
}

export async function writeRedesign(req:PayloadRequest,siteId:string,body:Obj,requestId:string) {
  if (!redesignAccess(req.user,siteId)) fail('DENIED')
  const now = new Date().toISOString()
  const actor = String(req.user!.id)
  const action = body.action
  if (action==='create') {
    fields(body,['action','name','targets'])
    const selected = body.targets
    if (!Array.isArray(selected) || !selected.length || selected.length>25 || new Set(selected).size!==selected.length) fail('FORMAT')
    const ctx = await currentSite(req,siteId)
    const data:Branch = {name:cleanInput(body.name,60),state:'open',targets:[],changedAt:now,edits:[],
      generation:1,author:actor,grant:grantStamp(req.user,siteId)}
    for (const name of selected) {
      if (typeof name!=='string') fail('FORMAT')
      data.targets.push(await baseline(req,ctx,name))
    }
    const recordId = randomUUID()
    const version = await putRecord(req,siteId,'redesign',recordId,0,data)
    return {recordId,version,message:'已从当前公开版建立独立改版稿。'}
  }
  const editing = action==='edit' || action==='resolve'
  const entry = await get(req,siteId,body.recordId,editing)
  const {recordId,data} = entry
  if (entry.version!==positive(body.version) || data.state!=='open') stale()
  let message:string
  if (action==='cancel') {
    fields(body,baseKeys)
    data.state='cancelled'
    message='已取消本次切换。公开版和日常稿保持不变。'
  } else if (editing) {
    fields(body,[...baseKeys,'snapshot','changes'])
    const latest = await merge(req,siteId,entry,false)
    if (body.snapshot!==latest.snapshot) stale()
    const previous = releaseDigest(req,data.edits)
    updateEdits(data,body,latest.rows)
    if (releaseDigest(req,data.edits)===previous && await validAuthor(req,siteId,data)) {
      fail('INVALID_PLAN','/changes','本次没有新的改动，已保留现有核对记录。')
    }
    data.author=actor
    data.grant=grantStamp(req.user,siteId)
    await merge(req,siteId,entry,true)
    message=action==='resolve'?'已记录冲突选择，请重新核对发布范围。':'已保存改版稿，日常编辑不受影响。'
  } else {
    if (action!=='submit' && action!=='approve' && action!=='return' && action!=='switch') fail('FORMAT')
    fields(body,[...baseKeys,'snapshot','proofs',...(action==='switch'?[]:['target']),...(action==='return'?['path']:[])])
    const latest = await merge(req,siteId,entry,true)
    if (body.snapshot!==latest.snapshot || !body.proofs) stale()
    const prepared = await plans(req,siteId,entry,latest,body.proofs)
    if (action==='switch') {
      if (prepared.some(row=>!row.display.canConfirm)) fail('PUBLISH_BLOCKED','/scope','请先完成全部对象的核对。')
      data.receipts = await withStudioAction(req,'publish',async()=>{
        const receipts = []
        for (const {plan,display} of prepared) {
          const result = await plan.publish(requestId)
          receipts.push({label:display.label,eventId:result.eventId,revision:result.objects[0].revision,
            visitorPath:result.visitorPath})
        }
        if (latest.rows.some(row=>!(row.expires>Date.now()))) stale()
        return receipts
      })
      data.state='published'
      message='已切换所选改版内容，请按访客入口核对。'
    } else {
      const selected = prepared.find(row=>row.display.key===body.target)
      if (!selected || (action==='submit'?!selected.display.canSubmit:!selected.display.canReview)) fail('DENIED')
      await selected.plan.review(action,requestId,typeof body.path==='string'?body.path:undefined)
      message={submit:'已提交核对。',approve:'核对已通过，尚未切换。',return:'已退回对应字段。'}[action]
    }
  }
  data.changedAt=now
  if (!allowed(req.user,siteId,data,editing)) fail('DENIED')
  if (editing || data.state!=='open') {
    await closeRedesignReviews(req,siteId,recordId,data.targets.map(target=>target.key),requestId)
  }
  const version = await putRecord(req,siteId,'redesign',recordId,entry.version,data)
  return {recordId,version,message,details:{generation:data.generation,
    ...(action==='resolve' && {resolved:data.edits.filter(e=>e.resolution).map(e=>[e.key,e.resolution])}),
    ...(data.receipts && {events:data.receipts.map(item=>item.eventId)})}}
}
