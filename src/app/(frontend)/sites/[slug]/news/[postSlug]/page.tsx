import '@/components/site/portal.css'
import '@/components/site/roles/roles.css'
import { IndustryNotice } from '@/components/site/roles'
import { IndustrySlot } from '@/components/site/IndustrySlot'
import { industryImage, readIndustryNotice } from '@/lib/site/industry-read'
import { listHref } from '@/lib/site/routes'
import { newsCategory, newsDate } from '@/lib/site/news'
import { bulletinPolicy, bulletinWindow } from '@/lib/site/bulletins'
import {EditionArticle} from '@/components/site/showcase/EditionNews'
import {PortalFrame} from '@/components/site/PortalPage'
import {getPublicSiteShell} from '@/lib/site/queries'
import { field } from '@/components/site/operation-paths'
import { words } from '@/lib/design/text'
import { hiddenMetadata, siteMetadata } from '@/lib/discovery/seo'
import { NewsStory } from '@/components/site/NewsStory'
import { NewsBody } from '@/components/site/NewsBody'
import { publicNewsBody } from '@/lib/site/news-body'
import { getPayload } from 'payload'
import config from '@payload-config'
import { groupArchiveUnavailable, GroupNewsArticle } from '@/components/site/group-d/NewsArticle'
import { CarbonNewsArticle } from '@/components/site/carbon-d/NewsArticle'
import { RuilaiNewsArticle, ruilaiNewsUnavailable } from '@/components/site/ruilai-d/NewsArticle'
import { ruilaiStoryCover } from '@/lib/site/ruilai-news'
import { carbonStoryCover } from '@/lib/site/carbon-stories'
import { groupStoryCover } from '@/lib/site/group-news'
import { groupTab, groupTabMatches } from '@/lib/site/group-news-read'
import { isImagePath } from '@/components/site/links'
import { moduleEnabled, postEnabled } from '@/access/publicSite'
import {OriginalDownload} from '@/components/OriginalDownload'
import React, { cache } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { missingResponse } from '../../not-found'
import MissingArticle from './not-found'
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
  if (!site) return hiddenMetadata(lang)
  const {post,cover} = await publicArticle(site.id,postSlug,lang)
  if (!post || !postEnabled(site, post.category)) return hiddenMetadata(lang)
  const path = '/news/' + encodeURIComponent(post.slug)
  const source = {id:post.id,updatedAt:post.updatedAt}
  if (newsCategory(post.category)) {
    const brand = site.designVersion === 'v1' ? site.identity?.key : undefined
    const image = brand === 'group' ? groupStoryCover(post,lang,cover) :
      brand === 'ruilai' ? ruilaiStoryCover(post,lang,cover) :
      brand === 'carbon' && post.category === 'company_news' ? carbonStoryCover(post,lang,cover) : cover
    return siteMetadata(site,sp,path,{...source,description:words(post.summary),
      article:{title:post.title,publishedAt:post.publishedAt,cover:image}})
  }
  const window = bulletinWindow(post,lang)
  if (!window) return hiddenMetadata(lang)
  return siteMetadata(site,sp,path,window.archived ? {...source,archived:true} :
    {...source,seo:post.seo,description:post.summary})
}

export default async function PostDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; postSlug: string }>
  searchParams: Promise<{ lang?: string; tab?:string; page?:string; year?:string; q?:string; kind?:string }>
}) {
  const { slug, postSlug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  if (await missingResponse()) {
    // Retain the middleware's 404, no-store and noindex response. An English
    // translation is never inferred from the existence of a Chinese post.
    const archive = sp.lang === 'en' && await groupArchiveUnavailable(slug,postSlug)
    return archive || await ruilaiNewsUnavailable(slug,postSlug,sp) || <MissingArticle/>
  }
  const site = await getSiteBySlug(slug, lang)
  if (!site) notFound()

  const {post,cover:listingCover} = await publicArticle(site.id,postSlug,lang)
  if (!post || !postEnabled(site, post.category)) notFound()
  const isNews = newsCategory(post.category)
  const policy = bulletinPolicy(post.bulletin)
  const notice = isNews ? null : await readIndustryNotice(site,post,lang)
  const window = bulletinWindow(post,lang)
  if (!window || (policy && (!notice || !!notice.archived !== window.archived))) notFound()
  const body = isNews && !window.archived ? await publicNewsBody(await getPayload({config}),site.id,post,lang) : undefined
  const figures = body && <NewsBody body={body} lang={lang}/>
  const newsCover = body?.kind==='poster' || body?.images.some(item=>item.src===listingCover?.src) ? undefined : listingCover
  if (!isNews && site.designVersion === 'v1' && site.identity?.key === 'carbon') {
    return <CarbonNewsArticle site={site} lang={lang} post={post} sp={sp} cover={newsCover} notice={notice}
      figures={figures} hasFigures={!!body?.images.length || body?.kind==='poster'}/>
  }
  const summary = window.archived ? undefined : post.summary
  const tab = isNews ? 'news' : post.category
  const year = field(sp.year)
  const group = site.designVersion === 'v1' && site.identity?.key === 'group' && moduleEnabled(site,'news')
  const section = group ? groupTab(sp.tab,moduleEnabled(site,'procurement')) : tab
  const filters = !sp.tab || sp.tab === section && (!group || groupTabMatches(post,section)) ? {tab:sp.tab,page:sp.page,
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
  if (isNews && site.designVersion==='v1') {
    const shell=lang==='zh'?await getPublicSiteShell(slug,lang,'/news/'+post.slug):null
    if (shell?.fullCover&&shell.enabledModules?.news) return <PortalFrame lang={lang} site={shell}>
      <EditionArticle site={shell} siteId={site.id} path={'/sites/'+slug+'/news'} sp={sp} post={post} body={body}
        cover={newsCover} downloads={downloads}/>
    </PortalFrame>
    if (site.identity?.key==='carbon') return <CarbonNewsArticle site={site} lang={lang} post={post} sp={sp}
      cover={newsCover} notice={notice} figures={figures} hasFigures={!!body?.images.length || body?.kind==='poster'}/>
  }
  const detail = {id:post.id,revision:post.updatedAt,filters}
  if (site.designVersion === 'v1' && site.identity?.key === 'ruilai') {
    return <RuilaiNewsArticle site={site} lang={lang} post={post} sp={sp} cover={newsCover} notice={notice}>
      {figures}{downloads}
    </RuilaiNewsArticle>
  }
  if (isNews && group) {
    return <GroupNewsArticle site={site} lang={lang} post={post} filters={filters} backHref={backHref}
      cover={body?.images.length ? newsCover : groupStoryCover(post,lang,newsCover)}>{figures}{downloads}</GroupNewsArticle>
  }
  if (isNews && site.designVersion === 'v1' && site.identity?.key) {
    return <PublicModuleFrame site={site} lang={lang} path={'/news/' + post.slug} detail={detail}>
      <NewsStory brand={site.identity.key} company={site.shortName || site.name} slug={site.slug}
        lang={lang} post={post} backHref={backHref} cover={newsCover}>{figures}{downloads}</NewsStory>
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
        eyebrow: isNews ? undefined : [post.noticeCode, formatDateStr(post.publishedAt, lang)].filter(Boolean).join(' · '),
        meta: isNews ? articleMeta : undefined,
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
          {figures}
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
