import type { Payload, PayloadRequest, Where } from 'payload'
import { liveSite, moduleEnabled, postEnabled } from '../../access/publicSite'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { resolveDesign } from '../design/resolve'
import { publicModulePath } from './module-path'
import { postIdentity, visiblePost } from './news'
import { bulletinProjection } from './bulletins'
import { productPath } from './product-routes'
import { pageRouteEnabled, routeCollisionKey, routeEnabled, validSlug } from './routes'

function publicRead(siteId: number | string, locale: 'zh'|'en', req?: PayloadRequest) {
  // A write checks public state on the caller's transaction, independent of
  // the editor's collection grants. No document is returned to that caller.
  // The anonymous route additionally keeps the collection access filters.
  return { locale, depth:0, draft:false, fallbackLocale:false, pagination:false, limit:0,
    ...(req ? { req, overrideAccess:true } : { overrideAccess:false, context:{ publicSiteScope:siteId } }) } as const
}

const published = (siteId: number|string): Where => ({
  and:[{site:{equals:siteId}},{_status:{equals:'published'}}],
})

// SQLite's ASCII comparison cannot identify equivalent Unicode spellings.
// Only scan the path projection after an actual alias is selected. Exact
// direct page reads stay independent of this collision check.
export async function publishedRouteKeys(payload: Payload, siteId: number|string, locale: 'zh'|'en', req?: PayloadRequest) {
  const rows = await payload.find({ ...publicRead(siteId,locale,req), collection:'pages', where:published(siteId),
    select:{site:true,slug:true,isHome:true,pageRole:true,title:true} })
  const keys = new Map<string,typeof rows.docs>()
  for (const row of rows.docs) {
    if (String(row.site) !== String(siteId) || (!row.isHome && !row.slug)) continue
    const key = row.isHome || row.slug === 'home' ? '/' : routeCollisionKey('/' + row.slug)
    if (!key) continue
    const group = keys.get(key) ?? []
    group.push(row)
    keys.set(key,group)
  }
  return keys
}

/** The destination is a decoded, site-relative path. Aliases are resolved
 * separately and must terminate at a real public page or registered route. */
export async function reachableRedirectTarget(
  payload: Payload, siteId: number|string, path: string, locale: 'zh'|'en', req?: PayloadRequest,
  pages?: Awaited<ReturnType<typeof publishedRouteKeys>>,
) {
  if (!path.startsWith('/') || path === '/home') return false
  const base = publicRead(siteId,locale,req)
  const { docs } = await payload.find({ ...base, collection:'sites', limit:1,
    where:{and:[liveSite,{id:{equals:siteId}}]},
    select:{slug:true,designVersion:true,theme:true,themeVersion:true,name:true,shortName:true,enabledModules:true} })
  const site = docs[0]
  if (!site || String(site.id) !== String(siteId) || resolveDesign(site).kind === 'unsupported' ||
      !routeEnabled(site,path.slice(1))) return false
  const v1 = site.designVersion === 'v1'
  if ((v1 && !validSlug(site.slug)) || (locale === 'en' && !moduleEnabled(site,'bilingual'))) return false
  const route = publicModulePath(path)
  const key = routeCollisionKey(path)
  if (!key) return false
  if (!route) {
    const home = path === '/'
    const slug = home ? 'home' : path.slice(1)
    if (!pageRouteEnabled(site,slug,home)) return false
    const matches = (pages ?? await publishedRouteKeys(payload,siteId,locale,req)).get(key)
    if (matches?.length !== 1) return false
    const page = matches[0]
    if (!v1 && home) return page.isHome === true || page.slug === 'home'
    return page.slug === slug && !!page.isHome === home && (!v1 ||
      ((page.pageRole === 'home') === home && hasVisiblePublicationText(page.title)))
  }
  if (v1 && path !== '/products' && path !== '/news' &&
      (!hasVisiblePublicationText(site.name) || (locale === 'en' && !hasVisiblePublicationText(site.shortName)))) return false
  if (route.kind === 'index') return true
  if (route.module === 'products') {
    const rows = await payload.find({ ...base, collection:'products', where:published(siteId),
      select:{slug:true,name:true} })
    const matches = rows.docs.filter(row => routeCollisionKey(productPath(row.slug) ?? '') === key)
    return matches.length === 1 && matches[0].slug === route.slug && (!v1 || hasVisiblePublicationText(matches[0].name))
  }
  const rows = await payload.find({ ...base, collection:'posts', where:published(siteId),
    overrideAccess:false,req:req?.transactionID ? {transactionID:req.transactionID} : undefined,
    context:{publicSiteScope:siteId,...bulletinProjection},
    select:postIdentity })
  const matches = rows.docs.filter(row => routeCollisionKey('/news/' + row.slug) === key)
  const post = matches[0]
  if (matches.length !== 1 || post.slug !== route.slug || !visiblePost(post,siteId,locale)) return false
  return postEnabled(site,post.category)
}
