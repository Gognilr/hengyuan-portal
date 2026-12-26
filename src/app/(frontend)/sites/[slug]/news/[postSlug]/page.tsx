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
import { ArrowLeft, Calendar, Download, FileText } from 'lucide-react'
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
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  const coverImg = site.designVersion === 'v1' ? industryImage(site,post.coverImage) : resolveMediaUrl(post.coverImage, post.coverImageUrl || site.coverImageUrl)
  const paragraphs = String(post.content || '')
    .split(/\n+/)
    .filter(Boolean)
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

        <article className="py-16 lg:py-24">
          <div className="mx-auto max-w-4xl px-6 lg:px-10">
            <div
              className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b pb-6"
              style={{ borderColor: borderCol }}
            >
              <Link
                href={backHref}
                className="inline-flex items-center gap-2 text-[13px] font-semibold hover:opacity-100 opacity-75"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{lang === 'en' ? 'Back to List' : '返回资讯与招采列表'}</span>
              </Link>

              <div
                className="flex flex-wrap items-center gap-4 text-[13px] font-mono tabular-nums"
                style={{ color: mutedText }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4" />
                  {lang === 'en' ? 'Published: ' : '发布日期：'}
                  {formatDateStr(post.publishedAt, lang)}
                </span>
                {!notice && post.deadline && (
                  <span className="border border-amber-500/40 bg-amber-500/10 px-3 py-1 font-semibold text-amber-500">
                    {lang === 'en' ? 'Deadline: ' : '截止日期：'}
                    {formatDateStr(post.deadline, lang)}
                  </span>
                )}
              </div>
            </div>

            {notice && <IndustrySlot site={site} lang={lang}><IndustryNotice lang={lang} notice={notice}/></IndustrySlot>}

            <div
              className="space-y-6 text-[16px] leading-[1.95]"
              style={{ color: presentation ? tokens.pageText : isDark ? '#E2E8F0' : '#1E293B' }}
            >
              {paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>

            {attachments.length > 0 && (
              <div
                className="mt-14 border p-7"
                style={{
                  borderColor: borderCol,
                  backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
                }}
              >
                <div className="text-[13px] font-bold uppercase tracking-wider mb-4">
                  {lang === 'en' ? 'Official Attachments (PDF)' : '正式文件附件下载'}
                </div>
                <div className="space-y-3">
                  {attachments.map((att, idx) => {
                    return (
                      <OriginalDownload row={att} endpoint={`/api/notice-pdf/${encodeURIComponent(post.slug)}`} siteSlug={site.slug} lang={lang} key={att.id} attachment={att.id} label={att.title} />
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </article>
    </PublicModuleFrame>
  )
}
