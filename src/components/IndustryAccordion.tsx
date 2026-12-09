'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { getThemeTokens, resolveMediaUrl, resolveSiteHref } from '@/lib/themes'
import type { LocaleCode } from '@/lib/format'

interface IndustryAccordionProps {
  block: any
  siteSlug: string
  theme: string
  lang: LocaleCode
}

export function IndustryAccordion({ block, siteSlug, theme, lang }: IndustryAccordionProps) {
  const tokens = getThemeTokens(theme)
  const items: any[] = Array.isArray(block.items) ? block.items : []
  const [activeIdx, setActiveIdx] = useState(0)

  if (items.length === 0) return null

  return (
    <section
      className="w-full py-24 lg:py-28"
      style={{
        backgroundColor: tokens.surfaceDark,
        color: '#FFFFFF',
      }}
    >
      {/* 标题头 */}
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10 mb-14">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            {block.eyebrow && (
              <div className="flex items-center gap-3 mb-4">
                <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
                <span className="text-[12px] font-semibold uppercase tracking-[0.2em] text-slate-300">
                  {block.eyebrow}
                </span>
              </div>
            )}
            <h2 className="text-[32px] lg:text-[42px] font-bold leading-[1.2] tracking-tight text-white">
              {block.heading}
            </h2>
          </div>
          {block.description && (
            <p className="max-w-xl text-[15px] leading-[1.75] text-slate-300/90">
              {block.description}
            </p>
          )}
        </div>
      </div>

      {/* 全幅横向交互手风琴（桌面端悬停/点击展开大图，移动端顺滑切换） */}
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
        <div className="flex flex-col lg:flex-row h-auto lg:h-[540px] border border-white/15 overflow-hidden">
          {items.map((item, idx) => {
            const isActive = idx === activeIdx
            const imgSrc = resolveMediaUrl(item.image, item.imageUrl)

            return (
              <div
                key={item.id || idx}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => setActiveIdx(idx)}
                className={`relative cursor-pointer overflow-hidden border-b lg:border-b-0 lg:border-r border-white/15 last:border-0 transition-all duration-500 ease-out ${
                  isActive
                    ? 'min-h-[400px] lg:min-h-0 lg:flex-[3.2]'
                    : 'min-h-[92px] lg:min-h-0 lg:flex-[1]'
                }`}
              >
                {/* 背景摄影实景 */}
                <img
                  src={imgSrc}
                  alt={item.title}
                  className={`absolute inset-0 h-full w-full object-cover transition-transform duration-700 ${
                    isActive ? 'scale-105 opacity-100' : 'scale-100 opacity-45 grayscale-[30%]'
                  }`}
                />
                {/* 深色渐变护目层 */}
                <div
                  className="absolute inset-0 transition-opacity duration-500"
                  style={{
                    background: isActive
                      ? 'linear-gradient(180deg, rgba(8,13,23,0.22) 0%, rgba(8,13,23,0.68) 55%, rgba(8,13,23,0.94) 100%)'
                      : 'linear-gradient(180deg, rgba(8,13,23,0.62) 0%, rgba(8,13,23,0.88) 100%)',
                  }}
                />

                {/* 顶部编号与状态条 */}
                <div className="relative z-10 flex h-full flex-col justify-between p-6 lg:p-8">
                  <div className="flex items-center justify-between">
                    <span
                      className="font-mono text-[13px] font-bold tracking-widest tabular-nums"
                      style={{ color: isActive ? tokens.accent : 'rgba(255,255,255,0.55)' }}
                    >
                      {item.code || `0${idx + 1}`}
                    </span>
                    <span
                      className={`h-2 w-2 transition-colors ${isActive ? '' : 'bg-white/25'}`}
                      style={isActive ? { backgroundColor: tokens.accent } : undefined}
                    />
                  </div>

                  {/* 底部标题与展开内容 */}
                  <div>
                    {item.subtitle && (
                      <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-300/80 mb-2">
                        {item.subtitle}
                      </div>
                    )}
                    <h3
                      className={`font-bold text-white transition-all duration-300 ${
                        isActive ? 'text-[24px] lg:text-[28px]' : 'text-[19px] lg:text-[20px]'
                      }`}
                    >
                      {item.title}
                    </h3>

                    {isActive && (
                      <div className="mt-4 space-y-4">
                        {item.description && (
                          <p className="max-w-xl text-[15px] leading-[1.75] text-slate-200/90">
                            {item.description}
                          </p>
                        )}
                        {item.metrics && (
                          <div className="border-l-2 pl-3.5 text-[13px] font-medium text-white/90 tabular-nums" style={{ borderColor: tokens.accent }}>
                            {item.metrics}
                          </div>
                        )}
                        {item.linkLabel && (
                          <div className="pt-2">
                            <Link
                              href={resolveSiteHref(siteSlug, item.linkHref, lang)}
                              className="inline-flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold tracking-wider text-white transition-all hover:brightness-110"
                              style={{ backgroundColor: tokens.primary }}
                            >
                              <span>{item.linkLabel}</span>
                              <ArrowUpRight className="h-4 w-4" />
                            </Link>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
