'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Calendar, FileText, Link2 } from 'lucide-react'
import { getThemeTokens, resolveSiteHref } from '@/lib/themes'
import { formatDateStr, type LocaleCode } from '@/lib/format'

interface NewsCenterClientProps {
  site: any
  posts: any[]
  lang: LocaleCode
  initialTab?: string
}

const CAT_META: Record<string, { zh: string; en: string; color: string }> = {
  company_news: { zh: '公司新闻', en: 'Corporate News', color: '#0052D9' },
  industry_news: { zh: '国际与行业动态', en: 'Industry Insights', color: '#0B2D5B' },
  procurement: { zh: '招采公告', en: 'Procurement & Tenders', color: '#D97706' },
  disclosure: { zh: '公示披露', en: 'Compliance Disclosure', color: '#334155' },
}

export function NewsCenterClient({
  site,
  posts,
  lang,
  initialTab = 'all',
}: NewsCenterClientProps) {
  const tokens = getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const [tab, setTab] = useState<string>(initialTab)

  const filtered = useMemo(() => {
    if (tab === 'all') return posts
    if (tab === 'news') {
      return posts.filter(
        (p) => p.category === 'company_news' || p.category === 'industry_news',
      )
    }
    return posts.filter((p) => p.category === tab)
  }, [posts, tab])

  const tabs = [
    { key: 'all', zh: `全部信息 (${posts.length})`, en: `All Updates (${posts.length})` },
    { key: 'news', zh: '公司与行业动态', en: 'News & Insights' },
    { key: 'procurement', zh: '招采与中标公示', en: 'Procurement & Awards' },
    { key: 'disclosure', zh: '合规与环保披露', en: 'ESG Disclosures' },
  ]

  return (
    <section
      className="py-14 lg:py-20"
      style={{
        backgroundColor: isDark ? tokens.surfaceDark : '#FFFFFF',
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
        <div
          className="flex flex-wrap items-center gap-2 border-b pb-6 mb-10"
          style={{ borderColor: borderCol }}
        >
          {tabs.map((t) => {
            const active = tab === t.key
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className="px-5 py-2.5 text-[13px] font-semibold tracking-wide border transition-colors"
                style={{
                  backgroundColor: active
                    ? tokens.primary
                    : isDark
                      ? tokens.surfaceDarkAlt
                      : '#FFFFFF',
                  borderColor: active ? tokens.primary : borderCol,
                  color: active ? '#FFFFFF' : isDark ? '#CBD5E1' : '#334155',
                }}
              >
                {lang === 'en' ? t.en : t.zh}
              </button>
            )
          })}
        </div>

        <div
          className="divide-y border-t border-b"
          style={{ borderColor: borderCol }}
        >
          {filtered.map((post) => {
            const meta = CAT_META[post.category] || CAT_META.company_news
            const detailHref = resolveSiteHref(site.slug, `/news/${post.slug}`, lang)
            const hasAttachments = Array.isArray(post.attachments) && post.attachments.length > 0
            const hasRelated = Boolean(post.relatedPost)

            return (
              <article
                key={post.id}
                style={{ borderColor: borderCol }}
                className="group grid grid-cols-1 lg:grid-cols-12 gap-6 py-8 items-start transition-colors hover:bg-[#0052D9]/5 px-2 lg:px-4"
              >
                <div className="lg:col-span-3 space-y-2">
                  <div className="flex items-center gap-2 text-[14px] font-mono font-semibold tabular-nums">
                    <Calendar className="h-4 w-4" style={{ color: mutedText }} />
                    <span>{formatDateStr(post.publishedAt, lang)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-block px-2.5 py-0.5 text-[11px] font-semibold text-white"
                      style={{ backgroundColor: meta.color }}
                    >
                      {lang === 'en' ? meta.en : meta.zh}
                    </span>
                    {post.noticeCode && (
                      <span
                        className="font-mono text-[11px] font-semibold px-2 py-0.5 border"
                        style={{ borderColor: borderCol, color: mutedText }}
                      >
                        {post.noticeCode}
                      </span>
                    )}
                  </div>
                  {post.deadline && (
                    <div className="text-[12px] text-amber-500 font-medium tabular-nums">
                      {lang === 'en' ? 'Deadline: ' : '截止日期：'}
                      {formatDateStr(post.deadline, lang)}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7">
                  <Link href={detailHref}>
                    <h2 className="text-[20px] lg:text-[22px] font-bold leading-snug group-hover:text-[#38BDF8] transition-colors">
                      {post.title}
                    </h2>
                  </Link>
                  <p className="mt-3 text-[14px] leading-[1.8]" style={{ color: mutedText }}>
                    {post.summary}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-4 text-[12px]">
                    {hasAttachments && (
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <FileText
                          className="h-3.5 w-3.5"
                          style={{ color: isDark ? tokens.accent : tokens.primary }}
                        />
                        {lang === 'en'
                          ? `${post.attachments.length} PDF Attachment(s)`
                          : `含 ${post.attachments.length} 份正式 PDF 附件`}
                      </span>
                    )}
                    {hasRelated && (
                      <span className="inline-flex items-center gap-1.5 font-medium text-amber-500">
                        <Link2 className="h-3.5 w-3.5" />
                        {lang === 'en' ? 'Linked Award / Tender' : '已互链关联招标/中标公告'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-2 flex lg:justify-end">
                  <Link
                    href={detailHref}
                    className="inline-flex items-center gap-1.5 border px-4 py-2 text-[13px] font-semibold transition-colors"
                    style={{
                      borderColor: borderCol,
                      color: isDark ? '#E2E8F0' : '#0F172A',
                    }}
                  >
                    <span>{lang === 'en' ? 'Read More' : '查看全文'}</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                </div>
              </article>
            )
          })}

          {filtered.length === 0 && (
            <div className="py-16 text-center" style={{ color: mutedText }}>
              {lang === 'en' ? 'No posts available in this category.' : '当前栏目暂无发布内容。'}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
