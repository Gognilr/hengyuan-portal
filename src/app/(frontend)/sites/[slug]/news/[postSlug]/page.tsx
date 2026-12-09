import React from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { ArrowLeft, ArrowUpRight, Calendar, Download, FileText, Link2 } from 'lucide-react'
import {
  formatDateStr,
  getAllSites,
  getPostBySlug,
  getSiteBySlug,
  parseLocale,
} from '@/lib/portal-data'
import { getThemeTokens, resolveMediaUrl, resolveSiteHref } from '@/lib/themes'
import { SiteHeader } from '@/components/SiteHeader'
import { SubpageHero } from '@/components/SubpageHero'
import { SiteFooter } from '@/components/SiteFooter'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; postSlug: string }>
  searchParams: Promise<{ lang?: string }>
}): Promise<Metadata> {
  const { slug, postSlug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)
  const site = await getSiteBySlug(slug, lang)
  if (!site) return { title: '公告详情' }
  const post = await getPostBySlug(site.id, postSlug, lang)
  if (!post) return { title: site.shortName }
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
  searchParams: Promise<{ lang?: string }>
}) {
  const { slug, postSlug } = await params
  const sp = await searchParams
  const lang = parseLocale(sp.lang)

  const [site, allSites] = await Promise.all([
    getSiteBySlug(slug, lang),
    getAllSites(lang),
  ])
  if (!site) notFound()

  const post = await getPostBySlug(site.id, postSlug, lang)
  if (!post) notFound()

  const tokens = getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  const coverImg = resolveMediaUrl(post.coverImage, post.coverImageUrl || site.coverImageUrl)
  const paragraphs = String(post.content || '')
    .split(/\n+/)
    .filter(Boolean)
  const attachments: any[] = post.attachments || []
  const relatedPost =
    post.relatedPost && typeof post.relatedPost === 'object' ? post.relatedPost : null

  return (
    <div
      className="min-h-screen"
      style={{ backgroundColor: tokens.pageBg, color: tokens.pageText }}
    >
      <SiteHeader site={site} allSites={allSites} lang={lang} overlayHero />

      <main>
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
              href: resolveSiteHref(site.slug, '/news', lang),
            },
            { label: post.noticeCode || (lang === 'en' ? 'Article' : '正文详情') },
          ]}
        />

        <article className="py-16 lg:py-24">
          <div className="mx-auto max-w-4xl px-6 lg:px-10">
            <div
              className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b pb-6"
              style={{ borderColor: borderCol }}
            >
              <Link
                href={resolveSiteHref(site.slug, '/news', lang)}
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
                {post.deadline && (
                  <span className="border border-amber-500/40 bg-amber-500/10 px-3 py-1 font-semibold text-amber-500">
                    {lang === 'en' ? 'Deadline: ' : '截止日期：'}
                    {formatDateStr(post.deadline, lang)}
                  </span>
                )}
              </div>
            </div>

            {relatedPost && (
              <div
                className="mb-10 border border-l-4 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                style={{
                  borderColor: borderCol,
                  borderLeftColor: tokens.accent,
                  backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
                }}
              >
                <div>
                  <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-amber-500 mb-1">
                    <Link2 className="h-4 w-4" />
                    <span>
                      {lang === 'en'
                        ? 'LINKED PROCUREMENT / AWARD NOTICE'
                        : '关联招标公告 / 中标结果公示（双向互链）'}
                    </span>
                  </div>
                  <div className="text-[16px] font-bold">{relatedPost.title}</div>
                  {relatedPost.noticeCode && (
                    <div className="mt-1 font-mono text-[12px]" style={{ color: mutedText }}>
                      {relatedPost.noticeCode}
                    </div>
                  )}
                </div>
                <Link
                  href={resolveSiteHref(site.slug, `/news/${relatedPost.slug}`, lang)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-[13px] font-semibold text-white shrink-0 hover:brightness-110"
                  style={{ backgroundColor: tokens.primary }}
                >
                  <span>{lang === 'en' ? 'Open Linked Notice' : '查看关联公告'}</span>
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </div>
            )}

            <div
              className="space-y-6 text-[16px] leading-[1.95]"
              style={{ color: isDark ? '#E2E8F0' : '#1E293B' }}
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
                    const url =
                      att.file && typeof att.file === 'object' && att.file.url
                        ? att.file.url
                        : att.externalUrl || `/api/notice-pdf/${post.slug}`
                    return (
                      <a
                        key={att.id || idx}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-4 border px-5 py-4 transition-colors hover:border-[#0052D9]"
                        style={{
                          borderColor: borderCol,
                          backgroundColor: isDark ? '#080D17' : '#FFFFFF',
                        }}
                      >
                        <div className="flex items-center gap-3">
                          <FileText
                            className="h-5 w-5 shrink-0"
                            style={{ color: isDark ? tokens.accent : tokens.primary }}
                          />
                          <span className="text-[14px] font-semibold">{att.title}</span>
                        </div>
                        <span
                          className="inline-flex items-center gap-1.5 text-[12px] font-semibold shrink-0"
                          style={{ color: isDark ? tokens.accent : tokens.primary }}
                        >
                          <Download className="h-4 w-4" />
                          <span>{lang === 'en' ? 'Download PDF' : '下载查阅'}</span>
                        </span>
                      </a>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </article>
      </main>

      <SiteFooter site={site} allSites={allSites} lang={lang} />
    </div>
  )
}
