import {resolvePublicSite} from '@/access/publicSite'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const q = (searchParams.get('q') || '').trim()
    const siteSlug = (searchParams.get('site') || '').trim()
    const lang = searchParams.get('lang') === 'en' ? 'en' : 'zh'

    if (!q || q.length>120 || !siteSlug) {
      return NextResponse.json({ results: [] })
    }

    const payload = await getPayload({ config })
    const site=await resolvePublicSite(payload,{siteSlug},'search')
    if (!site) return NextResponse.json({ results: [] })

    const [productsRes, postsRes, pagesRes] = await Promise.all([
      payload.find({
        collection: 'products',
        locale: lang,
        where: {
          and: [
            { site: { equals: site.id } },
            { _status: { equals: 'published' } },
            {
              or: [
                { name: { contains: q } },
                { seriesCode: { contains: q } },
                { subtitle: { contains: q } },
                { summary: { contains: q } },
              ],
            },
          ],
        },
        limit: 8,
        overrideAccess: false, context:{publicSiteScope:site.id},
      }),
      payload.find({
        collection: 'posts',
        locale: lang,
        where: {
          and: [
            { site: { equals: site.id } },
            { _status: { equals: 'published' } },
            {
              or: [
                { title: { contains: q } },
                { summary: { contains: q } },
                { noticeCode: { contains: q } },
              ],
            },
          ],
        },
        limit: 8,
        overrideAccess: false, context:{publicSiteScope:site.id},
      }),
      payload.find({
        collection: 'pages',
        locale: lang,
        where: {
          and: [
            { site: { equals: site.id } },
            { _status: { equals: 'published' } },
            { title: { contains: q } },
          ],
        },
        limit: 5,
        overrideAccess: false, context:{publicSiteScope:site.id},
      }),
    ])

    const langSuffix = lang === 'en' ? '?lang=en' : ''
    const results = [
      ...productsRes.docs.map((p: any) => ({
        type: 'product',
        badge: lang === 'en' ? 'Product' : '核心产品',
        title: p.name,
        subtitle: `${p.seriesCode || ''} · ${p.subtitle || ''}`,
        href: `/sites/${siteSlug}/products/${p.slug}${langSuffix}`,
      })),
      ...postsRes.docs.map((p: any) => ({
        type: 'post',
        badge:
          p.category === 'procurement'
            ? lang === 'en'
              ? 'Tender'
              : '招采公告'
            : p.category === 'disclosure'
              ? lang === 'en'
                ? 'Disclosure'
                : '公示披露'
              : lang === 'en'
                ? 'News'
                : '新闻动态',
        title: p.title,
        subtitle: p.noticeCode ? `${p.noticeCode} · ${p.summary || ''}` : p.summary || '',
        href: `/sites/${siteSlug}/news/${p.slug}${langSuffix}`,
      })),
      ...pagesRes.docs
        .filter((p: any) => !p.isHome && p.slug !== 'home')
        .map((p: any) => ({
          type: 'page',
          badge: lang === 'en' ? 'Page' : '专题页面',
          title: p.title,
          subtitle: `/sites/${siteSlug}/${p.slug}`,
          href: `/sites/${siteSlug}/${p.slug}${langSuffix}`,
        })),
    ]

    return NextResponse.json({ results })
  } catch (err) {
    console.error('[API /api/search] Error:', err)
    return NextResponse.json({ results: [] }, { status: 500 })
  }
}
