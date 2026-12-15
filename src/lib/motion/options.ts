/** Shared by the server-side planner, inspector and renderer. No effect is imported here. */
export const motionOptions = {
  reveal: { version: 1, label: '产业展开', duration: 420, loops: false, surface: 'index', devices: ['desktop', 'mobile'] },
  strata: { version: 1, label: '材料分层', duration: 880, loops: false, surface: 'section', devices: ['desktop', 'mobile'] },
  ribbon: { version: 1, label: '曲面光影', duration: 12000, loops: true, surface: 'cover', devices: ['desktop', 'mobile'] },
} as const

export type MotionKey = keyof typeof motionOptions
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
  const fields: Record<string, unknown> = typeof raw === 'string'
    ? { key: raw, version: 1 }
    : typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  const { key, version } = fields
  if (key === 'off') return { motion: null }
  if (key == null && Object.values(fields).every(v => v == null)) return { motion: null }
  if (typeof key !== 'string' || !Object.hasOwn(motionOptions, key)) return { motion: null, issue: 'key' }
  if (version !== 1) return { motion: null, issue: 'version' }
  const entry = motionOptions[key as MotionKey]
  const intensity = fields.intensity ?? 1
  if (typeof intensity !== 'number' || !Number.isFinite(intensity) || intensity < 0 || intensity > 1) {
    return { motion: null, issue: 'intensity' }
  }
  const mobile = fields.mobile ?? 'reduce'
  if (mobile !== 'inherit' && mobile !== 'reduce' && mobile !== 'off') return { motion: null, issue: 'mobile' }
  const periodMs = entry.loops ? (fields.periodMs ?? entry.duration) : entry.duration
  if (typeof periodMs !== 'number' || !Number.isInteger(periodMs) || periodMs < 500 && entry.loops || periodMs > 30000) {
    return { motion: null, issue: 'periodMs' }
  }
  return intensity === 0 ? { motion: null }
    : { motion: { key: key as MotionKey, version, intensity, periodMs, mobile } }
}
