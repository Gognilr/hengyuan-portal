import { hasAsciiControl } from '../ascii-controls'
import type { PublicFootage } from '../builder/footage-contract'
import type { SceneKind } from '../design/scene-posters'
import type { Locale } from '../design/public-model'
import type { MotionConfig } from './options'

export type ScenePlayback =
  | { mode: 'still' }
  | {
      mode: 'prerendered'
      siteId: number
      pageId: number
      footage: Pick<PublicFootage, 'id' | 'video'>
      mobile?: 'inherit' | 'off'
    }
  | { mode: 'realtime'; version: number; mobile?: MotionConfig['mobile'] }

/** Code-only registration. A page selects a version, never a path, shader or callback.
 * The supplied local module owns its buffers/textures, the host owns the context and clock. */
export type SceneAdapter = Readonly<{
  scene: SceneKind
  screen: string
  version: number
  loops: boolean
  periodMs: number
  devices: readonly ('desktop' | 'mobile')[]
  load(): Promise<{
    mount(gl: WebGL2RenderingContext, signal: AbortSignal): Promise<{
      draw(fraction: number, intensity: number): boolean
      dispose(): void
    }>
  }>
}>

export function stillOnly(screen: string) {
  return /^(?:GD0[12]|CD4[4-7]|RD8[4-7])$/.test(screen)
}

const positiveId = (id: number) => Number.isSafeInteger(id) && id > 0

/** Input must be the page's publishedFootage projection. The existing range route
 * checks publication and usage rights again for each request. */
export function sceneClip(playback: ScenePlayback | undefined, lang: Locale) {
  if (playback?.mode !== 'prerendered') return
  const { footage, siteId, pageId } = playback
  if (!positiveId(siteId) || !positiveId(pageId) || !footage || !positiveId(footage.id) ||
      typeof footage.video !== 'string' || hasAsciiControl(footage.video) || lang !== 'zh' && lang !== 'en') return
  const parts = /^\/api\/footage\/([1-9]\d*)\/(zh|en)\/([1-9]\d*)\/([1-9]\d*)\/([1-9]\d*)\/video$/.exec(footage.video)
  if (parts && parts[1] === String(siteId) && parts[2] === lang && parts[3] === String(pageId) &&
      parts[4] === String(footage.id) && positiveId(Number(parts[5]))) return parts[0]
}
