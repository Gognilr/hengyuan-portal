import type { Payload, PayloadRequest } from 'payload'
import { record, records, words } from '../design/text'
import { e9Id } from '../site/applications'
import { relId } from './records'

type QuoteProduct = {
  id:number; site:number; _status:'published'; entryKind:'product'; updatedAt:string; name:string
  forms:{key:string;name:string}[]; grades:{gradeCode:string;gradeTag:string}[]
}

// P09 stays independent of the catalogue switch. Consult only the live,
// same-site dependency fields, never drafts, specifications or product URLs.
// This private projection does not grant access to the product collection.
export async function quoteProducts(payload:Payload,site:number,ids:number[]|null,locale:'zh'|'en',
  req?:Partial<PayloadRequest>) {
  const products = new Map<number,QuoteProduct>()
  if (!e9Id(site) || (ids && (!ids.length || ids.some(id=>!e9Id(id))))) return products
  const {docs} = await payload.db.find<Record<string,unknown>>({req,collection:'products',locale,
    pagination:false,limit:0,sort:'id',where:{and:[{site:{equals:site}},{_status:{equals:'published'}},
      ...(ids ? [{id:{in:ids}}] : [])]},
    select:{site:true,_status:true,updatedAt:true,entryKind:true,name:true,
      forms:{name:true,key:true},grades:{gradeCode:true,gradeTag:true}}})
  const local = (value:unknown) => words(typeof value === 'string' ? value : record(value)?.[locale])
  for (const row of docs) {
    const id = e9Id(row.id)
    if (!id || e9Id(relId(row.site)) !== site || row._status !== 'published' || row.entryKind === 'service' ||
        !local(row.name) || (row.forms != null && !Array.isArray(row.forms)) ||
        (row.grades != null && !Array.isArray(row.grades))) continue
    const forms = records(row.forms).map(form=>({key:typeof form.key === 'string' ? form.key : '',name:local(form.name)}))
    const grades = records(row.grades).map(grade=>({gradeCode:typeof grade.gradeCode === 'string' ? grade.gradeCode : '',
      gradeTag:local(grade.gradeTag)}))
    if ((Array.isArray(row.forms) && forms.length !== row.forms.length) ||
        (Array.isArray(row.grades) && grades.length !== row.grades.length)) continue
    products.set(id,{id,site,_status:'published',entryKind:'product',updatedAt:words(row.updatedAt),
      name:local(row.name),forms,grades})
  }
  return products
}
