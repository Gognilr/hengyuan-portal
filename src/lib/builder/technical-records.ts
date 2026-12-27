import { isDeepStrictEqual } from 'node:util'
import type {PayloadRequest} from 'payload'
import { can, policyVersion, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { record as object, records, words } from '../design/text'
import { validGradeCode } from '../site/materials/grade-matrix'
import { carbonSamplePhotos } from '../site/materials/carbon-reference'
import type { TechnicalDraft } from '../site/materials/technical-contract'
import { validTargets } from '../trust/document-policy'
import { publicDocuments } from '../trust/document-read'
import { assignedDesignPack } from './brand-identity'
import { documentById, fail, positive, scoped, signature, type Language, type Obj } from './command-utils'
import { productStamp, readProduct, versionNumber } from './delivery-records'
import { enterpriseOwner } from './enterprise-records'
import { technicalRecommendations } from './page-catalogue'
import { readSiteImageMap } from './media-picker'
import { database } from './store'
import type { TechnicalTarget } from './technical-contract'

function pair(value:unknown) {
  const row = object(value)
  return {zh:words(row?.zh),en:words(row?.en)}
}
export function technicalOptions(product:Obj) {
  const applications = records(product.applications).flatMap(row=>validGradeCode(row.id) ?
    [{id:row.id,label:pair(row.label)}] : [])
  const grades = records(product.grades).flatMap(row=>validGradeCode(row.gradeCode) ?
    [{gradeCode:row.gradeCode,gradeTag:pair(row.gradeTag)}] : [])
  const matrix = records(product.specMatrix)
  const indicators = matrix.flatMap(row=>{
    if (!validGradeCode(row.id)) return []
    const entries = records(row.gradeEntries)
    const legacy = row.valueMode!=='gradeEntries' || !!(Array.isArray(row.gradeValues) && row.gradeValues.length) ||
      matrix.filter(other=>other.id===row.id).length!==1 ||
      entries.some(e=>!validGradeCode(e.gradeCode) || grades.filter(g=>g.gradeCode===e.gradeCode).length!==1 ||
        entries.filter(other=>other.gradeCode===e.gradeCode).length!==1)
    const original = (v:unknown) => typeof v==='number' && Number.isFinite(v) ? v :
      typeof v==='string' && v.trim() ? v : null
    const positions:unknown[] = Array.isArray(row.gradeValues) ? row.gradeValues : []
    const originals = [...positions.map(item=>({value:original(object(item)?.value)})),
      ...entries.map(e=>({gradeCode:words(e.gradeCode),value:original(e.value)}))]
    return [{id:row.id,name:pair(row.indicator),legacy,unit:words(row.unit),method:words(row.method),originals}]
  })
  return {applications,grades,indicators}
}

function archive(product:Obj) {
  const {technicalData:_technical,createdAt:_created,updatedAt:_updated,_status,_version,...rest} = product
  return rest
}
export function sameProduct(a:Obj,b:Obj) { return isDeepStrictEqual(archive(a),archive(b)) }

type Target = TechnicalTarget & {products:Set<number>; revision:string; language:Language}
async function targets(req:PayloadRequest,site:Obj,live:Obj,locale:Language) {
  const siteId = positive(site.id)
  const recommendations:Target[] = [], documents:Target[] = []
  const available = live.siteStatus==='active' && live._status==='published' && moduleEnabled(live,'products') &&
    (locale==='zh' || moduleEnabled(live,'bilingual'))
  for (const page of await technicalRecommendations(req,live,locale)) {
    recommendations.push({id:page.id,name:page.name,available,revision:page.revision,
      products:page.used,language:locale})
  }
  if (moduleEnabled(site,'downloads') && scopes(req.user,'read','documents').some(s=>s.site===siteId)) {
    const {docs} = await req.payload.find({...scoped(req,locale),collection:'documents',pagination:false,limit:0,
      where:{site:{equals:siteId}},sort:'id',
      select:{site:true,revision:true,title:true,version:true,category:true,applicability:true,languageTag:true}})
    const selected = docs.flatMap(row=>{
      const applicability:unknown = row.applicability
      if (row.site!==siteId || !can(req.user,'read',siteId,'documents',row.id,locale) ||
        (row.languageTag!==locale && row.languageTag!=='zh-en') || row.category==='batch' ||
        !validTargets(applicability)) return []
      const products = new Set(applicability.flatMap(t=>t.formKey===null &&
        can(req.user,'read',siteId,'products',t.productId) && can(req.user,'read',siteId,'technical',t.productId) ?
        [t.productId] : []))
      return products.size ? [{row,products}] : []
    })
    const files = available && moduleEnabled(live,'downloads') && selected.length ?
      await publicDocuments(req.payload,siteId,locale,{ids:selected.map(t=>t.row.id),transactionID:req.transactionID}) : []
    const eligible = new Map(files.filter(x=>x.available).map(x=>[x.row.id,x.row]))
    for (const {row,products} of selected) {
      const active = eligible.get(row.id)
      for (const id of products) {
        documents.push({id:row.id,name:[row.title || '资料 #'+row.id,row.version].filter(Boolean).join(' · '),
          revision:String(row.revision),language:locale,products:new Set([id]),
          available:!!active && active.revision===row.revision &&
            active.applicability.some(t=>t.formKey===null && t.productId===id)})
      }
    }
  }
  return {recommendations,documents}
}

export async function sampleOriginals(req:PayloadRequest,site:string) {
  if (!scopes(req.user,'read','media').some(s=>s.site===+site)) return
  const {docs} = await req.payload.find({...scoped(req),collection:'media',limit:0,pagination:false,
    where:{site:{equals:+site},fileDigest:{in:[...carbonSamplePhotos.values()]}},
    select:{site:true,fileDigest:true,revision:true}})
  const images = await readSiteImageMap(req,site,'zh',docs.map(d=>d.id))
  const matches = new Map<string,{id:number;revision:number}>()
  for (const [key,digest] of carbonSamplePhotos) {
    const found = docs.filter(d=>d.site===+site && d.fileDigest===digest && images.get(d.id)?.revision===d.revision)
    if (found.length===1) {
      const image = images.get(found[0].id)
      if (image) matches.set(key,{id:image.id,revision:image.revision})
    }
  }
  return matches
}

export async function technicalScope(req:PayloadRequest,siteId:string) {
  const site = await documentById(req,'site',siteId)
  if (!moduleEnabled(site,'products')) fail('DENIED')
  const owner = await enterpriseOwner(await database(req),siteId)
  const english = moduleEnabled(site,'bilingual')
  const pack = await assignedDesignPack(req,site)
  const live = await documentById(req,'site',siteId,'zh',false)
  const data = await targets(req,site,live,'zh')
  if (english) {
    const translated = await targets(req,site,live,'en')
    data.documents.push(...translated.documents)
    data.recommendations.push(...translated.recommendations)
  }
  return {owner,english,pack,...data}
}
export type TechnicalScope = Awaited<ReturnType<typeof technicalScope>>
function relevant(rows:Target[],id:number) {
  const selected = rows.filter(row=>row.products.has(id))
  const choices = new Map<number,TechnicalTarget>()
  for (const row of selected) {
    const original = choices.get(row.id)
    if (!original || row.available && !original.available) {
      choices.set(row.id,{id:row.id,name:row.name,available:row.available})
    }
  }
  return {choices:[...choices.values()],stamps:selected.map(row=>[row.id,row.language,row.revision,row.available])}
}

export async function technicalSnapshot(req:PayloadRequest,scope:TechnicalScope,product:number) {
  const siteId = String(scope.owner.id)
  const current = await readProduct(req,siteId,product,true)
  if (current.entryKind==='service') fail('NOT_FOUND')
  const live = await readProduct(req,siteId,product,false)
  const version = await versionNumber(req,scope.owner.id,product)
  const pages = relevant(scope.recommendations,product), files = relevant(scope.documents,product)
  const revision = signature('technical/table',{archive:productStamp(scope.owner,current,live,version),
    permissions:policyVersion(req.user),pack:scope.pack ?? null,english:scope.english,pages:pages.stamps,files:files.stamps})
  return {current,live,version,revision,options:technicalOptions(current),
    documents:files.choices,recommendations:pages.choices}
}

export function translationChanges(previous:TechnicalDraft,next:TechnicalDraft) {
  function english(draft:TechnicalDraft) {
    const entries = new Map<string,string>()
    const set = (keys:string[],text:string) => { if (text) entries.set(JSON.stringify(keys),text) }
    for (const s of draft.sheets) {
      set(['table',s.id],s.title.en)
      for (const r of s.rows) set(['row',s.id,r.id],r.name.en)
    }
    for (const s of draft.samples) { set(['sample',s.id],s.name.en); set(['processing',s.id],s.processing.en) }
    for (const m of draft.methods) {
      for (const key of ['scope','specimen','condition'] as const) set([key,m.id],m[key].en)
    }
    return entries
  }
  return !isDeepStrictEqual(english(previous),english(next))
}

export function technicalImpacts(previous:TechnicalDraft|null,next:TechnicalDraft,english:boolean,
  pages:TechnicalTarget[],documents:TechnicalTarget[]) {
  const result:string[] = []
  const before = new Map(previous?.sheets.map(s=>[s.id,s]))
  for (const table of next.sheets) {
    const old = before.get(table.id)
    before.delete(table.id)
    if (isDeepStrictEqual(table,old)) continue
    const changed = table.rows.filter(r=>!isDeepStrictEqual(old?.rows.find(o=>o.id===r.id),r))
    const removed = old?.rows.filter(r=>!table.rows.some(n=>n.id===r.id)) ?? []
    const summary = [...changed,...removed].some(r=>r.summary) ||
      old?.rows.some(r=>r.summary && changed.some(n=>n.id===r.id))
    const methods = changed.some(r=>r.cells.some(c=>c.methodId!==
      old?.rows.find(o=>o.id===r.id)?.cells.find(p=>p.columnId===c.columnId)?.methodId)) ||
      removed.some(r=>r.cells.some(c=>!!c.methodId))
    result.push([table.title.zh,'详情及对比',summary && '指标摘要',methods && '检验方法引用',
      english && '英文表',!table.active && '停用'].filter(Boolean).join(' · '))
  }
  for (const table of before.values()) result.push(table.title.zh+' · 已移除，核对原引用')
  if (!isDeepStrictEqual(previous?.samples ?? [],next.samples)) result.push('样品与加工状态 · 核对图片和原始粒度')
  for (const [title,items] of [['推荐页',pages],['关联资料',documents]] as const) {
    for (const item of items) result.push(title+' · '+item.name+(item.available ? ' · 核查引用' : ' · 失效'))
  }
  return result
}
