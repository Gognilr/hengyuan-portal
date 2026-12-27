import { isDeepStrictEqual } from 'node:util'
import { saveVersion, type PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { record as group, records } from '../design/text'
import { pageRouteEnabled, specialPage } from '../site/routes'
import { publicDocuments } from '../trust/document-read'
import { documentById, fail, id, positive, record, scoped, type Language, type Obj } from './command-utils'
import { pageDraft } from './draft'
import { byType, canArrange, shared } from './editable-layout'
import { featureIds } from './feature-contract'
import { readImageRevisions } from './media-picker'
import { matchesPagePublication } from './page-draft-effect'
import { imageIds } from './page-images'
import { summaryText } from './publication-fields'
import { newValue, redesignSlots } from './redesign-fields'
import type { RedesignField, RedesignTarget } from './redesign-contract'
import { releaseDigest } from './release-candidate'
import { getRevision } from './store'

type PagePlan = {
  scope:'page';id:string;locales:Language[];draft:Obj;retained:Obj;pages:Partial<Record<Language,Obj>>
}
export type RedesignProjection = PagePlan | {
  scope:'navigation';id:string;locales:Language[];navigation:Obj[];retained:Obj[]
}
type Dependencies = {
  documents:number[];files:[number,number,number|null][];images:[number,number][];links:[number,number][]
}
type Base = Pick<RedesignTarget,'key'|'label'|'revision'|'publicAt'|'fields'> & {
  refs:Dependencies;stamp:string;menu?:string
}
export type Edit = {key:string;value:string;resolution?:'proposed'|'current';stamp?:string}

export function titleOf(doc:Obj) {
  return doc.isHome ? '首页' : summaryText(group(doc.title)?.zh ?? doc.title).slice(0,120)
}
export function targetRight(user:unknown,siteId:string,key:string,editing=false) {
  if (key==='site/'+siteId) return can(user,'publish',siteId,'sites') && can(user,'configure',siteId,'sites')
  const page = key.match(/^page\/([1-9]\d{0,15})$/)?.[1]
  return !!page && can(user,'publish',siteId,'pages',page) && can(user,'read',siteId,'pages',page) &&
    (!editing || canArrange(user,siteId,page))
}
export async function currentSite(req:PayloadRequest,siteId:string) {
  const site = await documentById(req,'site',siteId,'all',false)
  const latest = await documentById(req,'site',siteId,'all')
  if (site._status!=='published'||site.siteStatus!=='active') fail('PUBLISH_BLOCKED','/scope','请在已开放的网站安排改版。')
  const locales:Language[] = record(site.enabledModules).bilingual || record(latest.enabledModules).bilingual ? ['zh','en'] : ['zh']
  return {site,latest,siteId,locales}
}
type Context = Awaited<ReturnType<typeof currentSite>>

async function references(req:PayloadRequest,ctx:Context,doc:Obj):Promise<Dependencies> {
  const ids = new Set<number>()
  const blocks = records(doc.layout)
  for (const row of [...blocks,...blocks.flatMap(b=>[...records(b.items),...records(b.locations)]),
    ...records(doc.navigation).flatMap(n=>[n,...records(n.children)])]) {
    const target = row.targetPageId ?? row.pageId
    if (target!=null && can(req.user,'read',ctx.siteId,'pages',positive(target))) ids.add(positive(target))
  }
  const links:Dependencies['links'] = []
  if (ids.size) {
    const pages = await req.payload.find({...scoped(req),collection:'pages',draft:false,sort:'id',limit:ids.size,
      where:{and:[{site:{equals:+ctx.siteId}},{id:{in:[...ids]}},{_status:{equals:'published'}}]},select:{site:true}})
    for (const row of pages.docs) {
      if (row.site!==+ctx.siteId || !ids.has(row.id)) fail('NOT_FOUND')
      links.push([row.id,await getRevision(req,'page',String(row.id))])
    }
  }
  const documents = doc.relatedDocuments ?? []
  if (!featureIds(documents)) fail('INVALID_PLAN','/relatedDocuments','请先核对原版的资料关联。')
  const files:Dependencies['files'] = []
  if (documents.length) for (const locale of ctx.locales) {
    const rows = await publicDocuments(req.payload,+ctx.siteId,locale,{ids:documents,transactionID:req.transactionID})
    for (const {row,available} of rows) if (available || row.accessMode==='description') {
      files.push([row.id,positive(row.revision),row.expiresAt?Date.parse(row.expiresAt):null])
    }
  }
  const media = imageIds(blocks)
  const cover = group(doc.seo)?.ogImage
  if (cover!=null) media.add(positive(cover))
  return {documents,files,links,images:[...await readImageRevisions(req,ctx.siteId,media)].sort(([a],[b])=>a-b)}
}

async function load(req:PayloadRequest,ctx:Context,key:string) {
  const {siteId,site,locales} = ctx
  if (!targetRight(req.user,siteId,key)) fail('DENIED')
  const page = key.startsWith('page/')
  const objectId = id(key.slice(5))
  const live = page ? await documentById(req,'page',objectId,'all',false) : site
  const daily = page ? await documentById(req,'page',objectId,'all') : ctx.latest
  if (page && (String(live.site)!==siteId || String(daily.site)!==siteId || live._status!=='published' ||
      specialPage(live) || !pageRouteEnabled(site,live.slug,!!live.isHome))) {
    fail('INVALID_PLAN','/scope','页面已撤回、关闭或由专用入口维护，请取消本次改版并重选范围。')
  }
  const revision = await getRevision(req,page?'page':'site',objectId)
  const refs = await references(req,ctx,live)
  const stamp = releaseDigest(req,{siteId,key,revision,live,daily,refs,locales})
  const label = page ? titleOf(live) : '全站导航'
  return {live,daily,page,objectId,revision,refs,stamp,label}
}

export async function baseline(req:PayloadRequest,ctx:Context,key:string):Promise<Base> {
  if (!targetRight(req.user,ctx.siteId,key,true)) fail('DENIED')
  const {live,revision,refs,stamp,label} = await load(req,ctx,key)
  const fields = [...redesignSlots(live,key,ctx.locales).values()].map(slot=>slot.field)
  if (!fields.length) fail('INVALID_PLAN','/scope',label+' 暂无可单独改版的字段。')
  return {key,label,revision,publicAt:String(live.updatedAt),fields,refs,stamp,
    ...(key.startsWith('site/') && {menu:releaseDigest(req,live.navigation ?? [])})}
}

// A branch never owns a document or file. Follow the currently public links,
// excluding detached references and rechecking the licence on every merge.
async function fileChanges(req:PayloadRequest,ctx:Context,base:Base,refs:Dependencies,notes:string[],issues:string[]) {
  const ids = refs.documents
  const removed = base.refs.documents.filter(n=>!ids.includes(n))
  if (removed.length) notes.push('旧版的 '+removed.length+' 项资料已解除关联，改版不再引用。')
  if (!ids.length) return []
  const ready = new Set(refs.files.map(([documentId])=>documentId))
  const invalid = ids.filter(n=>!ready.has(n))
  if (!invalid.length) return invalid
  // Never interpret an invisible or cross-tenant relation as permission to delete.
  const owned = await req.payload.find({...scoped(req),collection:'documents',draft:false,limit:ids.length,
    where:{and:[{site:{equals:+ctx.siteId}},{id:{in:invalid}}]},
    select:{site:true,publicationState:true,withdrawnAt:true,expiresAt:true}})
  if (owned.docs.length!==invalid.length || owned.docs.some(row=>row.site!==+ctx.siteId ||
      !invalid.includes(row.id) || !can(req.user,'read',ctx.siteId,'documents',row.id))) {
    issues.push('无法核对已失效资料的归属或权限，请交本站资料负责人处理。')
    return []
  }
  if (owned.docs.some(row=>row.publicationState!=='withdrawn' && !row.withdrawnAt &&
      !(row.expiresAt && Date.parse(row.expiresAt)<=Date.now()))) {
    issues.push('资料或原件暂不可用，请先核对文件、语言和下载许可。仅明确撤回或到期的资料可在切换时剔除。')
    return []
  }
  notes.push('将剔除 '+invalid.length+' 项已撤回、过期或不可公开的资料，原件保持原状态。')
  return invalid
}

async function localizedPages(req:PayloadRequest,ctx:Context,pageId:string,key:string,edits:Edit[],removed:number[]) {
  const pages:PagePlan['pages'] = {}
  for (const locale of ctx.locales) {
    const live = await documentById(req,'page',pageId,locale,false)
    if (String(live.site)!==ctx.siteId || live._status!=='published') fail('NOT_FOUND')
    const page = structuredClone(live)
    const slots = redesignSlots(page,key,ctx.locales,locale)
    for (const edit of edits) slots.get(edit.key)?.set(edit.value)
    const patch:Obj = {}
    for (const name of ['title','leadMode']) if (page[name]!==live[name]) patch[name]=page[name]
    if (!isDeepStrictEqual(page.layout,live.layout)) {
      patch.layout = records(page.layout).map(row=>{
        if (typeof row.blockType!=='string'||!Object.hasOwn(byType,row.blockType)) fail('INVALID_PLAN')
        const keys = [...shared,...byType[row.blockType]]
        return Object.fromEntries(keys.filter(name=>Object.hasOwn(row,name)).map(name=>[name,row[name]]))
      })
    }
    if (Object.keys(patch).length && canArrange(req.user,ctx.siteId,pageId)) {
      const result = await pageDraft(req,ctx.site,live,patch,locale)
      if (result.imageChanges.length || result.recovered.size) fail('SCOPE_VIOLATION')
    }
    excludeFiles(page,removed)
    pages[locale] = {...page,_status:'draft'}
  }
  return pages
}
function excludeFiles(doc:Obj,removed:number[]) {
  if (!removed.length) return
  if (!featureIds(doc.relatedDocuments)) fail('INVALID_PLAN')
  doc.relatedDocuments = doc.relatedDocuments.filter(n=>!removed.includes(n))
}

export async function mergeTarget(req:PayloadRequest,ctx:Context,base:Base,edits:Map<string,Edit>,check:boolean) {
  const {key,label,revision,publicAt} = base
  const {live,daily,page,objectId,refs,stamp,revision:currentRevision} = await load(req,ctx,key)
  const editable = targetRight(req.user,ctx.siteId,key,true)
  const dependencies = ['当前版本 v'+currentRevision+
    ' · '+refs.images.length+' 张图片、'+refs.documents.length+' 项资料、'+refs.links.length+' 个页面去向']
  const blockers:string[] = []
  if (page && (daily.slug!==live.slug || daily.pageRole!==live.pageRole)) blockers.push('请先处理日常稿的路径或页面用途变更。')
  const menuChanged = !page && base.menu!==releaseDigest(req,live.navigation ?? [])
  const menuPending = !page && !isDeepStrictEqual(live.navigation,daily.navigation)
  if (menuChanged || menuPending) dependencies.push('导航在改版期间有其他修改，请逐项确认改版字段。')
  const draft = structuredClone(live)
  const retained = structuredClone(daily)
  const current = redesignSlots(draft,key,ctx.locales)
  const pending = redesignSlots(retained,key,ctx.locales)
  const apply:Edit[] = []
  const fields:RedesignField[] = base.fields.map(field=>{
    const item = current.get(field.key)
    const now = item?.field.value
    const later = pending.get(field.key)
    const next = later?.field.value
    const edit = edits.get(field.key)
    const detail = {...field,current:now,...(next!==now && {daily:next})}
    if (!edit) return detail
    const value = edit.value
    const clash = now!==value && (menuChanged || menuPending || now!==field.value || next!==now && next!==value)
    const resolution = clash && edit.stamp===stamp ? edit.resolution : undefined
    if (clash && !resolution) blockers.push(field.label+' 有冲突，请选取要公开的内容。')
    if (now!==value && (!clash || resolution==='proposed')) {
      if (!item || field.choices && !item.field.choices?.some(option=>option.value===value)) {
        blockers.push(field.label+' 已被移除或不再兼容，请保留当前公开版。')
      } else {
        item.set(newValue(item.field,value))
        apply.push(edit)
        // Carry the redesign into untouched draft fields only. An editor's
        // different unpublished value survives even when the public conflict
        // is resolved in favour of the redesign.
        if (later && next===now && !menuPending) later.set(value)
      }
    }
    return {...detail,proposed:value,conflict:clash,resolution}
  })
  const removed = await fileChanges(req,ctx,base,refs,dependencies,blockers)
  if (removed.length) {
    excludeFiles(draft,removed)
    if (isDeepStrictEqual(daily.relatedDocuments,live.relatedDocuments)) excludeFiles(retained,removed)
  }
  if (!isDeepStrictEqual(refs.images,base.refs.images)) dependencies.push('图片版本或授权有变，切换前按现行许可核对。')
  if (!isDeepStrictEqual(refs.files,base.refs.files)) dependencies.push('资料版本或许可有变，以当前可公开的版本为准。')
  if (!isDeepStrictEqual(refs.links,base.refs.links)) dependencies.push('关联页面有变化，以目前公开的去向为准。')
  const target:RedesignTarget = {key,label,revision,publicAt,fields,dependencies,editable,pending:daily._status==='draft'}
  let projection:RedesignProjection|undefined
  if (check && !blockers.length && (apply.length || removed.length)) {
    if (page) {
      const pages = await localizedPages(req,ctx,objectId,key,apply,removed)
      projection = {scope:'page',id:objectId,locales:ctx.locales,pages,draft:{...draft,_status:'draft'},retained}
    } else {
      if (!Array.isArray(draft.navigation) || !Array.isArray(retained.navigation)) fail('INVALID_PLAN')
      projection = {scope:'navigation',id:objectId,locales:ctx.locales,
        navigation:draft.navigation.map(record),retained:retained.navigation.map(record)}
    }
  }
  const expires = refs.files.reduce((limit,[,,date])=>Math.min(limit,date ?? Infinity),Infinity)
  return {target,stamp,projection,blockers:blockers.map(text=>label+' · '+text),removed,expires}
}

// Install only after every release decision has passed in the write
// transaction. The actual publish still goes through Payload's locked update,
// access checks, hooks and revision CAS. A retained draft is a version only.
export async function installRedesignPage(req:PayloadRequest,plan:PagePlan,after:boolean) {
  const expected = after ? plan.retained : plan.draft
  if (after && matchesPagePublication(expected,{...plan.draft,_status:'published'})) return
  await saveVersion({payload:req.payload,req,collection:req.payload.collections.pages.config,id:+plan.id,
    operation:'update',draft:true,returning:false,docWithLocales:{...structuredClone(expected),_status:'draft'}})
  const head = await req.payload.findVersions({...scoped(req,'all'),collection:'pages',limit:2,
    where:{and:[{parent:{equals:+plan.id}},{latest:{equals:true}}]}})
  if (head.docs.length!==1 || head.docs[0].version?._status!=='draft') fail('STALE')
  const saved = await documentById(req,'page',plan.id,'all')
  if (saved._status!=='draft'||!matchesPagePublication(expected,{...saved,_status:'published'})) {
    fail('STALE','/scope','无法完整保留页面和日常新稿，已取消整次切换。')
  }
  if (after && !matchesPagePublication(plan.draft,await documentById(req,'page',plan.id,'all',false))) fail('STALE')
}
