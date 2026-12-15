'use client'

import React, { useEffect, useRef, useState } from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { resolveMotion, type MotionConfig } from '../../../lib/motion/options'
import { lookupEffect, type Effect } from '../../../lib/motion/registry'

type Controls = { pause(): void; play(): void; seek(fraction: number): void }
type State = 'still' | 'playing' | 'paused' | 'ended'

/** Static decoration stays visible until the chosen module has drawn a real frame.
 * Never wrap, fade, translate or obscure the article, links, labels or data table. */
export function MotionStage({ motion, lang }: { motion?: MotionConfig | null; lang: Locale }) {
  const resolved = resolveMotion(motion).motion
  if (!resolved) return null
  const { key, version, periodMs, intensity, mobile } = resolved
  return <Stage key={[key, version, periodMs, intensity, mobile].join(':')} motion={resolved} lang={lang} />
}

function Stage({ motion, lang }: { motion: MotionConfig; lang: Locale }) {
  const { key, version, periodMs, intensity, mobile } = motion
  const definition = lookupEffect(key, version)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const controls = useRef<Controls | null>(null)
  const slider = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<State>('still')
  const en = lang === 'en'

  useEffect(() => {
    const element = canvasRef.current
    if (!element || !definition || typeof IntersectionObserver === 'undefined' ||
      typeof ResizeObserver === 'undefined' || !window.matchMedia) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const small = window.matchMedia('(max-width: 767px)')
    let dead = false, inView = false, manual = false, ended = false, failed = false
    let elapsed = 0, last = 0, animation = 0, timeout = 0, generation = 0
    let effect: Effect | undefined
    let ctx: CanvasRenderingContext2D | null = null
    let width = 0, height = 0, scale = 1, ink = '', accent = ''
    const permitted = () => !dead && !failed && !reduced.matches &&
      !(small.matches && mobile === 'off') && definition.devices.includes(small.matches ? 'mobile' : 'desktop')
    const visible = () => permitted() && inView && !document.hidden
    function stop() {
      if (animation) cancelAnimationFrame(animation)
      animation = 0
      last = 0
    }
    function release() {
      generation++
      stop()
      window.clearTimeout(timeout)
      timeout = 0
      controls.current = null
      effect?.dispose()
      effect = undefined
      ctx = null
      if (!dead) setState('still')
    }
    function fallback() {
      failed = true
      release()
    }
    function resize() {
      if (!ctx || !element) return
      const box = element.getBoundingClientRect()
      width = box.width
      height = box.height
      if (width <= 0 || height <= 0) return
      scale = Math.min(window.devicePixelRatio || 1, small.matches ? 1.5 : 2, 3200 / width)
      element.width = Math.round(width * scale)
      element.height = Math.round(height * scale)
      const css = getComputedStyle(element)
      ink = css.getPropertyValue('--hy-ink').trim() || css.color
      accent = css.getPropertyValue('--hy-accent').trim() || ink
    }
    function paint() {
      if (!ctx || !effect || !width || !height) return
      try {
        ctx.save()
        ctx.setTransform(scale, 0, 0, scale, 0, 0)
        ctx.clearRect(0, 0, width, height)
        effect.paint({
          canvas: ctx, width, height, frame: elapsed / periodMs, ink, accent,
          intensity: small.matches && mobile === 'reduce' ? intensity * .4 : intensity,
        })
        ctx.restore()
        if (slider.current) slider.current.value = String(Math.round(elapsed / periodMs * 100))
      } catch { fallback() }
    }
    function tick(now: number) {
      animation = 0
      if (!effect || !visible() || manual || ended) return
      if (last) elapsed += Math.min(100, now - last)
      last = now
      if (elapsed >= periodMs) {
        if (definition?.loops) elapsed %= periodMs
        else { elapsed = periodMs; ended = true; setState('ended') }
      }
      paint()
      if (!ended && !failed) animation = requestAnimationFrame(tick)
    }
    function sync() {
      if (!permitted()) { release(); return }
      if (!visible()) {
        stop()
        if (!effect && timeout) release()
        else if (effect && !ended) setState('paused')
        return
      }
      if (!effect) {
        if (timeout || !definition) return
        const ticket = ++generation
        timeout = window.setTimeout(fallback, 2000)
        definition.load().then(create => {
          if (dead || ticket !== generation || !element) return
          if (!visible()) { release(); return }
          ctx = element.getContext('2d')
          if (!ctx) { fallback(); return }
          effect = create()
          resize()
          paint()
          if (failed) return
          window.clearTimeout(timeout)
          timeout = 0
          controls.current = {
            play: () => {
              if (ended || elapsed >= periodMs) elapsed = 0
              manual = false; ended = false; sync()
            },
            pause: () => { manual = true; sync() },
            seek: value => {
              manual = true
              elapsed = periodMs * Math.max(0, Math.min(value, 1))
              ended = elapsed >= periodMs
              sync()
            },
          }
          sync()
        }).catch(() => { if (!dead && ticket === generation) fallback() })
        return
      }
      if (manual || ended) {
        stop()
        paint()
        if (!failed) setState(ended ? 'ended' : 'paused')
      } else if (!animation) {
        setState('playing')
        animation = requestAnimationFrame(tick)
      }
    }
    const watch = new IntersectionObserver(entries => {
      inView = entries.at(-1)?.isIntersecting === true
      sync()
    })
    const sizing = new ResizeObserver(() => {
      if (visible() && effect) { resize(); paint() }
    })
    const changed = () => {
      if (effect && permitted()) { resize(); paint() }
      sync()
    }
    watch.observe(element)
    sizing.observe(element)
    document.addEventListener('visibilitychange', sync)
    reduced.addEventListener('change', changed)
    small.addEventListener('change', changed)
    element.addEventListener('contextlost', fallback)
    return () => {
      dead = true
      watch.disconnect()
      sizing.disconnect()
      document.removeEventListener('visibilitychange', sync)
      reduced.removeEventListener('change', changed)
      small.removeEventListener('change', changed)
      element.removeEventListener('contextlost', fallback)
      release()
    }
  }, [definition, intensity, mobile, periodMs])

  if (!definition) return null
  const playing = state === 'playing'
  return <div className="hyp-motion" data-art={definition.surface} data-playback={state}>
    <div className="hyp-motion-plane" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
    {state !== 'still' && <div className="hyp-motion-bar">
      <button type="button" onClick={() => playing ? controls.current?.pause() : controls.current?.play()}>
        {playing ? (en ? 'Pause' : '暂停') : state === 'ended' ? (en ? 'Replay' : '重播') : (en ? 'Play' : '播放')}
      </button>
      <input ref={slider} type="range" min="0" max="100" defaultValue="0"
        aria-label={en ? 'Animation position' : '动效进度'}
        onChange={event => controls.current?.seek(event.currentTarget.valueAsNumber / 100)} />
    </div>}
  </div>
}
