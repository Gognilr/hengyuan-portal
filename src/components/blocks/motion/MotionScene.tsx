'use client'

import React, { useMemo, useRef } from 'react'
import type { ImageView, Locale } from '../../../lib/design/public-model'
import { scenePoster, type SceneKind } from '../../../lib/design/scene-posters'
import type { MotionConfig } from '../../../lib/motion/options'
import type { MotionSource } from '../../../lib/motion/playback'
import { sceneClip, stillOnly, type SceneAdapter, type ScenePlayback } from '../../../lib/motion/scenes'
import { useMotion } from './useMotion'
import css from './MotionScene.module.css'

export type { SceneAdapter, ScenePlayback } from '../../../lib/motion/scenes'

type SceneProps = {
  lang: Locale
  scene: SceneKind
  screen: string
  className?: string
  playback?: ScenePlayback
  /** The actual text and destinations remain in normal document flow, outside the drawing. */
  children: React.ReactNode
}

function Still({ poster, phone }: { poster: ImageView; phone?: ImageView }) {
  return <picture>
    {phone && phone.src !== poster.src && <source media="(max-width: 767px)" srcSet={phone.src}
      width={phone.width} height={phone.height} />}
    <img src={poster.src} alt={poster.alt} width={poster.width} height={poster.height} />
  </picture>
}

function SceneFrame({ poster, phone, clip, adapter, mobile, lang, className, screen }: {
  poster: ImageView
  phone?: ImageView
  clip?: string
  adapter?: SceneAdapter
  mobile: MotionConfig['mobile']
} & Pick<SceneProps, 'lang' | 'className' | 'screen'>) {
  const surface = useRef<HTMLDivElement>(null)
  const source = useMemo<MotionSource | null>(() => {
    if (clip) return {
      devices: ['desktop', 'mobile'], loops: false,
      async open(signal, fail) {
        const { openVideo } = await import('../../../lib/motion/scene-video')
        signal.throwIfAborted()
        return openVideo(surface.current!, clip, signal, fail)
      },
    }
    if (adapter) return {
      devices: adapter.devices, loops: adapter.loops,
      async open(signal, fail) {
        const { openWebGL } = await import('../../../lib/motion/scene-webgl')
        signal.throwIfAborted()
        return openWebGL(surface.current!, adapter, signal, fail)
      },
    }
    return null
  }, [clip, adapter])
  const { state, bar } = useMotion(surface, source, {
    periodMs: adapter?.periodMs ?? 0, intensity: 1, mobile,
  }, lang)
  const media = state === 'still' ? 'still' : clip ? 'prerendered' : 'realtime'
  // CD45 is a single split composition from two source images. It has no clock.
  const inset = screen === 'CD45' ? scenePoster('material','CD44',lang) : undefined
  return <>
    <div className={className ? css.frame + ' ' + className : css.frame}
      data-screen={screen} data-media={media} data-playback={state}>
      <Still poster={poster} phone={phone} />
      {inset && <div className={css.split}>
        <Still poster={inset} phone={scenePoster('material','CD44',lang,'phone')} />
      </div>}
      {source && <div className={css.surface} ref={surface} aria-hidden="true" />}
    </div>
    {bar}
  </>
}

/** Only local client code may register a model loader. Never accept an adapter
 * in page data. Without its matching poster a scene cannot request any media. */
export function createMotionScene(adapters: readonly SceneAdapter[]) {
  return function RegisteredScene({ scene, screen, className, playback, lang, children }: SceneProps) {
    const poster = scenePoster(scene, screen, lang)
    if (!poster) return <>{children}</>
    const request = stillOnly(screen) ? undefined : playback
    const adapter = request?.mode === 'realtime' && Number.isSafeInteger(request.version) && request.version > 0
      ? adapters.find(item => item.scene === scene && item.screen === screen &&
          item.version === request.version && Number.isFinite(item.periodMs) && item.periodMs > 0)
      : undefined
    const clip = sceneClip(request, lang)
    const mobile = request?.mode !== 'still' && request?.mobile === 'inherit' ? 'inherit'
      : request?.mode === 'realtime' && request.mobile === 'reduce' ? 'reduce' : 'off'
    return <>
      <SceneFrame key={[scene, screen, lang, clip, adapter?.version].join(':')} poster={poster} screen={screen}
        phone={scenePoster(scene, screen, lang, 'phone')} lang={lang} className={className}
        clip={clip} adapter={adapter} mobile={mobile} />
      {children}
    </>
  }
}

// The D stills and storyboards do not contain a playable model.
export const MotionScene = createMotionScene([])
