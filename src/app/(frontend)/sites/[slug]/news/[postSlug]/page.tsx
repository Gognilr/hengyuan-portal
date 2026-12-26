import '@/components/site/portal.css'
import '@/components/site/roles/roles.css'
import { IndustryNotice } from '@/components/site/roles'
import { IndustrySlot } from '@/components/site/IndustrySlot'
import { industryImage, readIndustryNotice } from '@/lib/site/industry-read'
import { listHref } from '@/lib/site/routes'
import { postEnabled } from '@/access/publicSite'
import {OriginalDownload} from '@/components/OriginalDownload'
import React from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ArrowLeft } from 'lucide-react'
import {
  formatDateStr,
  getPostBySlug,
  getSiteBySlug,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens, resolveMediaUrl } from '@/lib/themes'
import { PublicModuleFrame } from '@/components/site/PublicModuleFrame'
import { modulePresentation } from '@/lib/design/module-presentation'
import { SubpageHero } from '@/components/SubpageHero'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; postSlug: string }>
  searchParams: Promise<{ lang?: string; tab?:string; page?:string }>
}): Promise<Metadata> {
  const { slug, postSlug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const site = await getSiteBySlug(slug, lang)
  if (!site) return { title: '公告详情' }
  const post = await getPostBySlug(site.id, postSlug, lang)
  if (!post || !postEnabled(site, post.category)) return { title: site.shortName }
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
  searchParams: Promise<{ lang?: string; tab?:string; page?:string }>
}) {
  const { slug, postSlug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const site = await getSiteBySlug(slug, lang)
  if (!site) notFound()

  const post = await getPostBySlug(site.id, postSlug, lang)
  if (!post || !postEnabled(site, post.category)) notFound()
  const tab = post.category === 'company_news' || post.category === 'industry_news' ? 'news' : post.category
  const filters = !sp.tab || sp.tab === tab ? sp : {}
  const backHref = listHref(site.slug, 'news', lang, filters) + '#post-' + post.id

  const presentation = modulePresentation(site)
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight

  const coverImg = site.designVersion === 'v1' ? industryImage(site,post.coverImage) : resolveMediaUrl(post.coverImage, post.coverImageUrl || site.coverImageUrl)
  const paragraphs = String(post.content || '')
    .split(/\n+/)
    .filter(p => p.trim())
  const attachments: any[] = site.enabledModules.downloads ? post.attachments || [] : []
  const notice = await readIndustryNotice(site,post,lang)

  const cover = post.coverImage
  const approvedFigure = site.designVersion === 'v1' && coverImg && typeof cover?.alt === 'string' && cover.alt.trim()
    ? { src: coverImg, alt: cover.alt, width: cover.width, height: cover.height } : undefined
  return (
    <PublicModuleFrame site={site} lang={lang} path={'/news/' + post.slug} detail={{ id: post.id, revision: post.updatedAt, filters }}
      publicHeading={{
        title: post.title, summary: post.summary, image: approvedFigure,
        eyebrow: [post.noticeCode, formatDateStr(post.publishedAt, lang)].filter(Boolean).join(' · '),
        crumbs: [{
          label: lang === 'en' ? 'News & Tenders' : '资讯与招采',
          href: backHref,
        }],
      }}
      legacyHero={
        <SubpageHero
          site={site}
          lang={lang}
          eyebrow={
            post.noticeCode
              ? `${post.noticeCode} · ${formatDateStr(post.publishedAt, lang)}`
              : formatDateStr(post.publishedAt, lang)
          }
          title={post.title}
          summary={post.summary}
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
            <div className="text-base font-bold uppercase tracking-wider mb-4">
              {lang === 'en' ? 'Official Attachments (PDF)' : '正式文件附件下载'}
            </div>
            <div className="hyp-news-downloads">
              {attachments.map(att => (
                <OriginalDownload key={att.id} row={att} endpoint={`/api/notice-pdf/${encodeURIComponent(post.slug)}`}
                  siteSlug={site.slug} lang={lang} attachment={att.id} label={att.title} />
              ))}
            </div>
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
