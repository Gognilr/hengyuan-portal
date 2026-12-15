import { resolveDesign, type DesignInput } from './resolve'
import type { ThemeTokens } from '../themes'

export type ModulePresentation = Pick<ThemeTokens, 'isDarkBase' | 'pageBg' | 'pageText'
  | 'surfaceDark' | 'surfaceDarkAlt' | 'surfaceLight' | 'surfaceLightAlt'
  | 'primary' | 'accent' | 'borderDark' | 'borderLight' | 'mutedOnDark' | 'mutedOnLight'> & { onAction: string }

/** Older interactive modules can use the same colors without changing their
 * user actions. The decorative accent cannot stand in for readable text. */
export function modulePresentation(site: DesignInput): ModulePresentation | undefined {
  const design = resolveDesign(site)
  if (design.kind !== 'v1') return
  const { paper, ink, action, onAction } = design.surfaces[design.tone]
  const panel = 'color-mix(in srgb, ' + paper + ' 94%, ' + ink + ')'
  const line = 'color-mix(in srgb, ' + ink + ' 24%, ' + paper + ')'
  return {
    isDarkBase: design.tone === 'dark', pageBg: paper, pageText: ink,
    surfaceDark: paper, surfaceDarkAlt: panel, surfaceLight: paper, surfaceLightAlt: panel,
    primary: action, onAction, accent: ink,
    borderDark: line, borderLight: line, mutedOnDark: ink, mutedOnLight: ink,
  }
}
