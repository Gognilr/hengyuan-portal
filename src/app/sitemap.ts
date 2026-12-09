import type { MetadataRoute } from 'next'
import { getPayload } from 'payload'
import config from '@payload-config'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://127.0.0.1:3000'
  const entries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1,
    },
  ]

  try {
    const payload = await getPayload({ config })
    const [sitesRes, pagesRes, productsRes, postsRes] = await Promise.all([
      payload.find({
        collection: 'sites',
        where: { _status: { equals: 'published' } },
        limit: 50,
        overrideAccess: false,
      }),
      payload.find({
        collection: 'pages',
        where: { _status: { equals: 'published' } },
        limit: 200,
        depth: 1,
        overrideAccess: false,
      }),
      payload.find({
        collection: 'products',
        where: { _status: { equals: 'published' } },
        limit: 200,
        depth: 1,
        overrideAccess: false,
      }),
      payload.find({
        collection: 'posts',
        where: { _status: { equals: 'published' } },
        limit: 200,
        depth: 1,
        overrideAccess: false,
      }),
    ])

    for (const site of sitesRes.docs as any[]) {
      const slug = site.slug
      const mods = site.enabledModules || {}
      entries.push(
        { url: `${baseUrl}/sites/${slug}`, lastModified: new Date(site.updatedAt), priority: 0.95 },
        ...(mods.products !== false || mods.prices !== false ? [{ url: `${baseUrl}/sites/${slug}/products`, lastModified: new Date(site.updatedAt), priority: 0.9 }] : []),
        ...(mods.news !== false || mods.procurement !== false ? [{ url: `${baseUrl}/sites/${slug}/news`, lastModified: new Date(site.updatedAt), priority: 0.8 }] : []),
        ...(mods.careers !== false ? [{ url: `${baseUrl}/sites/${slug}/careers`, lastModified: new Date(site.updatedAt), priority: 0.7 }] : []),
      )
      if (mods.downloads !== false) {
        entries.push({ url: `${baseUrl}/sites/${slug}/downloads`, lastModified: new Date(site.updatedAt), priority: 0.8 })
      }
      if (mods.certificates !== false) {
        entries.push({ url: `${baseUrl}/sites/${slug}/certificates`, lastModified: new Date(site.updatedAt), priority: 0.75 })
      }
      if (mods.suppliers !== false) {
        entries.push({ url: `${baseUrl}/sites/${slug}/suppliers`, lastModified: new Date(site.updatedAt), priority: 0.75 })
      }
      if (mods.selfService !== false) {
        entries.push({ url: `${baseUrl}/sites/${slug}/support`, lastModified: new Date(site.updatedAt), priority: 0.75 })
      }
      if (mods.investorRelations === true) {
        entries.push({ url: `${baseUrl}/sites/${slug}/ir`, lastModified: new Date(site.updatedAt), priority: 0.8 })
      }
    }

    for (const page of pagesRes.docs as any[]) {
      if (page.isHome || page.slug === 'home') continue
      const siteSlug = typeof page.site === 'object' ? page.site?.slug : null
      if (!siteSlug) continue
      entries.push({
        url: `${baseUrl}/sites/${siteSlug}/${page.slug}`,
        lastModified: new Date(page.updatedAt),
        priority: 0.8,
      })
    }

    for (const prod of productsRes.docs as any[]) {
      const siteSlug = typeof prod.site === 'object' ? prod.site?.slug : null
      if (!siteSlug) continue
      entries.push({
        url: `${baseUrl}/sites/${siteSlug}/products/${prod.slug}`,
        lastModified: new Date(prod.updatedAt),
        priority: 0.85,
      })
    }

    for (const post of postsRes.docs as any[]) {
      const siteSlug = typeof post.site === 'object' ? post.site?.slug : null
      if (!siteSlug) continue
      entries.push({
        url: `${baseUrl}/sites/${siteSlug}/news/${post.slug}`,
        lastModified: new Date(post.updatedAt),
        priority: 0.75,
      })
    }
  } catch (err) {
    console.error('[sitemap] generation warning:', err)
  }

  return entries
}
