import type { Payload, Where } from 'payload'
import type { TenantUser } from '../../access/tenantAccess'

export const pendingFilter = (siteId?:string|number):Where => ({
  and:[{status:{in:['new','processing']}}, ...(siteId!==undefined?[{site:{equals:siteId}}]:[])]
})
export function pendingLink(siteId?:string|number) {
  const qs=new URLSearchParams({'where[status][in][0]':'new','where[status][in][1]':'processing'})
  if (siteId!==undefined) qs.set('where[site][equals]',String(siteId))
  return '/admin/collections/inquiries?'+qs
}
/** Payload enforces collection access on every count and every detail lookup. */
export async function pendingWork(payload:Payload, user:TenantUser, sites:{id:string|number}[], enabled:boolean) {
  const none={total:0,byCategory:[0,0,0],bySite:new Map<string,number>(),latest:[] as any[]}
  if (!enabled) return none
  const userArg=user as Parameters<Payload['find']>[0]['user']
  const where=pendingFilter(), common={collection:'inquiries' as const,overrideAccess:false,user:userArg}
  const [tot, cats, perSite, recent]=await Promise.all([
    payload.count({...common,where}),
    Promise.all(['inquiry','complaint','career'].map(category=>payload.count({...common,where:{and:[where,{category:{equals:category}}]}}))),
    Promise.all(sites.map(async s=>[String(s.id),(await payload.count({...common,where:pendingFilter(s.id)})).totalDocs] as const)),
    payload.find({...common,where,sort:'createdAt',limit:6,depth:1}),
  ])
  return {total:tot.totalDocs,byCategory:cats.map(x=>x.totalDocs),bySite:new Map(perSite),latest:recent.docs}
}
