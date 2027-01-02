import type { Payload, PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { scoped } from '../builder/command-utils'
import { hasVisiblePublicationText } from '../builder/publication-language'
import type { Locale } from '../design/public-model'
import { technicalProjection } from './materials/technical-access'
import { technicalTables } from './materials/technical-projection'
import { addressableProducts } from './product-routes'

// Only the published revision can be attached. A staging site's authorised editor
// can preview the same table before launch, without making the site public.
export async function specificationProducts(payload:Payload, site:number, locale:Locale, ids:Set<number>, req?:PayloadRequest) {
  if (!ids.size || req && !can(req.user,'read',site,'products',undefined,locale)) return []
  const base = {
    ...(req ? scoped(req,locale) : { locale, depth:0, fallbackLocale:false, overrideAccess:false } as const),
    collection:'products', draft:false, limit:0, pagination:false,
    where:{site:{equals:site},_status:{equals:'published'}},
    context:req ? {} : {publicSiteScope:site},
  } as const
  const identity = { site:true, slug:true, _status:true, updatedAt:true } as const
  const owners = addressableProducts((await payload.find({...base,select:identity})).docs,site)
    .filter(p=>ids.has(p.id) && (!req || can(req.user,'read',site,'products',p.id,locale) &&
      can(req.user,'read',site,'technical',p.id,locale)))
  if (!owners.length) return []
  const {docs} = await payload.find({
    ...base, where:{...base.where,id:{in:owners.map(p=>p.id)}}, context:{...base.context,...technicalProjection},
    select:{...identity,name:true,entryKind:true,applications:true,grades:true,technicalData:true},
  })
  return docs.flatMap(row=>{
    if (row.site!==site || row._status!=='published' || row.entryKind==='service' || !hasVisiblePublicationText(row.name) ||
      !owners.some(p=>p.id===row.id && p.slug===row.slug && p.updatedAt===row.updatedAt)) return []
    return [{id:row.id,name:row.name,slug:row.slug,revision:row.updatedAt,sheets:technicalTables(row,locale)}]
  })
}
