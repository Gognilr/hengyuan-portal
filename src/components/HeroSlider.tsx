'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { getThemeTokens, resolveMediaUrl, resolveSiteHref } from '@/lib/themes'
import type { LocaleCode } from '@/lib/format'
import s from './Editorial.module.css'

interface Slide {
  id?: string | null
  image?: unknown
  imageUrl?: string | null
  title?: string | null
  subtitle?: string | null
  eyebrow?: string | null
  highlightTag?: string | null
  primaryCtaLabel?: string | null
  primaryCtaHref?: string | null
  secondaryCtaLabel?: string | null
  secondaryCtaHref?: string | null
}

interface HeroSliderProps {
  slides: Slide[]
  siteSlug: string
  theme: string
  lang: LocaleCode
}

export function HeroSlider({ slides, siteSlug, theme, lang }: HeroSliderProps) {
  const tokens = getThemeTokens(theme)
  const [active, setActive] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [hovered, setHovered] = useState(false)
  const count = slides.length
  const en = lang === 'en'

  useEffect(() => {
    if (count <= 1) return
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const stop = () => setPlaying(false)
    if (!media.matches && !document.hidden) setPlaying(true)
    media.addEventListener('change', stop)
    document.addEventListener('visibilitychange', stop)
    return () => {
      media.removeEventListener('change', stop)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [count])

  useEffect(() => {
    if (count <= 1 || !playing || hovered) return
    const timer = window.setInterval(() => setActive(i => (i + 1) % count), 7000)
    return () => window.clearInterval(timer)
  }, [count, playing, hovered])

  if (count === 0) return null
  const index = active % count
  const current = slides[index]
  // Keep a short Chinese legal suffix or parenthesized place together when it fits.
  // Explicit editorial line breaks always take precedence.
  const company = !en && current.title?.match(/^([^\n（）]{3,9})((?:（[^（）\n]+）)?(?:股份有限公司|有限责任公司|有限公司))$/)
  const show = (i: number) => { setPlaying(false); setActive((count + i) % count) }
  const href = (path?: string | null) => resolveSiteHref(siteSlug, path, lang)

  return (
    <section className={s.hero} data-theme={tokens.key}
      aria-label={en ? 'Highlights' : '重点推荐'}
      onFocusCapture={event => {
        // Moving to a slide link stops rotation. The pause button must still be clickable.
        if (!(event.target as HTMLElement).hasAttribute('data-rotation')) setPlaying(false)
      }}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className={s.stage}>
        <div className={s.copy} aria-live={playing ? 'off' : 'polite'}>
          {current.eyebrow && <div className={s.eyebrow}>{current.eyebrow}</div>}
          <h1>{company ? <>{company[1]}<span>{company[2]}</span></> : current.title}</h1>
          {current.subtitle && <p>{current.subtitle}</p>}
          <div className={s.actions}>
            {current.primaryCtaLabel && (
              <Link href={href(current.primaryCtaHref)}>
                {current.primaryCtaLabel}<ArrowRight size={18} />
              </Link>
            )}
            {current.secondaryCtaLabel && (
              <Link href={href(current.secondaryCtaHref)}>{current.secondaryCtaLabel}</Link>
            )}
          </div>
        </div>
        <div className={s.photo}>
          <img key={index} fetchPriority="high" src={resolveMediaUrl(current.image, current.imageUrl)} alt="" />
        </div>
      </div>
      {count > 1 && (
        <div className={s.controls}>
          <button type="button" data-rotation="" onClick={() => setPlaying(v => !v)}
            aria-label={playing ? (en ? 'Pause slides' : '暂停轮播') : (en ? 'Play slides' : '播放轮播')}>
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <div className={s.tabs}>
            {slides.map((slide, i) => (
              <button type="button" key={slide.id || i} aria-pressed={i === index} onClick={() => show(i)}>
                {String(i + 1).padStart(2, '0')} {slide.highlightTag}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => show(index - 1)} aria-label={en ? 'Previous slide' : '上一页'}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" onClick={() => show(index + 1)} aria-label={en ? 'Next slide' : '下一页'}>
            <ChevronRight size={18} />
          </button>
        </div>
      )}
    </section>
  )
}
