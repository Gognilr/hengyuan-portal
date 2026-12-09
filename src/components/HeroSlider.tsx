'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { getThemeTokens, resolveMediaUrl, resolveSiteHref } from '@/lib/themes'
import type { LocaleCode } from '@/lib/format'

interface HeroSliderProps {
  slides: any[]
  siteSlug: string
  theme: string
  lang: LocaleCode
}

export function HeroSlider({ slides, siteSlug, theme, lang }: HeroSliderProps) {
  const tokens = getThemeTokens(theme)
  const [active, setActive] = useState(0)
  const count = slides?.length || 0

  useEffect(() => {
    if (count <= 1) return
    const timer = setInterval(() => {
      setActive((prev) => (prev + 1) % count)
    }, 7000)
    return () => clearInterval(timer)
  }, [count])

  if (count === 0) return null

  const current = slides[active] || slides[0]
  const titleLines = String(current.title || '').split('\n')

  return (
    <section className="relative h-screen min-h-[680px] max-h-[1040px] w-full overflow-hidden bg-[#080D17] text-white">
      {/* 全幅摄影背景层 */}
      {slides.map((slide, idx) => {
        const bgSrc = resolveMediaUrl(slide.image, slide.imageUrl)
        const isCurrent = idx === active
        return (
          <div
            key={slide.id || idx}
            className={`absolute inset-0 transition-opacity duration-1000 ${
              isCurrent ? 'opacity-100 z-0' : 'opacity-0 pointer-events-none z-0'
            }`}
          >
            <img
              src={bgSrc}
              alt={slide.title || 'Hero visual'}
              className={`h-full w-full object-cover object-center ${
                isCurrent ? 'animate-hero-zoom' : ''
              }`}
            />
            {/* 大厂画报式左侧阅读渐变遮罩（绝不发灰脏乱） */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  theme === 'industrial-blue-dark'
                    ? 'linear-gradient(96deg, rgba(8,13,23,0.92) 0%, rgba(8,13,23,0.68) 46%, rgba(8,13,23,0.22) 100%)'
                    : theme === 'enterprise-navy'
                      ? 'linear-gradient(96deg, rgba(7,30,61,0.88) 0%, rgba(11,45,91,0.58) 48%, rgba(11,45,91,0.16) 100%)'
                      : 'linear-gradient(96deg, rgba(15,23,42,0.86) 0%, rgba(15,23,42,0.54) 50%, rgba(15,23,42,0.16) 100%)',
              }}
            />
            <div
              className="absolute inset-x-0 bottom-0 h-44"
              style={{
                background:
                  'linear-gradient(180deg, rgba(8,13,23,0) 0%, rgba(8,13,23,0.72) 100%)',
              }}
            />
          </div>
        )
      })}

      {/* 精密顶部/左侧工程装饰线 */}
      <div className="pointer-events-none absolute inset-y-0 left-6 lg:left-10 z-10 hidden xl:block w-px bg-white/12" />

      {/* 主文案区（严格左对齐工业大厂排版） */}
      <div className="relative z-20 mx-auto flex h-full max-w-[1440px] flex-col justify-between px-6 pt-32 pb-12 lg:px-10 lg:pt-40 lg:pb-14">
        <div className="max-w-4xl my-auto">
          {/* 眉标 + 右侧编号 */}
          <div className="flex flex-wrap items-center gap-4 mb-6">
            <span
              className="inline-block h-[2px] w-10"
              style={{ backgroundColor: tokens.accent }}
            />
            <span className="text-[12px] font-semibold uppercase tracking-[0.22em] text-white/85">
              {current.eyebrow}
            </span>
          </div>

          {/* 52-56px 宏大中文主标题，两行均衡无孤字换行 */}
          <h1 className="text-[36px] sm:text-[46px] lg:text-[52px] xl:text-[56px] font-bold leading-[1.18] tracking-[-0.015em] text-white">
            {titleLines.map((line, i) => (
              <span key={i} className="block">
                {line}
              </span>
            ))}
          </h1>

          {/* 副标题说明 */}
          {current.subtitle && (
            <p className="mt-6 max-w-2xl text-[16px] lg:text-[17px] leading-[1.75] text-slate-200/90 font-normal">
              {current.subtitle}
            </p>
          )}

          {/* 主次行动按钮 */}
          <div className="mt-10 flex flex-wrap items-center gap-4">
            {current.primaryCtaLabel && (
              <Link
                href={resolveSiteHref(siteSlug, current.primaryCtaHref, lang)}
                className="group inline-flex items-center gap-3 px-7 py-4 text-[14px] font-semibold tracking-wider text-white transition-all duration-200 hover:brightness-110"
                style={{ backgroundColor: tokens.primary }}
              >
                <span>{current.primaryCtaLabel}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </Link>
            )}
            {current.secondaryCtaLabel && (
              <Link
                href={resolveSiteHref(siteSlug, current.secondaryCtaHref, lang)}
                className="inline-flex items-center gap-2.5 border border-white/40 bg-white/8 px-7 py-4 text-[14px] font-semibold tracking-wider text-white backdrop-blur-sm transition-colors hover:border-white hover:bg-white/15"
              >
                <span>{current.secondaryCtaLabel}</span>
              </Link>
            )}
          </div>
        </div>

        {/* 底部全幅切换指示器与轮播控制条 */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 border-t border-white/15 pt-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-8 flex-1 max-w-3xl">
            {slides.map((slide, idx) => {
              const isCurrent = idx === active
              return (
                <button
                  key={slide.id || idx}
                  type="button"
                  onClick={() => setActive(idx)}
                  className="group text-left transition-opacity"
                >
                  <div className="h-[2px] w-full bg-white/20 overflow-hidden mb-2.5">
                    <div
                      className="h-full transition-all duration-500"
                      style={{
                        width: isCurrent ? '100%' : '0%',
                        backgroundColor: isCurrent ? tokens.accent : 'transparent',
                      }}
                    />
                  </div>
                  <div
                    className={`text-[11px] font-semibold uppercase tracking-[0.16em] tabular-nums transition-colors ${
                      isCurrent ? 'text-white' : 'text-white/50 group-hover:text-white/80'
                    }`}
                  >
                    {slide.highlightTag || `0${idx + 1}`}
                  </div>
                </button>
              )
            })}
          </div>

          {count > 1 && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="mr-3 text-xs font-mono tracking-widest text-white/70 tabular-nums">
                {String(active + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => setActive((prev) => (prev - 1 + count) % count)}
                aria-label="Previous slide"
                className="flex h-10 w-10 items-center justify-center border border-white/25 bg-black/25 text-white transition-colors hover:border-white hover:bg-white/15"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setActive((prev) => (prev + 1) % count)}
                aria-label="Next slide"
                className="flex h-10 w-10 items-center justify-center border border-white/25 bg-black/25 text-white transition-colors hover:border-white hover:bg-white/15"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
