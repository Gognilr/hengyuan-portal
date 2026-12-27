import type { Site } from '../../payload-types'
import type { Payload } from 'payload'
import { liveSite, moduleEnabled } from '../../access/publicSite'
import { publicBrand } from '../builder/brand-identity'
import { brandProjection } from '../builder/editorial-image'
import { matchIndex, type IndexEntry } from '../discovery/projection'
import type { Locale } from '../design/public-model'
import { carbonDirectory } from './carbon-read'
import { carbonMethods, type CarbonMethod } from './carbon-methods'

// Search only within the already included product identities. Do not index a
// grade, method or sample as a separate page, or as a property of a form.
export async function carbonSearch(payload:Payload,site:Site,lang:Locale,allowed:IndexEntry[],query:string,
  aliases:{term:string;target:string}[]) {
  const matches = new Map<string,CarbonMethod>()
  if (site.designVersion!=='v1' || !moduleEnabled(site,'products') || !allowed.some(r=>r.kind==='product')) return matches
  const {docs} = await payload.find({collection:'sites',overrideAccess:false,draft:false,depth:0,
    context:{publicSiteScope:site.id,...brandProjection},locale:lang,fallbackLocale:false,limit:2,
    where:{and:[liveSite,{id:{equals:site.id}},{slug:{equals:site.slug}}]},select:{brandIdentity:true,updatedAt:true}})
  const owner = docs[0]
  if (docs.length!==1 || owner.id!==site.id || owner.updatedAt!==site.updatedAt) return matches
  const identity = await publicBrand(payload,{...owner})
  if (identity?.key!=='carbon') return matches
  const {records} = await carbonDirectory({...site,identity},lang)
  const byHref = new Map(records.map(r=>[r.href,r]))
  for (const entry of allowed) {
    if (entry.kind!=='product') continue
    const product = byHref.get(entry.href)
    if (!product || product.id!==entry.id || product.revision!==entry.updatedAt) continue
    const methods = carbonMethods(product).map(method=>({...entry,title:method.name,subtitle:method.code,method,
      terms:[method.version,method.condition,method.specimen,method.scope]}))
    const matched = matchIndex(methods,query,aliases)
    const result = matched.length===1 && methods.find(m=>m===matched[0])?.method
    if (result) matches.set(entry.href,{...result,values:result.values.slice(0,2)})
    if (matched.length) entry.terms = [...entry.terms,...matched.flatMap(row=>[row.title,row.subtitle,...row.terms])]
  }
  return matches
}
