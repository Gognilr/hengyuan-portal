import { isDeepStrictEqual } from 'node:util'
import { APIError, type CollectionBeforeChangeHook, type Field, type FieldAccess, type PayloadRequest } from 'payload'
import { currentAccount } from '../../access/current'
import { requestMap } from '../../access/request-map'
import { can } from '../../access/policy'
import { deliveryProjection } from '../site/delivery-projection'
import { relId } from '../trust/records'
import { checkDelivery, productDelivery, readProduct } from './delivery-records'
import { enterpriseOwner } from './enterprise-records'
import { database, isBuilderTransaction } from './store'

const edits = requestMap<number>('delivery-edits')
export async function withDeliveryEdit<T>(req:PayloadRequest,id:number,run:()=>Promise<T>) {
  if (edits.has(req) || !await isBuilderTransaction(req)) throw new APIError('形态操作无法保存。',403)
  edits.set(req,id)
  try { return await run() } finally { edits.delete(req) }
}
const update:FieldAccess = ({req,id}) => edits.has(req) && String(edits.get(req)) === String(id)
const access = { create:()=>false,update }
export const deliveryFields:Field[] = [
  {name:'substanceId',type:'number',min:1,label:'物质档案编号',access,admin:{readOnly:true}},
  {name:'forms',type:'array',label:'交付形态',maxRows:32,access,admin:{readOnly:true},
    fields:[
      {name:'key',type:'text',label:'形态标识',required:true,maxLength:64},
      {name:'name',type:'text',label:'形态名称',localized:true,required:true,maxLength:120},
      {name:'packaging',type:'textarea',label:'包装与交付条件',localized:true,maxLength:2000},
      {name:'inquiry',type:'textarea',label:'询问事项',localized:true,maxLength:2000},
      {name:'image',type:'number',label:'本站图片编号',min:1},
      {name:'imageRevision',type:'number',label:'图片版本',min:1},
      {name:'producedAt',type:'text',label:'产出日期',maxLength:10},
      {name:'productionRef',type:'text',label:'生产记录依据',maxLength:240,admin:{hidden:true},
        access:{read:({req})=>req.context.deliveryProjection === deliveryProjection.deliveryProjection}},
    ]},
]

// The native editor can publish the complete product, but it may not amend
// an approved delivery scope or release another editor's unreviewed forms.
export const guardDelivery:CollectionBeforeChangeHook = async ({req,originalDoc,data,operation}) => {
  const id = originalDoc?.id
  if (edits.has(req) && edits.get(req) === id) return data
  if (data.forms != null && !isDeepStrictEqual(data.forms,originalDoc?.forms ?? []) ||
      data.substanceId != null && data.substanceId !== originalDoc?.substanceId ||
      data.forms === null && originalDoc?.forms?.length || data.substanceId === null && originalDoc?.substanceId != null) {
    throw new APIError('请在工作室的“物质、形态与包装”中维护并核对这组记录。',403)
  }
  if (operation !== 'update' || data._status !== 'published' || !req.user) return data
  const site = String(relId(originalDoc?.site))
  // A draft that clears the last form must pass the same check as an addition.
  const prior = req.locale
  try {
    const draft = await readProduct(req,site,id,true)
    const live = await readProduct(req,site,id,false)
    const next = productDelivery(draft)
    if (live._status === 'published' ? isDeepStrictEqual(next,productDelivery(live))
      : !next.forms.length && !next.substanceId) return data
    const actor = await currentAccount(req)
    if (!can(actor,'publish',site,'delivery',id) || !can(actor,'publish',site,'products',id)) {
      throw new APIError('发布交付形态的更改还需本站形态发布权限。',403)
    }
    await checkDelivery(req,await enterpriseOwner(await database(req),site),next)
  } finally { req.locale = prior }
  return data
}
