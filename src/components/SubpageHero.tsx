import React from 'react'
import s from './Editorial.module.css'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { getThemeTokens, resolveSiteHref } from '@/lib/themes'
import type { LocaleCode } from '@/lib/portal-data'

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
  const bg = imageUrl || site.coverImageUrl
  return (
    <section className={s.banner} data-theme={tokens.key}>
      <div className={s.inner}>
        <div className={s.intro}>
          <nav aria-label={lang === 'en' ? 'Breadcrumbs' : '当前位置'}>
            <Link href={resolveSiteHref(site.slug, '/', lang)}>{site.shortName}</Link>
            {breadcrumbs.map((bc, i) => (
              <React.Fragment key={i}>
                <ChevronRight size={14} />
                {bc.href
                  ? <Link href={bc.href}>{bc.label}</Link>
                  : <span aria-current={i === breadcrumbs.length - 1 ? 'page' : undefined}>{bc.label}</span>}
              </React.Fragment>
            ))}
          </nav>
          {eyebrow && eyebrow !== site.shortName && <div className={s.eyebrow}>{eyebrow}</div>}
          <h1>{title}</h1>
          {summary && <p>{summary}</p>}
        </div>
        {bg && <div className={s.photo}><img src={bg} alt="" /></div>}
      </div>
    </section>
  )
}
