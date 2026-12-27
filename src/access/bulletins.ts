import type { Access, AccessResult, CollectionAfterReadHook, Where } from 'payload'
import { bulletinProjection, bulletinWindow, eligibleBulletins, noticeFields } from '../lib/site/bulletins'
import { tenantScopedRead } from './tenantAccess'

// Apply the existing tenant/module/locale grant first. Anonymous generic
// queries cannot select, count or filter on managed content or attachments.
export function bulletinRead(collection:'posts'|'ir-reports'):Access {
  const tenant = tenantScopedRead({collection,hasDrafts:collection === 'posts'})
  return async (args):Promise<AccessResult> => {
    const {req} = args
    const scope = await tenant(args)
    if (req.user || typeof scope === 'boolean') return scope
    const site = req.context.publicSiteScope
    const locale = req.locale
    if (req.context.bulletinProjection !== bulletinProjection.bulletinProjection || !site ||
        (typeof site !== 'number' && typeof site !== 'string') || (locale !== 'zh' && locale !== 'en')) {
      const and:Where[] = [scope,{bulletin:{exists:false}}]
      // Legacy results that already declare an origin also need the scoped
      // relationship check below. A raw read cannot bypass it.
      if (collection === 'posts') and.push({or:[{category:{not_equals:'procurement'}},
        {procurementStage:{exists:false}},{procurementStage:{not_equals:'awarded'}},{relatedPost:{exists:false}}]})
      return {and}
    }
    // A title search, a single slug and a page of a sitemap may omit the
    // origin. Resolve the complete relationship index under exactly the same
    // scope, without recursively executing this access function.
    const base = {req,overrideAccess:true,locale,fallbackLocale:false,draft:false,depth:0,limit:0,pagination:false} as const
    const or:Where[] = []
    if (collection === 'posts') {
      or.push({category:{in:['company_news','industry_news']},bulletin:{exists:false}})
      const {docs} = await req.payload.find({...base,collection,select:noticeFields,
        where:{and:[scope,{category:{in:['procurement','disclosure']}}]}})
      const ids = eligibleBulletins(docs,site,locale).map(row => row.id)
      if (ids.length) or.push({id:{in:ids}})
    } else {
      const {docs} = await req.payload.find({...base,collection,where:scope,
        select:{site:true,category:true,title:true,publishedAt:true,bulletin:true}})
      const ids = eligibleBulletins(docs,site,locale).map(row => row.id)
      if (ids.length) or.push({id:{in:ids}})
    }
    return or.length ? {and:[scope,{or}]} : {id:{exists:false}}
  }
}

// Even the server projection only gets the approved title archive. In
// particular, remove SEO copy, covers and descriptions before route metadata,
// list cards, search snippets or legacy detail templates can see them.
export const maskBulletin:CollectionAfterReadHook = ({doc,req,overrideAccess}) => {
  if (overrideAccess || req.user || doc.bulletin == null) return doc
  const window = bulletinWindow(doc,req.locale === 'zh' ? 'zh' : 'en')
  if (!window) return {id:doc.id}
  if (window.archived) {
    const {id,site,_status,category,title,slug,publishedAt,updatedAt,noticeCode,reportCode,bulletin} = doc
    return {id,site,_status,category,title,slug,publishedAt,updatedAt,noticeCode,reportCode,
      bulletin:{...bulletin,correction:'',originId:null,originCode:''}}
  }
  // A legacy row can enter the studio with additional publication fields.
  // Its old teaser and cover were not part of the approved bulletin.
  delete doc.seo
  delete doc.coverImage
  delete doc.coverImageUrl
  delete doc.exchangeTag
  if (!window.files) {
    delete doc.attachments
    delete doc.originalApproval
    delete doc.file
  }
  return doc
}
