import React from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { getThemeTokens, resolveSiteHref } from '@/lib/themes'
import type { LocaleCode } from '@/lib/portal-data'
import './site/builder-primitives/typography.css'

interface SubpageHeroProps {
  site: any
  lang: LocaleCode
  eyebrow: string
  title: string
  summary?: string
  imageUrl?: string
  breadcrumbs?: Array<{ label: string; href?: string }>
}

export function SubpageHero({
  site,
  lang,
  eyebrow,
  title,
  summary,
  imageUrl,
  breadcrumbs = [],
}: SubpageHeroProps) {
  const tokens = getThemeTokens(site.theme)
  const bg = imageUrl || (site.designVersion === 'v1' ? undefined : site.coverImageUrl)

  return (
    <section className="hyb-subpage relative min-h-[380px] lg:min-h-[430px] w-full overflow-hidden bg-[#080D17] text-white flex items-end">
      {bg && <img
        src={bg}
        alt={title}
        className="absolute inset-0 h-full w-full object-cover object-center"
      />}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(100deg, rgba(8,13,23,0.93) 0%, rgba(11,45,91,0.74) 55%, rgba(8,13,23,0.45) 100%)',
        }}
      />

      <div className="hyb-subpage-copy relative z-10 mx-auto w-full min-w-0 max-w-[1440px] px-6 pt-32 pb-14 lg:px-10 lg:pb-16">
        {/* 面包屑 */}
        <nav aria-label={lang === 'en' ? 'Breadcrumbs' : '面包屑'} className="flex flex-wrap items-center gap-2 text-sm text-slate-300/80 mb-6">
          <Link
            href={resolveSiteHref(site.slug, '/', lang)}
            className="hover:text-white transition-colors"
          >
            {site.shortName}
          </Link>
          {breadcrumbs.map((bc, idx) => (
            <React.Fragment key={idx}>
              <ChevronRight className="h-3.5 w-3.5 opacity-50" />
              {bc.href ? (
                <Link href={bc.href} className="hover:text-white transition-colors">
                  {bc.label}
                </Link>
              ) : (
                <span className="text-white font-medium">{bc.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>

        <div className="flex items-center gap-3 mb-4">
          <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
          <span className="text-sm font-semibold uppercase tracking-[0.22em] text-slate-200">
            {eyebrow}
          </span>
        </div>

        <h1 className="max-w-4xl font-bold text-white">
          {title}
        </h1>

        {summary && (
          <p className="mt-4 text-slate-200/90">
            {summary}
          </p>
        )}
      </div>
    </section>
  )
}
