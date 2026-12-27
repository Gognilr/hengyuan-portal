import { encodeRouteSlug, pageRouteEnabled } from '@/lib/site/routes'
import { postIdentity, visiblePost } from '@/lib/site/news'
import { bulletinProjection, bulletinWindow } from '@/lib/site/bulletins'
import { productPath } from '@/lib/site/product-routes'
import { publishedProductOwners } from '@/lib/site/product-read'
import { searchDeliveries } from '@/lib/site/delivery-read'
import {moduleEnabled,postEnabled,resolvePublicSite} from '@/access/publicSite'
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

    const [productsRes, postsRes, pagesRes, deliveries] = await Promise.all([
      !moduleEnabled(site,'products') ? {docs:[]} : payload.find({
        collection: 'products', depth: 0, draft:false, sort: ['name','id'],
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
        collection: 'posts', depth: 0, draft:false, sort: ['-publishedAt','-id'],
        select: { ...postIdentity,summary:true,noticeCode:true },
        locale: lang, fallbackLocale:false,
        where: {
          and: [
            { site: { equals: site.id } },
            { _status: { equals: 'published' } },
            {
              or: [
                { title: { contains: q } },
                { summary: { contains: q } },
                { and: [{ category: { in:['company_news','industry_news'] } },
                  { or:[{ content:{contains:q} },{ newsSource:{contains:q} }] }] },
                { noticeCode: { contains: q } },
              ],
            },
          ],
        },
        limit: 0, pagination:false,
        overrideAccess: false, context:{publicSiteScope:site.id,...bulletinProjection},
      }),
      payload.find({
        collection: 'pages', depth: 0, draft:false, sort: ['title','id'],
        select: { slug:true,title:true,isHome:true,featureKind:true,pageHero:{summary:true} },
        locale: lang,
        ...(site.designVersion === 'v1' ? {fallbackLocale:false as const} : {}),
        where: {
          and: [
            { site: { equals: site.id } },
            { _status: { equals: 'published' } },
            { or: [
              { title: { contains:q } },
              { and: [{featureKind:{equals:'application'}},
                {or:[{'pageHero.summary':{contains:q}},{applicationBody:{contains:q}}]}] },
            ] },
            { slug: { not_equals: 'home' } },
            { or: [{ isHome: { equals: false } }, { isHome: { exists: false } }] },
          ],
        },
        limit: 8,
        overrideAccess: false, context:{publicSiteScope:site.id},
      }),
      searchDeliveries(payload,site,lang,q),
    ])

    const root = '/sites/' + encodeURIComponent(siteSlug)
    const langSuffix = lang === 'en' ? '?lang=en' : ''
    const owners = await publishedProductOwners(payload,site.id,lang,productsRes.docs.map(row => row.slug))
    const products = productsRes.docs.filter(p=>p.name?.trim() && owners.get(p.slug) === p.id).map(p => ({
        type: 'product',
        badge: lang === 'en' ? 'Product' : '核心产品',
        title: p.name,
        subtitle: `${p.seriesCode || ''} · ${p.subtitle || ''}`,
        href: root + productPath(p.slug) + langSuffix,
      }))
    const results = [
      ...Array.from(new Map([...deliveries,...products].map(row => [row.href,row])).values()).slice(0,8),
      ...postsRes.docs.filter(p=>visiblePost(p,site.id,lang) && postEnabled(site,p.category) &&
        (!bulletinWindow(p,lang)?.archived || [p.title,p.noticeCode].some(value => value?.toLowerCase().includes(q.toLowerCase()))))
        .slice(0,8).map(p => ({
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
        subtitle: [p.noticeCode,p.summary].filter(Boolean).join(' · '),
        href: `${root}/news/${encodeURIComponent(p.slug)}${langSuffix}`,
      })),
      ...pagesRes.docs
        .filter((p: any) => p.title?.trim() && !p.isHome && pageRouteEnabled(site,p.slug,false))
        .map((p: any) => ({
          type: 'page',
          badge: lang === 'en' ? 'Page' : '专题页面',
          title: p.title,
          subtitle: p.featureKind === 'application'
            ? ['#' + p.id,p.pageHero?.summary].filter(Boolean).join(' · ')
            : `${root}/${encodeRouteSlug(p.slug)}`,
          href: `${root}/${encodeRouteSlug(p.slug)}${langSuffix}`,
        })),
    ]

    return NextResponse.json({ results },{headers:{'Cache-Control':'private, no-store'}})
  } catch (err) {
    console.error('[API /api/search] Error:', err)
    return NextResponse.json({ results: [] }, { status: 500 })
  }
}
