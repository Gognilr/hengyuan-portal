import { cache } from 'react'
import { directoryVisible, sameDirectory } from './builder/legacy'
import { englishDirectory } from './site/directory-language'
import { completeModuleLocale } from './site/module-locale'
import { expandModules } from './site/context'
import { decodeRoutePath, encodeRouteSlug, isDedicated, readableAliasSlug, routeCollisionKey, routeEnabled } from './site/routes'
import { publishedRouteKeys, reachableRedirectTarget } from './site/redirect-target'
import { liveSite, moduleEnabled } from '../access/publicSite'
import { headers } from 'next/headers'
import { permitsPreview } from '../access/preview'
import { currentAccount } from '../access/current'
import { createLocalReq, getPayload, type Payload } from 'payload'
import config from '@payload-config'
import { formatDateStr, parseLocale, type LocaleCode } from './format'

export { formatDateStr, parseLocale, type LocaleCode }

async function previewAccount(payload: Payload) {
  const { user } = await payload.auth({ headers: await headers() })
  if (!user || user.collection !== 'users') return null
  return currentAccount(await createLocalReq({ user, fallbackLocale: false }, payload))
}

export const getAllSites = cache(async function getAllSites(locale: LocaleCode = 'zh') {
  const payload = await getPayload({ config })
  const select = {
    name:true, shortName:true, slug:true, domain:true, industrySector:true, updatedAt:true,
    siteStatus:true, _status:true, designVersion:true, listed:true, directoryGroup:true, enabledModules:true,
  } as const
  const base = { overrideAccess:false, fallbackLocale:false, draft:false, depth:0, pagination:false, limit:0 } as const
  // Always have an explicit Chinese destination. Never let fallback text
  // certify English availability. All three reads are batched, not per-site.
  const res = await payload.find({...base, collection:'sites', locale:'zh', where:liveSite,
    sort:['createdAt','id'], select })
  const listed=res.docs.filter(directoryVisible)
  if (locale !== 'en') return listed
  const eligible=listed.filter(site=>moduleEnabled(site,'bilingual')).map(site=>site.id)
  if (!eligible.length) return listed
  const [translated,homes] = await Promise.all([
    payload.find({...base, collection:'sites', locale:'en', select,
      where:{and:[liveSite,{id:{in:eligible}}]} }),
    payload.find({...base, collection:'pages', locale:'en',
      select:{site:true,_status:true,isHome:true,slug:true,title:true,pageRole:true},
      where:{and:[{site:{in:eligible}},{_status:{equals:'published'}},
        {or:[{isHome:{equals:true}},{slug:{equals:'home'}}]}]} }),
  ])
  return englishDirectory(listed,translated.docs,homes.docs)
})

/** Only the shell projection may cross a client component boundary. */
export function siteSwitches(site: any, sites: any[]) {
  return sites.filter(other => sameDirectory(site, other)).map(
    ({ slug, shortName, industrySector, domain, enabledModules, designVersion }) => ({
      slug, shortName, industrySector, domain,
      bilingual: moduleEnabled({ enabledModules, designVersion }, 'bilingual'),
    }),
  )
}

export const getSiteBySlug = cache(async function getSiteBySlug(slug: string, locale: LocaleCode = 'zh', preview?: string, page='home'): Promise<any> {
  const payload = await getPayload({ config })
  // A preview is a short-lived capability AND a live authenticated site membership.
  const user = preview ? await previewAccount(payload) : null
  if(preview && !user)return null
  const where: any = { slug: { equals: slug } }
  if (!preview) {
    where._status = { equals: 'published' }
    where.siteStatus = { equals: 'active' }
  }
  const res = await payload.find({
    collection: 'sites',
    locale,
    ...(preview ? { fallbackLocale: false as const } : {}),
    draft: Boolean(preview),
    where,
    limit: 1,
    overrideAccess: false, user, depth:0,
  })
  const site=res.docs[0]
  if(preview && (!site || !permitsPreview(payload.secret,user,preview,{site:slug,page,lang:locale},site.id)))return null
  if (!site || site.slug !== slug || (!preview && (site._status !== 'published' || site.siteStatus !== 'active')) ||
      (site.designVersion === 'v1' && locale === 'en' && !moduleEnabled(site,'bilingual'))) return null
  const enabledModules = expandModules(site)
  // Do not carry a stale module link onto a public route.
  function links(items: any[]): any[] {
    return items.filter(n => {
      if (typeof n?.href !== 'string') return false
      // V1 page relations are projected from the current published page ID,
      // so a previous slug stored in href cannot hide a newly renamed page.
      if (site.designVersion === 'v1' && n.targetKind === 'page' && n.pageId) return true
      const raw = n.href.split(/[?#]/)[0]
      if (/^https?:\/\//i.test(raw)) return true
      const path = decodeRoutePath(raw.startsWith('/') ? raw : '/' + raw)
      if (path == null) return false
      if (path.startsWith('/sites/')) {
        const [, , target, ...parts] = path.split('/')
        return target !== site.slug || routeEnabled(site,parts.join('/'))
      }
      return routeEnabled(site,path.slice(1))
    })
      .map(n => ({...n, ...(Array.isArray(n.children) ? { children: links(n.children) } : {})}))
  }
  let logo: unknown = site.logo
  if (site.designVersion !== 'v1' && site.logo != null) {
    // The old header expects an object and would otherwise display a sample
    // picture for a numeric ID. Expose only the URL of a permitted public logo.
    const id = typeof site.logo === 'object' ? site.logo.id : site.logo
    const {docs} = await payload.find({collection:'media',overrideAccess:false,depth:0,limit:1,
      context:{publicSiteScope:site.id},where:{id:{equals:id}},
      select:{site:true,category:true,filename:true,purpose:true,visibility:true,mimeType:true}})
    const file = docs[0]
    logo = file?.filename && !/[/\\]/.test(file.filename) && (file.site==null || file.site===site.id) &&
      file.purpose==='editorial' && file.visibility==='public' && !['notice','tds'].includes(String(file.category))
      ? {url:'/api/media/file/'+encodeURIComponent(file.filename)} : null
  }
  return { ...site, logo, enabledModules, navigation: links(site.navigation ?? []) }
})

export const getSitePage = cache(async function getSitePage(
  siteId: string | number,
  pageSlug: string,
  locale: LocaleCode = 'zh',
  preview?: string,
  siteSlug?: string,
  strict = false,
) {
  const payload = await getPayload({ config })
  const user = preview ? await previewAccount(payload) : null
  if(preview && (!siteSlug || !permitsPreview(payload.secret,user,preview,{site:siteSlug,page:pageSlug,lang:locale},siteId)))return null
  const where: any =
    pageSlug === 'home'
      ? {
          and: [
            { site: { equals: siteId } },
            { or: [{ isHome: { equals: true } }, { slug: { equals: 'home' } }] },
          ],
        }
      : {
          and: [{ site: { equals: siteId } }, { slug: { equals: pageSlug } }],
        }

  if (!preview) {
    where.and.push({ _status: { equals: 'published' } })
  }

  const res = await payload.find({
    collection: 'pages',
    locale,
    draft: Boolean(preview), user,
    where,
    limit: 1,
    ...(strict || preview ? { fallbackLocale:false as const } : {}),
    depth: strict ? 0 : 2,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const page = res.docs[0]
  if (preview && (!page || !siteSlug ||
      !permitsPreview(payload.secret, user, preview, { site: siteSlug, page: pageSlug, lang: locale },
        siteId, Date.now(), page.id))) return null
  return (page as any) || null
})

export async function getSiteRedirect(siteId: string | number, fromPath: string, site?: any, locale: LocaleCode = 'zh') {
  const source = fromPath.startsWith('/') ? fromPath.slice(1) : fromPath
  if (!readableAliasSlug(source) || (site && String(site.id) !== String(siteId))) return null
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection:'redirects', depth:0, pagination:false, limit:0, overrideAccess:false,
    context:{ publicSiteScope:siteId }, select:{from:true,to:true,statusCode:true,site:true},
    where:{and:[{site:{equals:siteId}},{active:{equals:true}}]},
  })
  if (!docs.length) return null
  // Match by original spelling only. The folded key detects ambiguity, never
  // chooses a different historical page or alias when no exact match exists.
  const aliases = new Map<string,typeof docs>()
  for (const row of docs) {
    if (String(row.site) !== String(siteId) || typeof row.from !== 'string') continue
    const key = routeCollisionKey(row.from)
    if (!key) continue
    const group = aliases.get(key) ?? []
    group.push(row)
    aliases.set(key,group)
  }
  let current = '/' + source
  if (!aliases.has(routeCollisionKey(current))) return null
  const pages = await publishedRouteKeys(payload,siteId,locale)
  const visited = new Set<string>()
  let temporary = false
  let fragment = ''
  for (let depth = 0; depth < 12; depth++) {
    const key = routeCollisionKey(current)
    if (!key || visited.has(key)) return null
    visited.add(key)
    const matches = aliases.get(key)
    if (!matches || current === '/' || isDedicated(current.slice(1))) {
      if (!depth || !await reachableRedirectTarget(payload,siteId,current,locale,undefined,pages)) return null
      return { to:encodeRouteSlug(current) + fragment, statusCode:temporary ? '302' as const : '301' as const }
    }
    if (depth === 11 || pages.has(key) || !readableAliasSlug(current.slice(1)) ||
        matches.length !== 1 || decodeRoutePath(matches[0].from) !== current) return null
    const {to,statusCode} = matches[0]
    if (!to || /[\\\u0000-\u001f\u007f]/.test(to) || to.startsWith('//')) return null
    temporary = temporary || statusCode === '302'
    if (/^https?:\/\//i.test(to)) {
      // Historical explicit web links only. Never forward a preview signature.
      if (!site || (site.designVersion != null && site.designVersion !== 'legacy') || /\s/.test(to)) return null
      try {
        const url = new URL(to)
        if (url.username || url.password || url.searchParams.has('preview')) return null
        return { to:url.href, statusCode:temporary ? '302' as const : '301' as const }
      } catch { return null }
    }
    const [path,hash,...rest] = to.split('#')
    if (!path || to.includes('?') || rest.length || (hash && !/^[\w-]+$/.test(hash))) return null
    const decoded = decodeRoutePath(path.startsWith('/') ? path : '/' + path)
    if (!decoded || !routeEnabled(site,decoded.slice(1))) return null
    current = decoded
    fragment = hash ? '#' + hash : ''
  }
  return null
}

// A legacy site may deliberately depend on Payload's original fallback. Decide
// from the published tenant, never from a browser parameter or an editor draft.
const localizedRead = cache(async (siteId: string | number, locale: LocaleCode, strictV1 = false):
  Promise<{locale:LocaleCode; fallbackLocale?:false} | null> => {
  if (locale !== 'en' && !strictV1) return { locale }
  const payload = await getPayload({config})
  const {docs} = await payload.find({collection:'sites',where:{and:[liveSite,{id:{equals:siteId}}]},
    overrideAccess:false,depth:0,limit:1,select:{designVersion:true,enabledModules:true}})
  const site = docs[0]
  if (!site || (site.designVersion === 'v1' && locale === 'en' && !moduleEnabled(site,'bilingual'))) return null
  return site.designVersion === 'v1' ? {locale,fallbackLocale:false as const} : {locale}
})

export async function getSiteProducts(siteId: string | number, locale: LocaleCode = 'zh') {
  const policy = await localizedRead(siteId,locale)
  if (!policy) return {categories:[] as any[], products:[] as any[]}
  const payload = await getPayload({ config })
  const [categoriesRes, productsRes] = await Promise.all([
    payload.find({
      collection: 'product-categories',
      ...policy,
      where: { site: { equals: siteId } },
      sort: ['sortOrder','id'],
      limit: 0, pagination: false, depth: 0,
      overrideAccess: false, context:{publicSiteScope:siteId},
    }),
    payload.find({
      collection: 'products',
      ...policy,
      where: {
        and: [{ site: { equals: siteId } }, { _status: { equals: 'published' } }],
      },
      sort: ['name','id'],
      limit: 0, pagination: false,
      depth: 2,
      overrideAccess: false, context:{publicSiteScope:siteId},
    }),
  ])

  return {
    categories: (policy.fallbackLocale === false ? categoriesRes.docs.filter(item => item.name?.trim()) : categoriesRes.docs) as any[],
    products: (policy.fallbackLocale === false ? productsRes.docs.filter(item => item.name?.trim()) : productsRes.docs) as any[],
  }
}

export async function getProductBySlug(
  siteId: string | number,
  productSlug: string,
  locale: LocaleCode = 'zh',
) {
  const policy = await localizedRead(siteId,locale)
  if (!policy) return null
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'products',
    ...policy,
    where: {
      and: [
        { site: { equals: siteId } },
        { slug: { equals: productSlug } },
        { _status: { equals: 'published' } },
      ],
    },
    limit: 1,
    depth: 2,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  if (policy.fallbackLocale === false && !res.docs[0]?.name?.trim()) return null
  return (res.docs[0] as any) || null
}

export async function getSitePrices(siteId: string | number, locale: LocaleCode = 'zh') {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'prices',
    locale,
    where: { and: [{ site: { equals: siteId } },{publicationState:{equals:'approved'}},{quotedAt:{less_than_equal:new Date().toISOString()}}] },
    sort: '-quotedAt',
    pagination: false, limit: 0,
    depth: 0,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })

  const now = Date.now()
  const active: any[] = []
  const archived: any[] = []

  for (const item of res.docs as any[]) {
    if (item.publicationState !== 'approved' || !item.sourceRef?.trim() || !(Date.parse(item.quotedAt) <= now)) continue
    const expired = item.validUntil ? new Date(item.validUntil).getTime() < now : false
    if (item.archived || expired) {
      archived.push({ ...item, isExpired: expired })
    } else {
      active.push({ ...item, isExpired: false })
    }
  }

  return { active, archived }
}

export async function getSitePosts(
  siteId: string | number, locale: LocaleCode = 'zh', limit = 0,
  category?: 'news' | 'procurement',
) {
  const policy = await localizedRead(siteId,locale)
  if (!policy) return [] as any[]
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'posts',
    ...policy,
    where: {
      and: [
        { site: { equals: siteId } }, { _status: { equals: 'published' } },
        ...(category ? [{ category: { in: category === 'news'
          ? ['company_news','industry_news'] : ['procurement','disclosure'] } }] : []),
      ],
    },
    sort: ['-publishedAt','-id'],
    limit, pagination: limit > 0,
    depth: 2,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  return (policy.fallbackLocale === false ? res.docs.filter(item => item.title?.trim()) : res.docs) as any[]
}

export async function getPostBySlug(
  siteId: string | number,
  postSlug: string,
  locale: LocaleCode = 'zh',
) {
  const policy = await localizedRead(siteId,locale)
  if (!policy) return null
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'posts',
    ...policy,
    where: {
      and: [
        { site: { equals: siteId } },
        { slug: { equals: postSlug } },
        { _status: { equals: 'published' } },
      ],
    },
    limit: 1,
    depth: 2,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  if (policy.fallbackLocale === false && !res.docs[0]?.title?.trim()) return null
  return (res.docs[0] as any) || null
}

export async function getSiteJobs(siteId: string | number, locale: LocaleCode = 'zh') {
  const policy = await localizedRead(siteId, locale, true)
  if (!policy) return []
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'jobs',
    ...policy,
    where: { site: { equals: siteId } },
    sort: '-deadline',
    pagination: false, limit: 0,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const docs = policy.fallbackLocale === false
    ? res.docs.filter(doc => completeModuleLocale('jobs', doc)) : res.docs
  const now = Date.now()
  return (docs as any[]).map((job) => {
    const isExpired = job.deadline ? new Date(job.deadline).getTime() < now : false
    const canApply = job.status === 'open' && !isExpired
    return { ...job, isExpired, canApply }
  })
}

export async function getSiteDocuments(siteId: string | number, locale: LocaleCode = 'zh') {
  const policy = await localizedRead(siteId, locale, true)
  if (!policy) return []
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'documents',
    ...policy,
    where: { site: { equals: siteId } },
    sort: '-publishedAt',
    pagination: false, limit: 0,
    depth: 1,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const docs = policy.fallbackLocale === false
    ? res.docs.filter(doc => completeModuleLocale('documents', doc)) : res.docs
  return docs as any[]
}

export async function getSiteCertificates(siteId: string | number, locale: LocaleCode = 'zh') {
  const policy = await localizedRead(siteId, locale, true)
  if (!policy) return []
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'certificates',
    ...policy,
    where: { site: { equals: siteId } },
    sort: 'sortOrder',
    pagination: false, limit: 0,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const docs = policy.fallbackLocale === false
    ? res.docs.filter(doc => completeModuleLocale('certificates', doc)) : res.docs
  const now = Date.now()
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000
  return (docs as any[])
    .map((c) => {
      const validTime = c.validUntil ? new Date(c.validUntil).getTime() : null
      const isExpired = validTime !== null && validTime < now
      const isExpiringSoon = validTime !== null && !isExpired && validTime <= now + thirtyDaysMs
      return { ...c, isExpired, isExpiringSoon }
    })
    .filter((c) => !(c.isExpired && c.hideWhenExpired))
}

export async function getSiteFaqs(siteId: string | number, locale: LocaleCode = 'zh') {
  const policy = await localizedRead(siteId, locale, true)
  if (!policy) return []
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'faqs',
    ...policy,
    where: { site: { equals: siteId } },
    sort: 'sortOrder',
    pagination: false, limit: 0,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const docs = policy.fallbackLocale === false
    ? res.docs.filter(doc => completeModuleLocale('faqs', doc)) : res.docs
  return docs as any[]
}

export async function getSiteCustomForms(siteId: string | number, locale: LocaleCode = 'zh') {
  const policy = await localizedRead(siteId, locale, true)
  if (!policy) return []
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'custom-forms',
    ...policy,
    where: {
      and: [{ site: { equals: siteId } }, { active: { equals: true } }],
    },
    pagination: false, limit: 0,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const docs = policy.fallbackLocale === false
    ? res.docs.filter(doc => completeModuleLocale('custom-forms', doc)) : res.docs
  return docs as any[]
}

export async function getSiteIrReports(siteId: string | number, locale: LocaleCode = 'zh') {
  const policy = await localizedRead(siteId, locale, true)
  if (!policy) return []
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'ir-reports',
    ...policy,
    where: { site: { equals: siteId } },
    sort: '-publishedAt',
    pagination: false, limit: 0,
    depth: 1,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const docs = policy.fallbackLocale === false
    ? res.docs.filter(doc => completeModuleLocale('ir-reports', doc)) : res.docs
  return docs as any[]
}
