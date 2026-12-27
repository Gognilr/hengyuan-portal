'use client'

import React, { useEffect, useRef, useState } from 'react'
import type { Locale } from '../../../lib/design/public-model'
import type { MotionConfig } from '../../../lib/motion/options'
import {
  attachPlayback, type MotionControls, type MotionSource, type MotionState, type MotionViewport, type Playback,
} from '../../../lib/motion/playback'

export type MotionEditor = Required<MotionViewport> & {
  controls: React.RefObject<MotionControls | null>
  onFrame(fraction: number, state: MotionState): void
}

/** Only replacing the registered source starts a fresh clock. Editing the current
 * block, changing the preview width or switching speed keeps a paused frame. */
export function useMotion(
  target: React.RefObject<HTMLElement | null>, source: MotionSource | null,
  { periodMs, intensity, mobile }: Pick<MotionConfig, 'periodMs' | 'intensity' | 'mobile'>,
  lang: Locale, editor?: MotionEditor,
) {
  const playback = useRef<Playback | undefined>(undefined)
  const slider = useRef<HTMLInputElement>(null)
  const report = useRef(editor?.onFrame)
  const [display, setDisplay] = useState<{ source: MotionSource; state: MotionState; percent: number }>()
  const state = display && display.source === source ? display.state : 'still'
  const { width, fallback, speed, controls } = editor ?? {}
  useEffect(() => { report.current = editor?.onFrame }, [editor?.onFrame])
  useEffect(() => {
    let previous: MotionState = 'still'
    setDisplay(undefined)
    report.current?.(0, 'still')
    if (!target.current || !source) return
    const current = attachPlayback(target.current, source, (fraction, next) => {
      const percent = Math.round(fraction * 100)
      if (next !== previous) {
        previous = next
        setDisplay({ source, state: next, percent })
      }
      if (slider.current) slider.current.value = String(percent)
      report.current?.(fraction, next)
    })
    playback.current = current
    return () => {
      playback.current = undefined
      current?.dispose()
    }
  }, [target, source])
  useEffect(() => {
    playback.current?.update({ periodMs, intensity, mobile, width, fallback, speed })
  }, [source, periodMs, intensity, mobile, width, fallback, speed])
  useEffect(() => {
    if (!controls) return
    const current = playback.current
    controls.current = current ? { play: current.play, pause: current.pause, seek: current.seek } : null
    return () => { controls.current = null }
  }, [source, controls])

  const en = lang === 'en'
  const playing = state === 'playing'
  const bar = !editor && state !== 'still' && <div className="hyp-motion-bar">
    <button type="button" onClick={() => playing ? playback.current?.pause() : playback.current?.play()}>
      {playing ? (en ? 'Pause' : '暂停') : state === 'ended' ? (en ? 'Replay' : '重播') : (en ? 'Play' : '播放')}
    </button>
    <input ref={slider} type="range" min="0" max="100" defaultValue={display?.percent ?? 0}
      aria-label={en ? 'Animation position' : '动效进度'}
      onChange={event => playback.current?.seek(event.currentTarget.valueAsNumber / 100)} />
  </div>
  return { state, bar }
}
