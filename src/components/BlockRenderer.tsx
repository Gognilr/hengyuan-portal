import {OriginalDownload} from '@/components/OriginalDownload'
import React from 'react'
import Link from 'next/link'
import { ArrowRight, ArrowUpRight, Award, Check } from 'lucide-react'
import { getThemeTokens, resolveMediaUrl, resolveSiteHref } from '@/lib/themes'
import type { LocaleCode } from '@/lib/format'
import { legacyActions } from '@/lib/portal-data'
import { productPath } from '@/lib/site/product-routes'
import { summaryValue } from './pilot/materials'
import { moduleEnabled } from '@/access/publicSite'
import { HeroSlider } from './HeroSlider'
import { IndustryAccordion } from './IndustryAccordion'
import { IndustrialAnalyticsSection, ProcessFlowTopology } from './IndustrialCharts'
import { GlobalFootprintMap } from './GlobalFootprintMap'
import { EmbeddedCustomForm } from './EmbeddedCustomForm'
import type { VisitorIntake } from '@/lib/site/intake'

interface BlockRendererProps {
  blocks: any[]
  site: any
  products?: any[]
  lang: LocaleCode
  intake?: VisitorIntake
}

export async function BlockRenderer({ blocks, site, products = [], lang, intake }: BlockRendererProps) {
  const tokens = getThemeTokens(site.theme)
  const isDarkTheme = tokens.isDarkBase
  if (!Array.isArray(blocks) || blocks.length === 0) return null
  const available = await legacyActions(site, lang, blocks)
  const formIndex = intake?.kind === 'form'
    ? blocks.findIndex(block => block?.blockType === 'embeddedForm' && !block.hidden)
    : -1

  return (
    <>
      {blocks.map((block, index) => {
        if (!block || block.hidden) return null
        const key = block.id || `${block.blockType}-${index}`

        switch (block.blockType) {
          case 'heroSlider':
            return (
              <HeroSlider
                key={key}
                slides={(block.slides || []).map((slide: any) => ({
                  ...slide,
                  ...(!available(slide.primaryCtaHref) && {primaryCtaLabel: null, primaryCtaHref: null}),
                  ...(!available(slide.secondaryCtaHref) && {secondaryCtaLabel: null, secondaryCtaHref: null}),
                }))}
                siteSlug={site.slug}
                theme={site.theme}
                lang={lang}
              />
            )

          case 'statsWall': {
            const isDark =
              isDarkTheme ||
              block.styleVariant === 'dark' ||
              (block.styleVariant !== 'light' && isDarkTheme)
            const items: any[] = block.items || []
            return (
              <section
                key={key}
                className={`w-full py-20 lg:py-24 border-b ${
                  isDark ? 'bg-industrial-grid-dark' : 'bg-industrial-grid-light'
                }`}
                style={{
                  backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLight,
                  borderColor: isDark ? tokens.borderDark : tokens.borderLight,
                  color: isDark ? '#FFFFFF' : '#0F172A',
                }}
              >
                <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
                  {(block.heading || block.eyebrow) && (
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14">
                      <div className="max-w-2xl">
                        {block.eyebrow && (
                          <div className="flex items-center gap-3 mb-3.5">
                            <span
                              className="h-[2px] w-8"
                              style={{ backgroundColor: tokens.accent }}
                            />
                            <span
                              className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                              style={{ color: isDark ? tokens.mutedOnDark : tokens.mutedOnLight }}
                            >
                              {block.eyebrow}
                            </span>
                          </div>
                        )}
                        {block.heading && (
                          <h2 className="text-[30px] lg:text-[38px] font-bold leading-[1.2] tracking-tight">
                            {block.heading}
                          </h2>
                        )}
                      </div>
                      {block.description && (
                        <p
                          className="max-w-xl text-[15px] leading-[1.75]"
                          style={{ color: isDark ? tokens.mutedOnDark : tokens.mutedOnLight }}
                        >
                          {block.description}
                        </p>
                      )}
                    </div>
                  )}

                  {/* 超大等宽数字 + 细分割线指标墙 */}
                  <div
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-b"
                    style={{
                      borderColor: isDark ? tokens.borderDark : tokens.borderLight,
                    }}
                  >
                    {items.map((stat, idx) => (
                      <div
                        key={stat.id || idx}
                        className="py-10 sm:px-7 first:sm:pl-0 last:sm:pr-0 border-b sm:border-b-0 sm:border-r last:border-0"
                        style={{
                          borderColor: isDark ? tokens.borderDark : tokens.borderLight,
                        }}
                      >
                        <div className="flex items-baseline gap-1.5">
                          <span
                            className="text-[46px] lg:text-[54px] font-bold tracking-tight leading-none tabular-nums"
                            style={{ color: isDark ? '#FFFFFF' : tokens.primary }}
                          >
                            {stat.value}
                          </span>
                          {stat.unit && (
                            <span
                              className="text-[15px] font-semibold"
                              style={{ color: tokens.accent }}
                            >
                              {stat.unit}
                            </span>
                          )}
                        </div>
                        <div className="mt-4 text-[16px] font-semibold">{stat.label}</div>
                        {stat.sublabel && (
                          <div
                            className="mt-1.5 text-[13px]"
                            style={{ color: isDark ? tokens.mutedOnDark : tokens.mutedOnLight }}
                          >
                            {stat.sublabel}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )
          }

          case 'dataAnalytics':
            return (
              <IndustrialAnalyticsSection
                key={key}
                block={block}
                theme={site.theme}
                lang={lang}
              />
            )

          case 'industryAccordion':
            return (
              <IndustryAccordion
                key={key}
                block={{...block, items:(block.items || []).map((item: any) =>
                  available(item.linkHref) ? item : {...item, linkLabel:null, linkHref:null})}}
                siteSlug={site.slug}
                theme={site.theme}
                lang={lang}
              />
            )

          case 'featuredProducts': {
            if (!moduleEnabled(site,'products')) return null
            const maxItems = Number(block.maxItems || 4)
            const list = products.slice(0, maxItems)
            if (list.length === 0) return null

            const borderCol = isDarkTheme ? tokens.borderDark : tokens.borderLight
            const mutedText = isDarkTheme ? tokens.mutedOnDark : tokens.mutedOnLight
            const cardBg = isDarkTheme ? tokens.surfaceDarkAlt : '#FFFFFF'
            const sectionBg = isDarkTheme ? tokens.surfaceDark : '#FFFFFF'

            return (
              <section
                key={key}
                className="w-full py-24 lg:py-28 border-b"
                style={{
                  backgroundColor: sectionBg,
                  borderColor: borderCol,
                  color: isDarkTheme ? '#F8FAFC' : '#0F172A',
                }}
              >
                <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
                  <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14">
                    <div className="max-w-2xl">
                      {block.eyebrow && (
                        <div className="flex items-center gap-3 mb-3.5">
                          <span
                            className="h-[2px] w-8"
                            style={{ backgroundColor: isDarkTheme ? tokens.accent : tokens.primary }}
                          />
                          <span
                            className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                            style={{ color: mutedText }}
                          >
                            {block.eyebrow}
                          </span>
                        </div>
                      )}
                      <h2 className="text-[32px] lg:text-[42px] font-bold leading-[1.18] tracking-tight">
                        {block.heading}
                      </h2>
                      {block.description && (
                        <p className="mt-4 text-[15px] leading-[1.75]" style={{ color: mutedText }}>
                          {block.description}
                        </p>
                      )}
                    </div>

                    {block.ctaLabel && available(block.ctaHref || '/products') && (
                      <Link
                        href={resolveSiteHref(site.slug, block.ctaHref || '/products', lang)}
                        className="group inline-flex items-center gap-2.5 border px-6 py-3.5 text-[13px] font-semibold tracking-wider transition-colors shrink-0"
                        style={{
                          borderColor: isDarkTheme ? 'rgba(255,255,255,0.28)' : '#0F172A',
                          color: isDarkTheme ? '#FFFFFF' : '#0F172A',
                        }}
                      >
                        <span>{block.ctaLabel}</span>
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                      </Link>
                    )}
                  </div>

                  {/* 统一风格的双列精密产品矩阵 */}
                  <div
                    className="grid grid-cols-1 lg:grid-cols-2 border-t border-l"
                    style={{ borderColor: borderCol }}
                  >
                    {list.map((prod) => {
                      const imgSrc = resolveMediaUrl(prod.image, prod.imageUrl)
                      const path = productPath(prod.slug)
                      if (!path) return null
                      const detailHref = resolveSiteHref(site.slug, path, lang)
                      const grades: any[] = prod.grades || []
                      const topSpecs: any[] = (prod.specMatrix || []).slice(0, 3)

                      return (
                        <article
                          key={prod.id}
                          className="group flex flex-col border-r border-b transition-colors"
                          style={{
                            borderColor: borderCol,
                            backgroundColor: cardBg,
                          }}
                        >
                          <Link
                            href={detailHref}
                            className="relative aspect-[16/9] w-full overflow-hidden bg-slate-950 block"
                          >
                            <img
                              src={imgSrc}
                              alt={prod.name}
                              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#080D17]/85 via-transparent to-transparent" />
                            <div className="absolute left-6 bottom-5 right-6 flex items-end justify-between gap-4">
                              <span
                                className="px-2.5 py-1 font-mono text-[11px] font-bold tracking-widest text-white"
                                style={{ backgroundColor: tokens.primary }}
                              >
                                {prod.seriesCode}
                              </span>
                              <span className="text-[11px] font-medium uppercase tracking-widest text-white/85">
                                {grades.length} {lang === 'en' ? 'Grades' : '个标准牌号'}
                              </span>
                            </div>
                          </Link>

                          <div className="flex flex-1 flex-col p-7 lg:p-9">
                            <Link href={detailHref} className="group/title">
                              <h3 className="text-[22px] lg:text-[24px] font-bold transition-colors group-hover/title:text-[#38BDF8]">
                                {prod.name}
                              </h3>
                            </Link>
                            {prod.subtitle && (
                              <p className="mt-2 text-[14px] font-medium" style={{ color: mutedText }}>
                                {prod.subtitle}
                              </p>
                            )}
                            <p
                              className="mt-4 text-[14px] leading-[1.8] line-clamp-2"
                              style={{ color: mutedText }}
                            >
                              {prod.summary}
                            </p>

                            {topSpecs.length > 0 && (
                              <div
                                className="mt-6 grid grid-cols-3 border-t border-b py-3.5 gap-3"
                                style={{ borderColor: borderCol }}
                              >
                                {topSpecs.map((sp, sIdx) => (
                                  <div key={sIdx}>
                                    <div className="text-[11px] truncate" style={{ color: mutedText }}>
                                      {sp.indicator}
                                    </div>
                                    <div className="mt-1 font-mono text-[14px] font-bold tabular-nums">
                                      {summaryValue(prod, sp) ?? '—'}{' '}
                                      <span className="text-[11px] font-normal" style={{ color: mutedText }}>
                                        {sp.unit}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="mt-6 pt-2 flex flex-wrap items-center justify-between gap-4">
                              <div className="flex flex-wrap gap-1.5">
                                {grades.slice(0, 3).map((g, gIdx) => (
                                  <span
                                    key={gIdx}
                                    className="border px-2.5 py-1 font-mono text-[11px] font-semibold"
                                    style={{
                                      borderColor: borderCol,
                                      backgroundColor: isDarkTheme
                                        ? 'rgba(255,255,255,0.03)'
                                        : '#F8FAFC',
                                      color: isDarkTheme ? '#E2E8F0' : '#334155',
                                    }}
                                  >
                                    {g.gradeCode}
                                  </span>
                                ))}
                              </div>

                              <div className="flex items-center gap-4">
                                {moduleEnabled(site,'downloads') && <OriginalDownload row={prod} endpoint={`/api/tds/${encodeURIComponent(prod.slug)}`} siteSlug={site.slug} lang={lang} />}
                                <Link
                                  href={detailHref}
                                  className="inline-flex items-center gap-1 text-[13px] font-semibold transition-colors"
                                  style={{ color: isDarkTheme ? tokens.accent : tokens.primary }}
                                >
                                  <span>{lang === 'en' ? 'Grade Matrix' : '牌号参数矩阵'}</span>
                                  <ArrowUpRight className="h-4 w-4" />
                                </Link>
                              </div>
                            </div>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </div>
              </section>
            )
          }

          case 'processChain':
            return (
              <ProcessFlowTopology
                key={key}
                block={block}
                theme={site.theme}
                lang={lang}
              />
            )

          case 'rdInnovation': {
            const imgSrc = resolveMediaUrl(block.image, block.imageUrl)
            const highlights: any[] = block.highlights || []
            const capabilities: any[] = block.capabilities || []
            const borderCol = isDarkTheme ? tokens.borderDark : tokens.borderLight
            const mutedText = isDarkTheme ? tokens.mutedOnDark : tokens.mutedOnLight

            return (
              <section
                key={key}
                className="w-full py-24 lg:py-28 border-b"
                style={{
                  backgroundColor: isDarkTheme ? tokens.surfaceDark : '#FFFFFF',
                  borderColor: borderCol,
                  color: isDarkTheme ? '#F8FAFC' : '#0F172A',
                }}
              >
                <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
                    <div className="lg:col-span-6 space-y-8">
                      <div>
                        {block.eyebrow && (
                          <div className="flex items-center gap-3 mb-3.5">
                            <span
                              className="h-[2px] w-8"
                              style={{ backgroundColor: isDarkTheme ? tokens.accent : tokens.primary }}
                            />
                            <span
                              className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                              style={{ color: mutedText }}
                            >
                              {block.eyebrow}
                            </span>
                          </div>
                        )}
                        <h2 className="text-[32px] lg:text-[40px] font-bold leading-[1.2] tracking-tight">
                          {block.heading}
                        </h2>
                        {block.description && (
                          <p
                            className="mt-5 text-[15px] leading-[1.85]"
                            style={{ color: mutedText }}
                          >
                            {block.description}
                          </p>
                        )}
                      </div>

                      {highlights.length > 0 && (
                        <div
                          className="grid grid-cols-3 border-t border-b py-6 gap-4"
                          style={{ borderColor: borderCol }}
                        >
                          {highlights.map((h, hIdx) => (
                            <div key={h.id || hIdx}>
                              <div
                                className="text-[28px] lg:text-[34px] font-bold leading-none tabular-nums"
                                style={{ color: isDarkTheme ? tokens.accent : tokens.primary }}
                              >
                                {h.value}
                              </div>
                              <div className="mt-2.5 text-[13px] font-semibold">{h.label}</div>
                              {h.detail && (
                                <div className="mt-1 text-[12px]" style={{ color: mutedText }}>
                                  {h.detail}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {capabilities.length > 0 && (
                        <div
                          className="divide-y border-t"
                          style={{ borderColor: borderCol }}
                        >
                          {capabilities.map((cap, cIdx) => (
                            <div
                              key={cap.id || cIdx}
                              className="py-5"
                              style={{ borderColor: borderCol }}
                            >
                              <div className="flex items-center gap-3">
                                <span
                                  className="font-mono text-[12px] font-bold"
                                  style={{ color: isDarkTheme ? tokens.accent : tokens.primary }}
                                >
                                  0{cIdx + 1}
                                </span>
                                <h3 className="text-[16px] font-bold">{cap.title}</h3>
                              </div>
                              {cap.description && (
                                <p
                                  className="mt-2 pl-7 text-[14px] leading-[1.75]"
                                  style={{ color: mutedText }}
                                >
                                  {cap.description}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-6">
                      <div
                        className="relative aspect-[4/3] w-full overflow-hidden border"
                        style={{ borderColor: borderCol }}
                      >
                        <img
                          src={imgSrc}
                          alt={block.heading}
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-tr from-[#080D17]/40 via-transparent to-transparent" />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )
          }

          case 'editorialSplit': {
            const imgSrc = resolveMediaUrl(block.image, block.imageUrl)
            const imgLeft = block.imagePosition === 'left'
            const paragraphs = String(block.body || '')
              .split(/\n+/)
              .filter(Boolean)
            const bullets: any[] = block.bullets || []
            const borderCol = isDarkTheme ? tokens.borderDark : tokens.borderLight
            const mutedText = isDarkTheme ? tokens.mutedOnDark : tokens.mutedOnLight

            return (
              <section
                key={key}
                className="w-full py-24 lg:py-28 border-b"
                style={{
                  backgroundColor: isDarkTheme ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
                  borderColor: borderCol,
                  color: isDarkTheme ? '#F8FAFC' : '#0F172A',
                }}
              >
                <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
                    <div className={`lg:col-span-6 ${imgLeft ? 'lg:order-2' : 'lg:order-1'}`}>
                      {block.eyebrow && (
                        <div className="flex items-center gap-3 mb-3.5">
                          <span
                            className="h-[2px] w-8"
                            style={{ backgroundColor: tokens.accent }}
                          />
                          <span
                            className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                            style={{ color: mutedText }}
                          >
                            {block.eyebrow}
                          </span>
                        </div>
                      )}
                      <h2 className="text-[32px] lg:text-[40px] font-bold leading-[1.2] tracking-tight">
                        {block.heading}
                      </h2>

                      <div
                        className="mt-6 space-y-4 text-[15px] leading-[1.85]"
                        style={{ color: mutedText }}
                      >
                        {paragraphs.map((p, pIdx) => (
                          <p key={pIdx}>{p}</p>
                        ))}
                      </div>

                      {bullets.length > 0 && (
                        <ul
                          className="mt-7 space-y-3 border-t pt-6"
                          style={{ borderColor: borderCol }}
                        >
                          {bullets.map((b, bIdx) => (
                            <li
                              key={b.id || bIdx}
                              className="flex items-start gap-3 text-[14px] font-medium"
                            >
                              <Check
                                className="mt-0.5 h-4 w-4 shrink-0"
                                style={{ color: isDarkTheme ? tokens.accent : tokens.primary }}
                              />
                              <span>{b.text}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {block.ctaLabel && available(block.ctaHref) && (
                        <div className="mt-8">
                          <Link
                            href={resolveSiteHref(site.slug, block.ctaHref, lang)}
                            className="inline-flex items-center gap-2.5 px-7 py-3.5 text-[14px] font-semibold tracking-wider text-white transition-all hover:brightness-110"
                            style={{ backgroundColor: tokens.primary }}
                          >
                            <span>{block.ctaLabel}</span>
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                        </div>
                      )}
                    </div>

                    <div className={`lg:col-span-6 ${imgLeft ? 'lg:order-1' : 'lg:order-2'}`}>
                      <div
                        className="relative aspect-[16/10] w-full overflow-hidden border shadow-lg"
                        style={{ borderColor: borderCol }}
                      >
                        <img
                          src={imgSrc}
                          alt={block.heading}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )
          }

          case 'timeline': {
            const milestones: any[] = block.milestones || []
            return (
              <section
                key={key}
                className="w-full py-24 lg:py-28 border-b"
                style={{
                  backgroundColor: tokens.surfaceDark,
                  borderColor: tokens.borderDark,
                  color: '#FFFFFF',
                }}
              >
                <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
                  <div className="max-w-2xl mb-14">
                    {block.eyebrow && (
                      <div className="flex items-center gap-3 mb-3.5">
                        <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
                        <span className="text-[12px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                          {block.eyebrow}
                        </span>
                      </div>
                    )}
                    <h2 className="text-[32px] lg:text-[40px] font-bold leading-[1.2]">
                      {block.heading}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border-t border-white/15">
                    {milestones.map((m, mIdx) => (
                      <div
                        key={m.id || mIdx}
                        className="border-b md:border-b-0 md:border-r border-white/15 last:border-0 pt-8 pb-8 md:px-7 first:md:pl-0 last:md:pr-0"
                      >
                        <div
                          className="font-mono text-[40px] font-bold leading-none tabular-nums"
                          style={{ color: tokens.accent }}
                        >
                          {m.year}
                        </div>
                        <h3 className="mt-5 text-[18px] font-bold text-white leading-snug">
                          {m.title}
                        </h3>
                        {m.description && (
                          <p className="mt-3 text-[14px] leading-[1.8] text-slate-300/85">
                            {m.description}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )
          }

          case 'honors': {
            if (!moduleEnabled(site,'certificates')) return null
            const items: any[] = block.items || []
            const borderCol = isDarkTheme ? tokens.borderDark : tokens.borderLight
            const mutedText = isDarkTheme ? tokens.mutedOnDark : tokens.mutedOnLight

            return (
              <section
                key={key}
                className="w-full py-24 lg:py-28 border-b"
                style={{
                  backgroundColor: isDarkTheme ? tokens.surfaceDark : '#FFFFFF',
                  borderColor: borderCol,
                  color: isDarkTheme ? '#F8FAFC' : '#0F172A',
                }}
              >
                <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
                  <div className="max-w-2xl mb-14">
                    {block.eyebrow && (
                      <div className="flex items-center gap-3 mb-3.5">
                        <span
                          className="h-[2px] w-8"
                          style={{ backgroundColor: isDarkTheme ? tokens.accent : tokens.primary }}
                        />
                        <span
                          className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                          style={{ color: mutedText }}
                        >
                          {block.eyebrow}
                        </span>
                      </div>
                    )}
                    <h2 className="text-[32px] lg:text-[40px] font-bold leading-[1.2]">
                      {block.heading}
                    </h2>
                    {block.description && (
                      <p className="mt-4 text-[15px] leading-[1.75]" style={{ color: mutedText }}>
                        {block.description}
                      </p>
                    )}
                  </div>

                  <div
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border-t border-l"
                    style={{ borderColor: borderCol }}
                  >
                    {items.map((item, hIdx) => (
                      <div
                        key={item.id || hIdx}
                        className="flex flex-col justify-between border-r border-b p-7"
                        style={{
                          borderColor: borderCol,
                          backgroundColor: isDarkTheme ? tokens.surfaceDarkAlt : '#FFFFFF',
                        }}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-6">
                            <Award className="h-5 w-5" style={{ color: tokens.accent }} />
                            <span
                              className="font-mono text-[12px] font-bold"
                              style={{ color: mutedText }}
                            >
                              {item.year}
                            </span>
                          </div>
                          {item.code && (
                            <div
                              className="inline-block mb-3 px-2.5 py-1 font-mono text-[11px] font-bold text-white"
                              style={{ backgroundColor: tokens.primary }}
                            >
                              {item.code}
                            </div>
                          )}
                          <h3 className="text-[17px] font-bold leading-snug">{item.title}</h3>
                        </div>
                        <div
                          className="mt-6 border-t pt-3.5 text-[12px]"
                          style={{ borderColor: borderCol, color: mutedText }}
                        >
                          {item.issuer}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )
          }

          case 'ctaBanner': {
            const imgSrc = resolveMediaUrl(block.image, block.imageUrl)
            return (
              <section
                key={key}
                className="relative w-full overflow-hidden py-24 lg:py-28 text-white"
              >
                <img
                  src={imgSrc}
                  alt={block.heading}
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(100deg, rgba(8,13,23,0.92) 0%, rgba(11,45,91,0.82) 55%, rgba(8,13,23,0.72) 100%)',
                  }}
                />
                <div className="relative z-10 mx-auto max-w-[1440px] px-6 lg:px-10">
                  <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-10">
                    <div className="max-w-2xl">
                      {block.eyebrow && (
                        <div className="flex items-center gap-3 mb-4">
                          <span
                            className="h-[2px] w-8"
                            style={{ backgroundColor: tokens.accent }}
                          />
                          <span className="text-[12px] font-semibold uppercase tracking-[0.2em] text-slate-300">
                            {block.eyebrow}
                          </span>
                        </div>
                      )}
                      <h2 className="text-[32px] lg:text-[42px] font-bold leading-[1.2]">
                        {block.heading}
                      </h2>
                      {block.description && (
                        <p className="mt-4 text-[15px] leading-[1.8] text-slate-200/90">
                          {block.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-4 shrink-0">
                      {block.primaryLabel && available(block.primaryHref) && (
                        <Link
                          href={resolveSiteHref(site.slug, block.primaryHref, lang)}
                          className="inline-flex items-center gap-2.5 px-7 py-4 text-[14px] font-semibold tracking-wider text-white transition-all hover:brightness-110"
                          style={{ backgroundColor: tokens.primary }}
                        >
                          <span>{block.primaryLabel}</span>
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      )}
                      {block.secondaryLabel && available(block.secondaryHref) && (
                        <Link
                          href={resolveSiteHref(site.slug, block.secondaryHref, lang)}
                          className="inline-flex items-center gap-2.5 border border-white/40 bg-white/10 px-7 py-4 text-[14px] font-semibold tracking-wider text-white backdrop-blur-sm transition-colors hover:border-white hover:bg-white/20"
                        >
                          <span>{block.secondaryLabel}</span>
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )
          }

          case 'globalFootprint':
            if (!moduleEnabled(site,'footprint')) return null
            return (
              <GlobalFootprintMap
                key={key}
                block={block}
                theme={site.theme}
                lang={lang}
              />
            )

          case 'embeddedForm': {
            if (index !== formIndex || !intake || !moduleEnabled(site,'customForms')) return null
            if (intake.form && (block.form?.id ?? block.form) !== intake.form.id) return null
            return (
              <section
                key={key}
                className="w-full py-20 lg:py-24 border-b"
                style={{
                  backgroundColor: isDarkTheme ? tokens.surfaceDark : tokens.surfaceLightAlt,
                  borderColor: isDarkTheme ? tokens.borderDark : tokens.borderLight,
                }}
              >
                <div className="mx-auto max-w-[1080px] px-6 lg:px-10">
                  <EmbeddedCustomForm
                    intake={intake}
                    siteSlug={site.slug}
                    theme={site.theme}
                    lang={lang}
                    eyebrow={block.eyebrow}
                    heading={block.heading}
                  />
                </div>
              </section>
            )
          }

          default:
            return null
        }
      })}
    </>
  )
}
