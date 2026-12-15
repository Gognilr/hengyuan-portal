import { motionOptions } from './options'

export type Surface = 'index' | 'section' | 'cover'
export type MotionPaint = {
  /** CSS-pixel coordinate space. The stage owns scaling, clearing and all scheduling. */
  canvas: CanvasRenderingContext2D
  width: number
  height: number
  frame: number
  intensity: number
  ink: string
  accent: string
}

export interface Effect {
  paint: (state: MotionPaint) => void
  dispose: () => void
}
export interface MotionDefinition {
  version: number
  duration: number
  loops: boolean
  label: string
  surface: Surface
  devices: readonly ('desktop' | 'mobile')[]
  load: () => Promise<() => Effect>
}

// Registrations are local trusted code, never document-specified URLs or executable expressions.
export const motionRegistry = {
  reveal: { ...motionOptions.reveal, load: () => import('./reveal').then(m => m.mount) },
  strata: { ...motionOptions.strata, load: () => import('./strata').then(m => m.mount) },
  ribbon: { ...motionOptions.ribbon, load: () => import('./ribbon').then(m => m.mount) },
} satisfies Record<keyof typeof motionOptions, MotionDefinition>

export function lookupEffect(
  key: string, version: number, registrations: Readonly<Record<string, MotionDefinition>> = motionRegistry,
) {
  if (!Object.hasOwn(registrations, key)) return undefined
  const entry = registrations[key]
  return entry.version === version ? entry : undefined
}
