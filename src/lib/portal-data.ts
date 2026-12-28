import { cache } from 'react'
import { entryHref, indexable } from './discovery/seo-index'
import { redirectPath } from './discovery/seo-path'
import { directoryVisible, isLegacySite } from './builder/legacy'
import { hasVisiblePublicationText } from './builder/publication-language'
import { postIdentity, visiblePost } from './site/news'
import { bulletinProjection } from './site/bulletins'
import { newsCovers } from './site/news-covers'
import { brandProjection, photoProjection } from './builder/editorial-image'
import { publicBrand } from './builder/brand-identity'
import { publicFiling, previewFiling } from './builder/filing'
import { publicChannels } from './builder/channel-public'
import { publicCopyright } from './builder/filing-contract'
import { availableSiteImage, siteImageCandidate, siteImageSelect } from './builder/media-picker'
import { privateMediaDir } from '../access/mediaStorage'
import { legacySwitch } from './site/operation-lists'
import { englishDirectory, publicDirectory } from './site/directory-language'
import { completeModuleLocale } from './site/module-locale'
import { serviceMenuCopy } from './site/legacy-intake-copy'
import { jobWindow } from './site/job-window'
import { expandModules } from './site/context'
import { pageDomain, resolveVisitorSite } from './site/domain-request'
import { publicDocuments } from './trust/document-read'
import { bulletinFiles } from './trust/bulletin-files'
import { publicQuote, quoteLedger, quoteProjection, type PublicQuote } from './trust/quotes'
import { quoteProducts } from './trust/quote-products'
import { encodeRouteSlug, isDedicated, publishedActionEnabled, readableSegment, routeCollisionKey, routeEnabled } from './site/routes'
import { relId } from './trust/records'
import { publishedRouteKeys, reachableRedirectTarget } from './site/redirect-target'
import { addressableProducts, productPath } from './site/product-routes'
import { publicFormNames } from './site/applications'
import { liveSite, moduleEnabled, postEnabled } from '../access/publicSite'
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
    siteStatus:true, _status:true, designVersion:true, theme:true, themeVersion:true,
    listed:true, directoryGroup:true, enabledModules:true,
  } as const
  const base = { overrideAccess:false, fallbackLocale:false, draft:false, depth:0, pagination:false, limit:0 } as const
  // Always have an explicit Chinese destination. Never let fallback text
  // certify English availability. Batch the home projections by locale.
  const res = await payload.find({...base, collection:'sites', locale:'zh', where:liveSite,
    sort:['createdAt','id'], select })
  const readHomes = (ids: number[], lang: LocaleCode) => payload.find({...base,collection:'pages',locale:lang,
    select:{site:true,_status:true,isHome:true,slug:true,title:true,pageRole:true},
    where:{and:[{site:{in:ids}},{_status:{equals:'published'}},
      {or:[{isHome:{equals:true}},{slug:{equals:'home'}}]}]} })
  const current = res.docs.filter(site => site.designVersion === 'v1' && directoryVisible(site)).map(site => site.id)
  const listed = publicDirectory(res.docs, current.length ? (await readHomes(current, 'zh')).docs : [])
  if (locale !== 'en') return listed
  const eligible=listed.filter(site=>moduleEnabled(site,'bilingual')).map(site=>site.id)
  if (!eligible.length) return listed
  const [translated,homes] = await Promise.all([
    payload.find({...base, collection:'sites', locale:'en', select,
      where:{and:[liveSite,{id:{in:eligible}}]} }),
    readHomes(eligible, 'en'),
  ])
  return englishDirectory(listed,translated.docs,homes.docs)
})

/** Only the shell projection may cross a client component boundary. */
export function siteSwitches(site: any, sites: any[]) {
  return sites.filter(other => legacySwitch(site, other)).map(
    ({ slug, shortName, industrySector, domain, enabledModules, designVersion }) => ({
      slug, shortName, industrySector, domain,
      bilingual: moduleEnabled({ enabledModules, designVersion }, 'bilingual'),
    }),
  )
}

/** Resolve hand-entered detail links in batches against the scoped public
 * versions. A link label cannot identify a product or a post's module. */
export async function legacyActions(site: any, locale: LocaleCode, rows: any[]) {
  const wanted = new Set<string>()
  const products = new Set<string>()
  const inspect = (href: unknown) => publishedActionEnabled(site,href,slug => {
    wanted.add(slug)
    return false
  },slug => {
    products.add(slug)
    return false
  })
  for (const row of rows) {
    if (!row || row.hidden) continue
    inspect(row.href)
    inspect(row.ctaHref)
    inspect(row.primaryHref)
    inspect(row.secondaryHref)
    for (const item of row.children ?? []) inspect(item.href)
    for (const item of row.items ?? []) inspect(item.linkHref)
    for (const slide of row.slides ?? []) {
      inspect(slide.primaryCtaHref)
      inspect(slide.secondaryCtaHref)
    }
  }
  const allowed = new Set<string>()
  if (wanted.size) {
    const payload = await getPayload({config})
    const result = await payload.find({collection:'posts', locale, fallbackLocale:false, draft:false, depth:0, limit:0, pagination:false,
      overrideAccess:false, context:{publicSiteScope:site.id,...bulletinProjection},
      where:{and:[{site:{equals:site.id}},{_status:{equals:'published'}},{slug:{in:[...wanted]}}]},
      select:postIdentity})
    for (const row of result.docs) {
      if (visiblePost(row,site.id,locale) && postEnabled(site,row.category)) allowed.add(row.slug)
    }
  }
  const allowedProducts = new Set<string>()
  if (products.size) {
    const payload = await getPayload({config})
    const result = await payload.find({collection:'products', locale, draft:false, depth:0, limit:0, pagination:false,
      ...(site.designVersion === 'v1' && {fallbackLocale:false as const}),
      overrideAccess:false, context:{publicSiteScope:site.id},
      where:{and:[{site:{equals:site.id}},{_status:{equals:'published'}},{slug:{in:[...products]}}]},
      select:{slug:true,name:true,site:true,_status:true}})
    for (const row of addressableProducts(result.docs,site.id)) {
      if (row.name?.trim()) allowedProducts.add(row.slug)
    }
  }
  return (href: unknown) => publishedActionEnabled(site,href,slug => allowed.has(slug),slug => allowedProducts.has(slug))
}

export const getSiteBySlug = cache(async function getSiteBySlug(slug: string, locale: LocaleCode = 'zh', preview?: string, page='home'): Promise<any> {
  const payload = await getPayload({ config })
  const entry = await pageDomain(payload,slug)
  if (!entry || (entry !== 'platform' && preview)) return null
  // A preview is a short-lived capability AND a live authenticated site membership.
  const user = preview ? await previewAccount(payload) : null
  if(preview && !user)return null
  const where: any = { slug: { equals: slug } }
  if (entry !== 'platform') where.id = { equals:entry.siteId }
  if (!preview) {
    where._status = { equals: 'published' }
    where.siteStatus = { equals: 'active' }
  }
  const readSite = (strict: boolean) => payload.find({
    collection: 'sites',
    context:{...brandProjection},
    locale,
    ...(strict ? { fallbackLocale: false as const } : {}),
    draft: Boolean(preview),
    where,
    limit: 1,
    overrideAccess: false, user, depth:0,
  })
  const initial = (await readSite(Boolean(preview) || locale === 'en')).docs[0]
  if (!initial || (entry !== 'platform' && initial.id !== entry.siteId) ||
      (locale === 'en' && !moduleEnabled(initial,'bilingual'))) return null
  // Only an already eligible historical site may use its original fallback.
  const legacyFallback = !preview && locale === 'en' && isLegacySite(initial)
  const site = legacyFallback ? (await readSite(false)).docs[0] : initial
  if (!site || site.id !== initial.id || site.updatedAt !== initial.updatedAt || site.designVersion !== initial.designVersion) return null
  if (!preview && locale === 'en' && site.designVersion === 'v1' &&
      (!hasVisiblePublicationText(site.name) || !hasVisiblePublicationText(site.shortName))) return null
  if(preview && (!isLegacySite(site) || !permitsPreview(payload.secret,user,preview,{site:slug,page,lang:locale},site.id)))return null
  if (!site || site.slug !== slug || (!preview && (site._status !== 'published' || site.siteStatus !== 'active')) ||
      (locale === 'en' && !moduleEnabled(site,'bilingual'))) return null
  const enabledModules = expandModules(site)
  const available = await legacyActions(site,locale,isLegacySite(site) ? site.navigation ?? [] : [])
  // Do not carry a stale module link onto a public route.
  function links(items: any[]): any[] {
    return items.filter(n => {
      if (n?.hidden === true || typeof n?.href !== 'string') return false
      // V1 page relations are projected from the current published page ID,
      // so a previous slug stored in href cannot hide a newly renamed page.
      if (site.designVersion === 'v1' && n.targetKind === 'page' && n.pageId) return true
      // V1 shell resolves typed destinations again from the public record,
      // including both types that share the news and products lists.
      if (site.designVersion === 'v1' && ['module','anchor','external','site'].includes(n.targetKind)) return true
      return available(n.href)
    })
      .map(n => ({...n, ...(isLegacySite(site) && !preview && serviceMenuCopy(n.href,n,locale)),
        ...(Array.isArray(n.children) ? { children: links(n.children) } : {})}))
  }
  let logo: unknown = null
  if (site.designVersion !== 'v1' && site.logo != null) {
    // A historical ID alone is not a licence. Use only an original explicitly
    // authorized for this site's mark on a specified background.
    const id = typeof site.logo === 'object' ? site.logo.id : site.logo
    const {docs} = await payload.find({collection:'media',overrideAccess:false,depth:0,limit:1,
      context:{...photoProjection,publicSiteScope:site.id},where:{id:{equals:id}},select:siteImageSelect})
    const candidate = docs[0] && siteImageCandidate(docs[0],String(site.id),locale)
    if (candidate?.choice.brandBackground) {
      const image = await availableSiteImage(privateMediaDir(),candidate).catch(() => undefined)
      if (image) logo = {url:image.src,background:image.brandBackground}
    }
  }
  const identity = site.designVersion === 'v1' ? await publicBrand(payload,{ ...site }) : undefined
  const registration = preview ? await previewFiling(payload,site) : { filing:await publicFiling(payload,site), pending:false }
  const channels = isLegacySite(site) ? await publicChannels(payload,site,locale,undefined,!!preview) : undefined
  const { brandIdentity: _privateIdentity, filing: _review, footer, ...publicSite } = site
  return { ...publicSite, logo, identity, channels, footer:{ copyright:publicCopyright(footer?.copyright) },
    registration:registration.filing, filingPending:registration.pending, enabledModules, navigation:links(site.navigation ?? []) }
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
    limit: preview ? 1 : 2,
    ...(strict || preview ? { fallbackLocale:false as const } : {}),
    depth: strict ? 0 : 2,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const page = res.docs[0]
  // The metadata and the page must agree on a single published owner.
  if (!preview && (res.docs.length !== 1 || !page || page._status !== 'published' ||
      String(relId(page.site)) !== String(siteId) || (pageSlug !== 'home' && page.slug !== pageSlug))) return null
  if (preview && (!page || !siteSlug ||
      !permitsPreview(payload.secret, user, preview, { site: siteSlug, page: pageSlug, lang: locale },
        siteId, Date.now(), page.id))) return null
  return (page as any) || null
})

// Only decide a negative status here. A positive lookup is never a grant:
// metadata, page and error shell still resolve the live owner independently.
export async function visitorPageRoute(request: Request, slug: string, parts: string[], fromPath: string | null,
  locale: LocaleCode, query: URLSearchParams) {
  const payload = await getPayload({ config })
  const site = await resolveVisitorSite(request, payload, {siteSlug:slug}, locale === 'en' ? 'bilingual' : undefined)
  const path = parts.join('/')
  if (!site || !routeEnabled(site,path)) return 'missing'
  if (fromPath) {
    const rule = await getSiteRedirect(site.id,fromPath,site,locale)
    if (rule) return { status:rule.statusCode, location:entryHref(site.slug,rule.to,locale) }
  }
  if (isDedicated(path)) {
    const [section,key] = parts
    if (!key) return null
    // Read only the identity fields. Apply the same ownership, localization,
    // uniqueness and publication tests as the full detail read.
    const base = { locale, depth:0, draft:false, overrideAccess:false, limit:2,
      context:{publicSiteScope:site.id}, where:{site:{equals:site.id},slug:{equals:key},_status:{equals:'published'}} } as const
    if (section === 'news') {
      const {docs} = await payload.find({...base,collection:'posts',fallbackLocale:false,
        context:{...base.context,...bulletinProjection},select:postIdentity})
      const post = docs[0]
      return docs.length === 1 && post?.slug === key && postEnabled(site,post.category) &&
        visiblePost(post,site.id,locale) ? null : 'missing'
    }
    const forms = query.getAll('form')
    const {docs} = await payload.find({...base,collection:'products',limit:0,pagination:false,
      ...((forms.length || (locale === 'en' && site.designVersion === 'v1')) ? {fallbackLocale:false as const} : {}),
      select:{site:true,slug:true,_status:true,name:true,entryKind:true,forms:true}})
    const product = addressableProducts(docs,site.id).find(row => row.slug === key)
    if (!product?.name?.trim() || (forms.length && (forms.length !== 1 || product.entryKind === 'service' ||
        !publicFormNames(product.forms).has(forms[0])))) return 'missing'
    return null
  }
  if (!path && site.designVersion !== 'v1') return null
  if (path && (path === 'home' || query.getAll('lang').length > 1 ||
      (query.has('lang') && query.get('lang') !== locale))) return 'missing'
  const page = await getSitePage(site.id,path || 'home',locale,undefined,slug,true)
  if (!page || (path && (page.isHome || page.pageRole === 'home')) ||
      (site.designVersion === 'v1' && (!page.pageRole || (!path && (!page.isHome || page.pageRole !== 'home'))))) return 'missing'
  return null
}

export async function getSiteRedirect(siteId: string | number, fromPath: string, site?: any, locale: LocaleCode = 'zh') {
  if (!site || String(site.id) !== String(siteId) || redirectPath(fromPath,true) !== fromPath) return null
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection:'redirects', depth:0, pagination:false, limit:0, overrideAccess:false, locale, fallbackLocale:false,
    context:{ publicSiteScope:site.id, discoveryRedirect:true }, select:{from:true,to:true,statusCode:true,site:true},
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
  let current = fromPath
  if (!aliases.has(routeCollisionKey(current))) return null
  const pages = await publishedRouteKeys(payload,siteId,locale)
  const visited = new Set<string>()
  let temporary = false
  for (let depth = 0; depth < 12; depth++) {
    const key = routeCollisionKey(current)
    if (!key || visited.has(key)) return null
    visited.add(key)
    const matches = aliases.get(key)
    if (!matches || isDedicated(current.slice(1))) {
      if (!depth || !await reachableRedirectTarget(payload,siteId,current,locale,undefined,pages)) return null
      const to = encodeRouteSlug(current)
      const visible = await indexable(payload,site,locale,to).catch(() => null)
      if (!visible?.entries.has(entryHref(site.slug,to,locale))) return null
      return { to, statusCode:temporary ? '302' as const : '301' as const }
    }
    if (depth === 11 || pages.has(key) || matches.length !== 1 ||
        redirectPath(matches[0].from,true) !== current) return null
    const {to,statusCode} = matches[0]
    const decoded = redirectPath(to,false)
    if (!decoded || !routeEnabled(site,decoded.slice(1)) || (statusCode !== '301' && statusCode !== '302')) return null
    temporary = temporary || statusCode === '302'
    current = decoded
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
  if (!site || (locale === 'en' && !moduleEnabled(site,'bilingual'))) return null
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
    products: addressableProducts(productsRes.docs,siteId).filter(item => item.name?.trim()),
  }
}

export async function getProductBySlug(
  siteId: string | number,
  productSlug: string,
  locale: LocaleCode = 'zh',
  strictForm = false,
) {
  if (!productPath(productSlug)) return null
  const policy = await localizedRead(siteId,locale)
  if (!policy) return null
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'products',
    ...policy,
    ...(strictForm && {fallbackLocale:false as const}),
    where: {
      and: [
        { site: { equals: siteId } },
        { slug: { equals: productSlug } },
        { _status: { equals: 'published' } },
      ],
    },
    // Do not let collation, a translation or query order choose an owner.
    limit: 0, pagination: false, draft: false,
    depth: 2,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const product = addressableProducts(res.docs,siteId).find(row => row.slug === productSlug)
  return product?.name?.trim() ? product : null
}

export async function getSitePrices(siteId: string | number, locale: LocaleCode = 'zh') {
  const policy = await localizedRead(siteId,locale)
  const site = Number(siteId)
  if (!policy || !Number.isSafeInteger(site) || site <= 0) return {active:[], archived:[]}
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'prices',
    ...policy, fallbackLocale:false, draft:false,
    where: { and: [{ site: { equals: site } },{publicationState:{equals:'approved'}},{quotedAt:{less_than_equal:new Date().toISOString()}}] },
    sort: ['-quotedAt','-id'],
    pagination: false, limit: 0,
    depth: 0,
    overrideAccess: false, context:{publicSiteScope:site,...quoteProjection},
  })
  const ids = [...new Set(res.docs.flatMap(row => typeof row.product === 'number' ? [row.product] : []))]
  const products = await quoteProducts(payload,site,ids,locale)
  const now = Date.now()
  const visible:PublicQuote[] = []
  for (const row of res.docs) {
    if (typeof row.product !== 'number') continue
    const quote = publicQuote({...row},products.get(row.product),site,now)
    if (quote) visible.push(quote)
  }
  return quoteLedger(visible,site,now)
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
    ...policy, fallbackLocale:false, draft:false,
    where: {
      and: [
        { site: { equals: siteId } }, { _status: { equals: 'published' } },
        ...(category ? [{ category: { in: category === 'news'
          ? ['company_news','industry_news'] : ['procurement','disclosure'] } }] : []),
      ],
    },
    sort: ['-publishedAt','-id'],
    limit:0, pagination:false, depth:0,
    select:{...postIdentity,summary:true,publishedAt:true,recommended:true,coverImage:true,coverRevision:true,newsSource:true,
      noticeCode:true,deadline:true,attachments:true,procurementStage:true,relatedPost:true,updatedAt:true,eventDate:true},
    overrideAccess: false, context:{publicSiteScope:siteId,...(category !== 'news' && bulletinProjection)},
  })
  const visible = res.docs.filter(item => visiblePost(item,siteId,locale))
  // The historical home and full centre stay chronological. Only a v1
  // contentList projection in queries.ts consumes published display rules.
  const selected = limit > 0 ? visible.slice(0,limit) : visible
  const file = await bulletinFiles(payload,siteId,selected.flatMap(post => post.bulletin ? post.attachments ?? [] : []))
  return selected.map(post => post.bulletin ? {...post,attachments:post.attachments?.filter(row => file(row))} : post)
}

export async function getNewsCovers(siteId:number,lang:LocaleCode,rows:Parameters<typeof newsCovers>[3]) {
  return newsCovers(await getPayload({config}),siteId,lang,rows)
}

export const getPostBySlug = cache(async function getPostBySlug(
  siteId: string | number,
  postSlug: string,
  locale: LocaleCode = 'zh',
) {
  if (!readableSegment(postSlug)) return null
  const policy = await localizedRead(siteId,locale)
  if (!policy) return null
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'posts',
    ...policy, fallbackLocale:false,
    where: {
      and: [
        { site: { equals: siteId } },
        { slug: { equals: postSlug } },
        { _status: { equals: 'published' } },
      ],
    },
    draft: false, limit: 2,
    depth: 2,
    overrideAccess: false, context:{publicSiteScope:siteId,...bulletinProjection},
  })
  const post = res.docs[0]
  if (res.docs.length !== 1 || !post || post.slug !== postSlug || !visiblePost(post,siteId,locale)) return null
  if (post.bulletin && post.attachments?.length) {
    const file = await bulletinFiles(payload,siteId,post.attachments)
    post.attachments = post.attachments.filter(row => row.id && file(row))
  }
  return post as any
})

export async function getSiteJobs(siteId: string | number, locale: LocaleCode = 'zh') {
  const policy = await localizedRead(siteId, locale, true)
  if (!policy) return []
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'jobs',
    ...policy,
    fallbackLocale: false, depth: 0,
    where: { site: { equals: siteId } },
    sort: '-deadline',
    pagination: false, limit: 0,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const now = Date.now()
  return res.docs.filter(job => String(job.site) === String(siteId) && job.publicationState === 'approved' &&
    completeModuleLocale('jobs',job)).map(job => ({...job,...jobWindow(job,now)}))
}

export async function getSiteDocuments(siteId: string | number, locale: LocaleCode = 'zh') {
  const policy = await localizedRead(siteId, locale, true)
  if (!policy) return []
  const payload = await getPayload({ config })
  const docs = await publicDocuments(payload,Number(siteId),locale)
  return docs.filter(({row}) => completeModuleLocale('documents',row)).map(({ row,targets,available,target }) => ({
    id:row.id,title:row.title,summary:row.summary,category:row.category,docCode:row.docCode,languageTag:row.languageTag,
    version:row.version,publishedAt:row.publishedAt,issuedAt:row.issuedAt,expiresAt:row.expiresAt,targets,available,
    target,
  }))
}

export async function getSiteCertificates(siteId: string | number, locale: LocaleCode = 'zh') {
  const { certificateDay, publicCertificate } = await import('./trust/certificate')
  const policy = await localizedRead(siteId, locale, true)
  if (!policy) return []
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'certificates',
    ...policy,
    depth: 0,
    fallbackLocale: false,
    where: { site: { equals: siteId } },
    sort: 'sortOrder',
    pagination: false, limit: 0,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const today = certificateDay()
  return res.docs.flatMap(doc => {
    if (String(doc.site) !== String(siteId) || !completeModuleLocale('certificates',doc)) return []
    const item = publicCertificate(doc,today)
    return item ? [item] : []
  })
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
    ...policy, fallbackLocale:false,
    where: { site: { equals: siteId } },
    sort: ['-publishedAt','-id'],
    pagination: false, limit: 0,
    depth: 0,
    overrideAccess: false, context:{publicSiteScope:siteId,...bulletinProjection},
  })
  const reports = res.docs.filter(doc => completeModuleLocale('ir-reports', doc))
  const file = await bulletinFiles(payload,siteId,reports.filter(row => row.bulletin))
  return reports.map(row => row.bulletin && !file(row) ? {...row,file:null,originalApproval:null} : row)
}
