import '@/components/site/portal.css'
import '@/components/site/roles/roles.css'
import { IndustryNotice } from '@/components/site/roles'
import { IndustrySlot } from '@/components/site/IndustrySlot'
import { industryImage, readIndustryNotice } from '@/lib/site/industry-read'
import { listHref } from '@/lib/site/routes'
import { newsCategory, newsDate } from '@/lib/site/news'
import { bulletinPolicy, bulletinWindow } from '@/lib/site/bulletins'
import { field } from '@/components/site/operation-paths'
import { words } from '@/lib/design/text'
import { portalPublicOrigin } from '@/lib/server/publicOrigin'
import { NewsStory } from '@/components/site/NewsStory'
import { isImagePath } from '@/components/site/links'
import { postEnabled } from '@/access/publicSite'
import {OriginalDownload} from '@/components/OriginalDownload'
import React, { cache } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ArrowLeft } from 'lucide-react'
import {
  formatDateStr,
  getNewsCovers,
  getPostBySlug,
  getSiteBySlug,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens, resolveMediaUrl } from '@/lib/themes'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { modulePresentation } from '@/lib/design/module-presentation'
import { SubpageHero } from '@/components/SubpageHero'

export const dynamic = 'force-dynamic'

const publicArticle = cache(async (siteId:number,slug:string,lang:'zh'|'en') => {
  const post = await getPostBySlug(siteId,slug,lang)
  const cover = post && newsCategory(post.category) ?
    (await getNewsCovers(siteId,lang,[post])).get(post.id) : undefined
  return {post,cover}
})

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; postSlug: string }>
  searchParams: Promise<{ lang?: string; tab?:string; page?:string; year?:string; q?:string }>
}): Promise<Metadata> {
  const { slug, postSlug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const site = await getSiteBySlug(slug, lang)
  const unavailable:Metadata = {title:lang === 'en' ? 'Not found' : '未找到页面',description:null,
    robots:{index:false,follow:false},openGraph:null}
  if (!site) return unavailable
  const {post,cover} = await publicArticle(site.id,postSlug,lang)
  if (!post || !postEnabled(site, post.category)) return unavailable
  if (newsCategory(post.category)) {
    const title = [post.title,site.shortName].filter(Boolean).join(' | ')
    const description = words(post.summary)
    let origin:string|undefined
    try { origin = portalPublicOrigin() } catch { /* Do not derive an origin from request headers. */ }
    const url = origin && origin + '/sites/' + encodeURIComponent(site.slug) + '/news/' +
      encodeURIComponent(post.slug) + (lang === 'en' ? '?lang=en' : '')
    const images = origin && cover ? [{url:origin + cover.src,alt:cover.alt,width:cover.width,height:cover.height}] : []
    return {title,description,alternates:url ? {canonical:url} : undefined,openGraph:{
      type:'article',title:post.title,description,url,images,publishedTime:post.publishedAt,
    }}
  }
  const window = bulletinWindow(post,lang)
  if (!window) return unavailable
  if (window.archived) return {title:`${post.title} | ${site.shortName}`,description:null}
  return {
    title: post.seo?.metaTitle || `${post.title} | ${site.shortName}`,
    description: post.seo?.metaDescription || post.summary || '',
  }
}

export default async function PostDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; postSlug: string }>
  searchParams: Promise<{ lang?: string; tab?:string; page?:string; year?:string; q?:string }>
}) {
  const { slug, postSlug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const site = await getSiteBySlug(slug, lang)
  if (!site) notFound()

  const {post,cover:newsCover} = await publicArticle(site.id,postSlug,lang)
  if (!post || !postEnabled(site, post.category)) notFound()
  const isNews = newsCategory(post.category)
  const policy = bulletinPolicy(post.bulletin)
  const notice = isNews ? null : await readIndustryNotice(site,post,lang)
  const window = bulletinWindow(post,lang)
  if (!window || (policy && (!notice || !!notice.archived !== window.archived))) notFound()
  const summary = window.archived ? undefined : post.summary
  const tab = isNews ? 'news' : post.category
  const year = field(sp.year)
  const filters = !sp.tab || sp.tab === tab ? {tab:sp.tab,page:sp.page,
    year:site.identity?.key && /^\d{4}$/.test(year) ? year : '',
    q:site.identity?.key === 'ruilai' && site.enabledModules.search ? field(sp.q) : ''} : {}
  const backHref = listHref(site.slug, 'news', lang, filters) + '#post-' + post.id

  const presentation = modulePresentation(site)
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight

  const legacyCover = site.designVersion !== 'v1' && !post.coverImage && post.coverRevision == null &&
    isImagePath(post.coverImageUrl) && post.coverImageUrl.startsWith('/images/') ? post.coverImageUrl : undefined
  const coverImg = window.archived ? undefined : isNews ? newsCover?.src ?? legacyCover :
    site.designVersion === 'v1' ? industryImage(site,post.coverImage) : resolveMediaUrl(post.coverImage,post.coverImageUrl || site.coverImageUrl)
  const paragraphs = String(window.archived ? '' : post.content || '')
    .split(/\n+/)
    .filter(p => p.trim())
  const attachments: any[] = site.enabledModules.downloads && window.files &&
    Array.isArray(post.attachments) ? post.attachments : []
  const downloads = attachments.length > 0 && <div className="hyp-news-downloads">
    <div className="text-base font-bold uppercase tracking-wider">
      {lang === 'en' ? 'Official Attachments (PDF)' : '正式文件附件下载'}
    </div>
    {attachments.map(att => (
      <OriginalDownload key={att.id} row={att} endpoint={`/api/notice-pdf/${encodeURIComponent(post.slug)}`}
        siteSlug={site.slug} lang={lang} attachment={att.id} label={att.title} version={policy?.revision} />
    ))}
  </div>
  const detail = {id:post.id,revision:post.updatedAt,filters}
  if (isNews && site.designVersion === 'v1' && site.identity?.key) {
    return <PublicModuleFrame site={site} lang={lang} path={'/news/' + post.slug} detail={detail}>
      <NewsStory brand={site.identity.key} company={site.shortName || site.name} slug={site.slug}
        lang={lang} post={post} backHref={backHref} cover={newsCover}>{downloads}</NewsStory>
    </PublicModuleFrame>
  }
  const cover = post.coverImage
  const approvedFigure = isNews ? newsCover : site.designVersion === 'v1' && coverImg && typeof cover?.alt === 'string' && cover.alt.trim()
    ? { src: coverImg, alt: cover.alt, width: cover.width, height: cover.height } : undefined
  const articleMeta = [newsDate(post.publishedAt),words(post.newsSource)].filter(Boolean).join(' · ')
  return (
    <PublicModuleFrame site={site} lang={lang} path={'/news/' + post.slug} detail={detail}
      publicHeading={{
        title: post.title, summary, image: approvedFigure,
        eyebrow: isNews ? articleMeta : [post.noticeCode, formatDateStr(post.publishedAt, lang)].filter(Boolean).join(' · '),
        crumbs: [{
          label: lang === 'en' ? 'News & Tenders' : '资讯与招采',
          href: backHref,
        }],
      }}
      legacyHero={
        <SubpageHero
          site={isNews || window.archived ? {...site,coverImageUrl:undefined} : site}
          lang={lang}
          eyebrow={
            isNews ? articleMeta : post.noticeCode
              ? `${post.noticeCode} · ${formatDateStr(post.publishedAt, lang)}`
              : formatDateStr(post.publishedAt, lang)
          }
          title={post.title}
          summary={summary}
          imageUrl={coverImg}
          breadcrumbs={[
            {
              label: lang === 'en' ? 'News & Tenders' : '资讯与招采',
              href: backHref,
            },
            { label: post.noticeCode || (lang === 'en' ? 'Article' : '正文详情') },
          ]}
        />
      }>
      <article className="hyp-news">
        {isNews && newsDate(post.eventDate) && <p>{lang === 'en' ? 'Event date: ' : '活动日期：'}{newsDate(post.eventDate)}</p>}
        {!notice && post.deadline && (
          <p className="font-semibold">
            {lang === 'en' ? 'Deadline: ' : '截止日期：'}
            {formatDateStr(post.deadline, lang)}
          </p>
        )}
        {notice && <IndustrySlot site={site} lang={lang}><IndustryNotice lang={lang} notice={notice}/></IndustrySlot>}
        <div
          className="hyp-news-copy"
          style={{ color: presentation ? tokens.pageText : isDark ? '#E2E8F0' : '#1E293B' }}
        >
          {paragraphs.map((p, idx) => (
            <p key={idx}>{p}</p>
          ))}
        </div>
        {attachments.length > 0 && (
          <div
            className="border p-4 sm:p-7"
            style={{
              borderColor: borderCol,
              backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
            }}
          >
            {downloads}
          </div>
        )}
        <Link href={backHref} className="inline-flex items-center gap-2 font-semibold">
          <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>{lang === 'en' ? 'Back to List' : '返回资讯与招采列表'}</span>
        </Link>
      </article>
    </PublicModuleFrame>
  )
}
