'use client'

import React, { useMemo, useRef } from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { resolveMotion, type MotionConfig } from '../../../lib/motion/options'
import { lookupEffect, type MotionDefinition } from '../../../lib/motion/registry'
import type { MotionSource } from '../../../lib/motion/playback'
import { useMotion, type MotionEditor } from './useMotion'

export type { MotionControls, MotionState } from '../../../lib/motion/playback'
export type { MotionEditor } from './useMotion'

/** A material directory has no default selection. Follow its existing links,
 * without intercepting navigation or moving focus into the drawing. */
function followMaterial(element: HTMLElement, select: () => void) {
  const list = element.closest('section[data-block-key]')?.querySelector<HTMLElement>('.hyp-index')
  if (!list) return
  let current: Element | undefined
  function choose(event: Event) {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (!link || link === current || link.getAttribute('aria-disabled') === 'true') return
    current = link
    select()
  }
  list.addEventListener('focusin', choose)
  list.addEventListener('pointerdown', choose)
  return () => {
    list.removeEventListener('focusin', choose)
    list.removeEventListener('pointerdown', choose)
  }
}

function effectSource(ref: React.RefObject<HTMLCanvasElement | null>, definition: MotionDefinition,
  waitForMaterial: boolean): MotionSource {
  return {
    devices: definition.devices,
    loops: definition.loops,
    onSelection: waitForMaterial ? followMaterial : undefined,
    async open(signal, fail) {
      const create = await definition.load()
      signal.throwIfAborted()
      const canvas = ref.current
      const context = canvas?.getContext('2d')
      if (!canvas || !context) throw new Error('Canvas unavailable')
      canvas.addEventListener('contextlost', fail, { signal })
      const effect = create()
      let width = 0, height = 0, scale = 1, ink = '', accent = ''
      return {
        resize(size) {
          width = size.width
          height = size.height
          scale = size.scale
          const w = Math.max(1, Math.round(width * scale))
          const h = Math.max(1, Math.round(height * scale))
          if (canvas.width !== w) canvas.width = w
          if (canvas.height !== h) canvas.height = h
          const css = getComputedStyle(canvas)
          ink = css.getPropertyValue('--hy-ink').trim() || css.color
          accent = css.getPropertyValue('--hy-accent').trim() || ink
        },
        draw(frame, intensity) {
          context.save()
          try {
            context.setTransform(scale, 0, 0, scale, 0, 0)
            context.clearRect(0, 0, width, height)
            effect.paint({ canvas: context, width, height, frame, ink, accent, intensity })
            return !context.isContextLost?.()
          } finally { context.restore() }
        },
        dispose() {
          try { effect.dispose() } finally { canvas.width = canvas.height = 0 }
        },
      }
    },
  }
}

/** The article, labels, links and data table are always rendered independently. */
export function MotionStage({ motion, lang, editor, materialIndex }: {
  motion?: MotionConfig | null; lang: Locale; editor?: MotionEditor; materialIndex?: boolean
}) {
  const resolved = resolveMotion(motion).motion
  const definition = resolved && lookupEffect(resolved.key, resolved.version)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const waitForMaterial = !!materialIndex && resolved?.key === 'strata'
  const source = useMemo(() => definition ? effectSource(canvasRef, definition, waitForMaterial) : null,
    [definition,waitForMaterial])
  const { state, bar } = useMotion(canvasRef, source, resolved ?? { periodMs: 0, intensity: 0, mobile: 'off' }, lang, editor)
  if (!resolved || !definition) return null
  return <div key={resolved.key} className="hyp-motion" data-art={definition.surface} data-playback={state}>
    <div className="hyp-motion-plane" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
    {bar}
  </div>
}
