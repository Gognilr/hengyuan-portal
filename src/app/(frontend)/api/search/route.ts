import { isDedicated, routeEnabled, validPageSlug } from '@/lib/site/routes'
import {moduleEnabled,resolvePublicSite} from '@/access/publicSite'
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
    if (!site || (lang === 'en' && !moduleEnabled(site,'bilingual'))) return NextResponse.json({ results: [] })

    const [productsRes, postsRes, pagesRes] = await Promise.all([
      !moduleEnabled(site,'products') ? {docs:[]} : payload.find({
        collection: 'products', depth: 0, sort: ['name','id'],
        select: { slug:true, name:true, seriesCode:true, subtitle:true },
        locale: lang,
        ...(site.designVersion === 'v1' ? {fallbackLocale:false as const} : {}),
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
      !moduleEnabled(site,'news') && !moduleEnabled(site,'procurement') ? {docs:[]} : payload.find({
        collection: 'posts', depth: 0, sort: ['-publishedAt','-id'],
        select: { slug:true,title:true,summary:true,category:true,noticeCode:true },
        locale: lang,
        ...(site.designVersion === 'v1' ? {fallbackLocale:false as const} : {}),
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
        collection: 'pages', depth: 0, sort: ['title','id'],
        select: { slug:true,title:true,isHome:true },
        locale: lang,
        ...(site.designVersion === 'v1' ? {fallbackLocale:false as const} : {}),
        where: {
          and: [
            { site: { equals: site.id } },
            { _status: { equals: 'published' } },
            { title: { contains: q } },
            { slug: { not_equals: 'home' } },
            { or: [{ isHome: { equals: false } }, { isHome: { exists: false } }] },
          ],
        },
        limit: 8,
        overrideAccess: false, context:{publicSiteScope:site.id},
      }),
    ])

    const root = '/sites/' + encodeURIComponent(siteSlug)
    const segment = (value: string) => value.split('/').map(encodeURIComponent).join('/')
    const langSuffix = lang === 'en' ? '?lang=en' : ''
    const results = [
      ...productsRes.docs.filter((p:any)=>p.name?.trim()).map((p: any) => ({
        type: 'product',
        badge: lang === 'en' ? 'Product' : '核心产品',
        title: p.name,
        subtitle: `${p.seriesCode || ''} · ${p.subtitle || ''}`,
        href: `${root}/products/${encodeURIComponent(p.slug)}${langSuffix}`,
      })),
      ...postsRes.docs.filter((p:any)=>p.title?.trim()).map((p: any) => ({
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
        href: `${root}/news/${encodeURIComponent(p.slug)}${langSuffix}`,
      })),
      ...pagesRes.docs
        .filter((p: any) => p.title?.trim() && p.slug &&
          (site.designVersion !== 'v1' || validPageSlug(p.slug,false)) && !p.isHome && p.slug !== 'home' && !isDedicated(p.slug) && routeEnabled(site,p.slug))
        .map((p: any) => ({
          type: 'page',
          badge: lang === 'en' ? 'Page' : '专题页面',
          title: p.title,
          subtitle: `${root}/${segment(p.slug)}`,
          href: `${root}/${segment(p.slug)}${langSuffix}`,
        })),
    ]

    return NextResponse.json({ results })
  } catch (err) {
    console.error('[API /api/search] Error:', err)
    return NextResponse.json({ results: [] }, { status: 500 })
  }
}
