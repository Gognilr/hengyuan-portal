import { liveSite } from '../access/publicSite'
import type { Site } from '@/payload-types'
import { headers } from 'next/headers'
import { permitsPreview } from '../access/preview'
import { getPayload } from 'payload'
import config from '@payload-config'
import { formatDateStr, parseLocale, type LocaleCode } from './format'

export { formatDateStr, parseLocale, type LocaleCode }

type DirectoryEntry = Pick<Site,
  'id' | 'slug' | 'name' | 'shortName' | 'domain' | 'theme' | 'industrySector' |
  'tagline' | 'overview' | 'coverImageUrl' | 'enabledModules'>

export async function getAllSites(locale: LocaleCode = 'zh'): Promise<DirectoryEntry[]> {
  const payload = await getPayload({ config })
  // The directory and the site switcher share this public projection. Do not ship
  // each company's nested navigation, contact details and media to every header.
  const sites: DirectoryEntry[] = []
  for (let page = 1; ; page++) {
    const result = await payload.find({
      collection: 'sites',
      locale,
      where: liveSite,
      overrideAccess: false,
      depth: 0,
      page,
      limit: 50,
      sort: ['createdAt', 'id'],
      select: {
        slug: true, name: true, shortName: true, domain: true, theme: true,
        industrySector: true, tagline: true, overview: true, coverImageUrl: true,
        enabledModules: true,
      },
    })
    sites.push(...result.docs)
    if (!result.hasNextPage) return sites
  }
}

export async function getSiteBySlug(slug: string, locale: LocaleCode = 'zh', preview?: string, page='home'): Promise<any> {
  const payload = await getPayload({ config })
  // A preview is a short-lived capability AND a live authenticated site membership.
  const user=preview?(await payload.auth({headers:await headers()})).user:null
  if(preview && !user)return null
  const where: any = { slug: { equals: slug } }
  if (!preview) {
    where._status = { equals: 'published' }
  }
  const res = await payload.find({
    collection: 'sites',
    locale,
    draft: Boolean(preview),
    where,
    limit: 1,
    overrideAccess: false, user, depth:0,
  })
  const site=res.docs[0]
  if(preview && (!site || !permitsPreview(payload.secret,user,preview,{site:slug,page,lang:locale},site.id)))return null
  return site || null
}

export async function getSitePage(
  siteId: string | number,
  pageSlug: string,
  locale: LocaleCode = 'zh',
  preview?: string,
  siteSlug?: string,
) {
  const payload = await getPayload({ config })
  const user=preview?(await payload.auth({headers:await headers()})).user:null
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
    depth: 2,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  return (res.docs[0] as any) || null
}

export async function getSiteRedirect(siteId: string | number, fromPath: string) {
  const payload = await getPayload({ config })
  const normalized = fromPath.startsWith('/') ? fromPath : `/${fromPath}`
  const res = await payload.find({
    collection: 'redirects',
    where: {
      and: [
        { site: { equals: siteId } },
        { from: { equals: normalized } },
        { active: { equals: true } },
      ],
    },
    limit: 1,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  return (res.docs[0] as any) || null
}

export async function getSiteProducts(siteId: string | number, locale: LocaleCode = 'zh') {
  const payload = await getPayload({ config })
  const [categoriesRes, productsRes] = await Promise.all([
    payload.find({
      collection: 'product-categories',
      locale,
      where: { site: { equals: siteId } },
      sort: 'sortOrder',
      limit: 50,
      overrideAccess: false, context:{publicSiteScope:siteId},
    }),
    payload.find({
      collection: 'products',
      locale,
      where: {
        and: [{ site: { equals: siteId } }, { _status: { equals: 'published' } }],
      },
      sort: '-featured',
      limit: 100,
      depth: 2,
      overrideAccess: false, context:{publicSiteScope:siteId},
    }),
  ])

  return {
    categories: categoriesRes.docs as any[],
    products: productsRes.docs as any[],
  }
}

export async function getProductBySlug(
  siteId: string | number,
  productSlug: string,
  locale: LocaleCode = 'zh',
) {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'products',
    locale,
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
  return (res.docs[0] as any) || null
}

export async function getSitePrices(siteId: string | number, locale: LocaleCode = 'zh') {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'prices',
    locale,
    where: { and: [{ site: { equals: siteId } },{publicationState:{equals:'approved'}},{quotedAt:{less_than_equal:new Date().toISOString()}}] },
    sort: '-quotedAt',
    limit: 100,
    depth: 1,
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

export async function getSitePosts(siteId: string | number, locale: LocaleCode = 'zh', limit = 50) {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'posts',
    locale,
    where: {
      and: [{ site: { equals: siteId } }, { _status: { equals: 'published' } }],
    },
    sort: '-publishedAt',
    limit,
    depth: 2,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  return res.docs as any[]
}

export async function getPostBySlug(
  siteId: string | number,
  postSlug: string,
  locale: LocaleCode = 'zh',
) {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'posts',
    locale,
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
  return (res.docs[0] as any) || null
}

export async function getSiteJobs(siteId: string | number, locale: LocaleCode = 'zh') {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'jobs',
    locale,
    where: { site: { equals: siteId } },
    sort: '-deadline',
    limit: 50,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const now = Date.now()
  return (res.docs as any[]).map((job) => {
    const isExpired = job.deadline ? new Date(job.deadline).getTime() < now : false
    const canApply = job.status === 'open' && !isExpired
    return { ...job, isExpired, canApply }
  })
}

export async function getSiteDocuments(siteId: string | number, locale: LocaleCode = 'zh') {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'documents',
    locale,
    where: { site: { equals: siteId } },
    sort: '-publishedAt',
    limit: 100,
    depth: 1,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  return res.docs as any[]
}

export async function getSiteCertificates(siteId: string | number, locale: LocaleCode = 'zh') {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'certificates',
    locale,
    where: { site: { equals: siteId } },
    sort: 'sortOrder',
    limit: 100,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  const now = Date.now()
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000
  return (res.docs as any[])
    .map((c) => {
      const validTime = c.validUntil ? new Date(c.validUntil).getTime() : null
      const isExpired = validTime !== null && validTime < now
      const isExpiringSoon = validTime !== null && !isExpired && validTime <= now + thirtyDaysMs
      return { ...c, isExpired, isExpiringSoon }
    })
    .filter((c) => !(c.isExpired && c.hideWhenExpired))
}

export async function getSiteFaqs(siteId: string | number, locale: LocaleCode = 'zh') {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'faqs',
    locale,
    where: { site: { equals: siteId } },
    sort: 'sortOrder',
    limit: 100,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  return res.docs as any[]
}

export async function getSiteCustomForms(siteId: string | number, locale: LocaleCode = 'zh') {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'custom-forms',
    locale,
    where: {
      and: [{ site: { equals: siteId } }, { active: { equals: true } }],
    },
    limit: 20,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  return res.docs as any[]
}

export async function getSiteIrReports(siteId: string | number, locale: LocaleCode = 'zh') {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'ir-reports',
    locale,
    where: { site: { equals: siteId } },
    sort: '-publishedAt',
    limit: 50,
    depth: 1,
    overrideAccess: false, context:{publicSiteScope:siteId},
  })
  return res.docs as any[]
}
