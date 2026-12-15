import type { CSSProperties } from 'react'
import type { Surface } from '../../lib/design/resolve'

export function palette(surface: Surface): CSSProperties {
  return {
    '--hy-paper': surface.paper, '--hy-ink': surface.ink,
    '--hy-action': surface.action, '--hy-on-action': surface.onAction,
    '--hy-accent': surface.accent,
  } as CSSProperties
}
