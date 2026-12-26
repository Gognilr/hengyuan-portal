import type { Payload, Where } from 'payload'
import type { Actor } from '../../access/current'
import { ordinaryQueues } from '../../access/inbox'
import { hasAction } from '../../access/policy'
import type { Inquiry } from '../../payload-types'

export const pendingFilter = (siteId?:string|number):Where => ({
  and:[{status:{in:['new','processing']}}, ...(siteId!==undefined?[{site:{equals:siteId}}]:[])]
})
export function pendingLink(siteId?:string|number) {
  const qs=new URLSearchParams({'where[status][in][0]':'new','where[status][in][1]':'processing'})
  if (siteId!==undefined) qs.set('where[site][equals]',String(siteId))
  return '/admin/collections/inquiries?'+qs
}
type Pending = Pick<Inquiry, 'id' | 'site' | 'category' | 'contactName' | 'companyName' | 'sourcePage' | 'isAnonymous' |
  'productInterest' | 'status' | 'assignedTo' | 'claimedBy' | 'claimedByName' | 'claimedAt'>

/** Never request another site's totals, or substitute a visible zero for a hidden queue. */
export async function pendingWork(payload: Payload, user: Actor, siteId?: number) {
  const categories = siteId === undefined ? [] :
    ordinaryQueues.filter(queue => hasAction(user, 'receive', siteId, queue))
  if (!categories.length) return { total: null, byCategory: [], latest: [] as Pending[] }
  const where = pendingFilter(siteId)
  const common = { collection: 'inquiries' as const, overrideAccess: false, user }
  const [byCategory, recent] = await Promise.all([
    Promise.all(categories.map(async category => ({
      category,
      count: (await payload.count({ ...common, where: { and: [where, { category: { equals: category } }] } })).totalDocs,
    }))),
    payload.find({
      ...common, where, sort: 'createdAt', limit: 6, depth: 0,
      select: {
        site: true, category: true, contactName: true, companyName: true, productInterest: true,
        status: true, sourcePage: true, isAnonymous: true, assignedTo: true, claimedBy: true, claimedByName: true, claimedAt: true,
      },
    }),
  ])
  return { total: byCategory.reduce((sum, item) => sum + item.count, 0), byCategory, latest: recent.docs }
}
