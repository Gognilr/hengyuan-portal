/** Shared by the server-side planner, inspector and renderer. No effect is imported here. */
export const motionOptions = {
  reveal: { version: 1, label: '产业展开', duration: 420, loops: false, surface: 'index', devices: ['desktop', 'mobile'] },
  strata: { version: 1, label: '材料分层', duration: 880, loops: false, surface: 'section', devices: ['desktop', 'mobile'] },
  ribbon: { version: 1, label: '曲面光影', duration: 12000, loops: true, surface: 'cover', devices: ['desktop', 'mobile'] },
} as const

export type MotionKey = keyof typeof motionOptions
const pictureEffects = Object.keys(motionOptions) as MotionKey[]

/** D08 is scoped to a single approved surface. A dual-location composition
 * has its own static artwork, never a stand-in from the comparison gallery. */
export function availableEffects(type: unknown, variant: unknown, source?: unknown): readonly MotionKey[] {
  switch (type) {
    case 'intro': return variant === 'text' || variant === 'split' ? pictureEffects : []
    case 'mediaFigure': return variant === 'wide' || variant === 'portrait' ? pictureEffects : []
    case 'contentList': return source === 'products' ? ['reveal', 'strata'] : ['reveal']
    case 'richText': return ['reveal']
    default: return []
  }
}

export interface MotionConfig {
  key: MotionKey
  version: 1
  intensity: number
  periodMs: number
  mobile: 'inherit' | 'reduce' | 'off'
}
export type MotionResult =
  | { motion: MotionConfig; issue?: never }
  | { motion: null; issue?: 'key' | 'version' | 'periodMs' | 'mobile' | 'intensity' }

/** SitePlan accepts a key. Native records are versioned. Never run arbitrary effect code from a document. */
export function resolveMotion(raw: unknown): MotionResult {
  if (raw == null || raw === 'off') return { motion: null }
  if (typeof raw !== 'string' && (typeof raw !== 'object' || Array.isArray(raw))) return { motion:null, issue:'key' }
  const fields: Record<string, unknown> = typeof raw === 'string'
    ? { key: raw, version: 1 }
    : raw as Record<string, unknown>
  const { key, version } = fields
  if (key == null && Object.values(fields).every(v => v == null)) return { motion: null }
  if (typeof key !== 'string' || key !== 'off' && !Object.hasOwn(motionOptions, key)) return { motion: null, issue: 'key' }
  if (version !== 1 && !(key === 'off' && version == null)) return { motion: null, issue: 'version' }
  const intensity = fields.intensity ?? 1
  if (typeof intensity !== 'number' || !Number.isFinite(intensity) || intensity < 0 || intensity > 1) {
    return { motion: null, issue: 'intensity' }
  }
  const mobile = fields.mobile ?? 'reduce'
  if (mobile !== 'inherit' && mobile !== 'reduce' && mobile !== 'off') return { motion: null, issue: 'mobile' }
  if (key === 'off') return fields.periodMs == null ? { motion:null } : { motion:null, issue:'periodMs' }
  const entry = motionOptions[key as MotionKey]
  const periodMs = entry.loops ? (fields.periodMs ?? entry.duration) : entry.duration
  if (typeof periodMs !== 'number' || !Number.isInteger(periodMs) || periodMs < 500 && entry.loops || periodMs > 30000) {
    return { motion: null, issue: 'periodMs' }
  }
  return intensity === 0 ? { motion: null }
    : { motion: { key: key as MotionKey, version:entry.version, intensity, periodMs, mobile } }
}

/** Stored non-looping effects have fixed durations. The runtime receives a
 * normalized MotionConfig with a duration even for those effects. */
export function resolveBlockMotion(raw: unknown, type: unknown, variant: unknown, source?: unknown): MotionResult {
  const result = resolveMotion(raw)
  if (result.issue || raw == null) return result
  const { key, periodMs } = typeof raw === 'string' ? { key:raw, periodMs:undefined } : raw as Record<string,unknown>
  if (key == null || key === 'off') return result
  if (key !== 'ribbon' && periodMs != null) return { motion:null, issue:'periodMs' }
  if (!availableEffects(type, variant, source).some(value => value === key)) return { motion:null, issue:'key' }
  return result
}
