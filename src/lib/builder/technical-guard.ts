import { isDeepStrictEqual } from 'node:util'
import { APIError, type CollectionBeforeChangeHook, type Field, type PayloadRequest } from 'payload'
import { currentAccount } from '../../access/current'
import { requestMap } from '../../access/request-map'
import { can } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { technicalProjection } from '../site/materials/technical-access'
import { emptyTechnical, type TechnicalDraft } from '../site/materials/technical-contract'
import { technicalDraft, technicalIssue } from '../site/materials/technical-validation'
import { relId } from '../trust/records'
import { fail, type Obj } from './command-utils'
import { readProduct } from './delivery-records'
import { readSiteImageMap } from './media-picker'
import { isBuilderTransaction } from './store'

const writes = requestMap<number>('technical-writes')
export async function withTechnicalEdit<T>(req:PayloadRequest,product:number,apply:()=>Promise<T>) {
  if (writes.has(req) || !await isBuilderTransaction(req)) fail('DENIED')
  writes.set(req,product)
  try { return await apply() } finally { writes.delete(req) }
}

export const technicalField:Field = {
  name:'technicalData',type:'json',label:'用途、牌号与技术指标',admin:{hidden:true,readOnly:true},
  access:{
    create:()=>false,
    update:({req,id})=>writes.has(req) && writes.get(req)===Number(id),
    read:({req})=>req.context.technicalProjection===technicalProjection.technicalProjection,
  },
}

export function technicalData(product:Obj):TechnicalDraft {
  if (product.technicalData==null) return emptyTechnical()
  if (!technicalDraft(product.technicalData)) fail('INVALID_PLAN','/technicalData','技术表结构需核对，保留原始档案。')
  return product.technicalData
}

export async function checkTechnicalImages(req:PayloadRequest,site:string,draft:TechnicalDraft) {
  const ids = draft.samples.flatMap(s=>s.image ? [s.image] : [])
  if (!ids.length) return
  const images = await readSiteImageMap(req,site,'zh',ids)
  if (draft.samples.some(s=>s.image && images.get(s.image)?.revision!==s.imageRevision)) {
    const message = '样品原图已变更或不可用，请重新选取本站有权使用的原图。'
    if (await isBuilderTransaction(req)) fail('INVALID_PLAN','/samples/image',message)
    throw new APIError(message,422)
  }
}

function keys(input:Obj) {
  const rows = (v:unknown) => Array.isArray(v) ? v : []
  return {applications:rows(input.applications).map(a=>({id:a?.id})),
    grades:rows(input.grades).map(g=>({gradeCode:g?.gradeCode}))}
}

// Native product updates may include all fields, and a publish can merge
// another editor's latest draft. Only the technical command changes the
// dossier. A combined archive release still needs both publication grants.
export const guardTechnical:CollectionBeforeChangeHook = async ({req,data,originalDoc,operation})=>{
  const product = originalDoc?.id
  if (writes.has(req) && writes.get(req)===product) return data
  if (data.technicalData!==undefined && !isDeepStrictEqual(data.technicalData ?? null,originalDoc?.technicalData ?? null)) {
    throw new APIError('请在工作室维护技术指标或从其历史版本恢复为草稿。',403)
  }
  if (operation!=='update' || !req.user) return data
  const publish = data._status==='published'
  if (!publish && data.grades===undefined && data.applications===undefined && !req.context.isRestoringVersion) return data
  const site = String(relId(originalDoc?.site))
  const {locale,fallbackLocale,context} = req
  try {
    const draft = await readProduct(req,site,product,true)
    const live = publish ? await readProduct(req,site,product,false) : undefined
    if (draft.technicalData==null && live?.technicalData==null) return data
    const value = technicalData(draft)
    const prior = live?._status==='published' ? technicalData(live) : undefined
    const issue = technicalIssue(value,keys({...draft,...data}),publish,prior)
    if (issue) throw new APIError(issue,422)
    if (!publish || isDeepStrictEqual(value,prior ?? emptyTechnical())) return data
    const actor = await currentAccount(req)
    if (!actor || !can(actor,'publish',site,'technical',product) || !can(actor,'publish',site,'products',product) ||
        !can(actor,'read',site,'technical',product)) throw new APIError('发布这一版还需要本站技术指标发布权限。',403)
    const owner = await req.payload.findByID({req,user:actor,overrideAccess:false,collection:'sites',
      id:+site,locale:'zh',fallbackLocale:false,draft:true,depth:0,disableErrors:true})
    if (!owner || !moduleEnabled(owner,'products')) throw new APIError('请先核对本站产品模块。',403)
    await checkTechnicalImages(req,site,value)
  } finally { Object.assign(req,{locale,fallbackLocale,context}) }
  return data
}
