import { THEMES, type ThemeKey, type ThemeTokens } from '../themes'

// Stored sites and historical revisions keep their original palette. The
// theme version is a token set, independent of the v1 layout / draft format.
export const currentThemeVersion = 5
export const themePresets = {
  'enterprise-navy': { label:'经典政务深蓝', light:'#F8F6F1', dark:'#0A1928', accent:'#BD782D', header:'top', density:'airy', fontPreset:'editorial' },
  'precision-carbon': { label:'精密工业暖纸', light:'#F6F4EE', dark:'#141516', accent:'#A47B36', header:'top', density:'compact', fontPreset:'sans' },
  'modern-chemical': { label:'现代化工高对比', light:'#FFFFFF', dark:'#131619', accent:'#2053AF', header:'top', density:'normal', fontPreset:'sans' },
  'editorial-gallery': { label:'典雅画报', light:'#F8F6F0', dark:'#72291D', accent:'#72291D', header:'masthead', density:'airy', fontPreset:'editorial' },
  'industrial-blue-dark': { label:'深色工业', light:'#A7DBED', dark:'#111B24', accent:'#A7DBED', header:'top', density:'compact', fontPreset:'sans' },
} as const
const originalPresets = {
  ...themePresets,
  'enterprise-navy': { ...themePresets['enterprise-navy'], light:'#F7F5EF', dark:'#102C40', fontPreset:'sans' },
  'modern-chemical': { ...themePresets['modern-chemical'], light:'#F6FAF9', dark:'#174855' },
} as const

export type DesignTheme = keyof typeof themePresets
export const designThemes = Object.keys(themePresets) as DesignTheme[]
export type ThemeVersion = 1 | typeof currentThemeVersion
export function supportedThemeVersion(value:unknown): value is ThemeVersion {
  return value === 1 || value === currentThemeVersion
}
type Density = 'normal' | 'compact' | 'airy'
type Tone = 'dark' | 'light'
export interface DesignInput {
  designVersion?: unknown
  theme?: unknown
  themeVersion?: unknown
  colorMode?: unknown
  brandPrimary?: unknown
  brandAccent?: unknown
  shell?: unknown
}

export interface DesignIssue {
  field: string
  code: 'unsupported' | 'invalid' | 'low-contrast'
}

export interface Surface {
  paper: string
  ink: string
  action: string
  onAction: string
  accent: string
}

export interface DesignV1 {
  kind: 'v1'
  theme: DesignTheme
  themeVersion: ThemeVersion
  shell: {
    header: 'top' | 'masthead' | 'rail' | 'overlay'
    footer: 'simple' | 'directory'
    density: Density
    fontPreset: 'sans' | 'editorial'
  }
  tone: Tone
  surfaces: Record<Tone, Surface>
  issues: DesignIssue[]
}

type DesignResult =
  | DesignV1
  | { kind: 'legacy'; tokens: Readonly<ThemeTokens>; issues: DesignIssue[] }
  | { kind: 'unsupported'; issues: DesignIssue[] }

function option<T extends string>(
  value: unknown, allowed: readonly T[], fallback: T, field: string, issues: DesignIssue[],
): T {
  if (value == null) return fallback
  const match = allowed.find(item => item === value)
  if (match) return match
  issues.push({ field, code: 'invalid' })
  return fallback
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

export function resolveDesign(input: DesignInput): DesignResult {
  const issues: DesignIssue[] = []
  const { designVersion, theme, themeVersion } = input
  if (designVersion == null || designVersion === 'legacy') {
    const known = typeof theme === 'string' && Object.hasOwn(THEMES, theme)
    if (!known && theme != null) issues.push({ field: 'theme', code: 'unsupported' })
    const key = known ? theme as ThemeKey : 'industrial-blue-dark'
    return { kind: 'legacy', tokens: { ...THEMES[key] }, issues }
  }

  if (designVersion !== 'v1') issues.push({ field: 'designVersion', code: 'unsupported' })
  if (!supportedThemeVersion(themeVersion)) issues.push({ field: 'themeVersion', code: 'unsupported' })
  if (typeof theme !== 'string' || !Object.hasOwn(themePresets, theme)) {
    issues.push({ field: 'theme', code: 'unsupported' })
  }
  if (issues.length || !supportedThemeVersion(themeVersion)) return { kind: 'unsupported', issues }

  const key = theme as DesignTheme
  const preset = (themeVersion === 1 ? originalPresets : themePresets)[key]
  const tone = key === 'industrial-blue-dark' ? 'dark' : 'light'
  const custom = option(input.colorMode, ['inherit', 'custom'], 'inherit', 'colorMode', issues) === 'custom'
  function brand(field: 'brandPrimary' | 'brandAccent') {
    if (!custom) return
    const value = input[field]
    if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) return value
    issues.push({ field, code: 'invalid' })
  }
  const primary = brand('brandPrimary')
  const accent = brand('brandAccent')

  // Accent is decorative; never use it as the sole text, state or focus colour.
  function surface(side: Tone): Surface {
    const paper = preset[side]
    const ink = side === 'dark' ? preset.light : preset.dark
    const action = primary && contrast(primary, paper) >= 3 ? primary : ink
    const onAction = contrast(action, '#FFFFFF') >= 4.5 ? '#FFFFFF' : '#000000'
    return { paper, ink, action, onAction, accent: accent ?? (themeVersion === 1 && key !== 'precision-carbon' ? ink : preset.accent) }
  }
  const surfaces = { dark: surface('dark'), light: surface('light') }
  if (primary && surfaces[tone].action !== primary) {
    issues.push({ field: 'brandPrimary', code: 'low-contrast' })
  }

  const raw = input.shell
  const valid = raw !== null && typeof raw === 'object' && !Array.isArray(raw)
  if (raw != null && !valid) issues.push({ field: 'shell', code: 'invalid' })
  const shell = valid ? raw as Record<string, unknown> : {}
  const font = option(shell.fontPreset, ['inherit', 'sans', 'editorial'], 'inherit', 'shell.fontPreset', issues)
  return {
    kind: 'v1', theme: key, themeVersion, tone, surfaces, issues,
    shell: {
      header: option(shell.header, ['top', 'masthead', 'rail', 'overlay'], preset.header, 'shell.header', issues),
      footer: option(shell.footer, ['simple', 'directory'], 'simple', 'shell.footer', issues),
      density: option(shell.density, ['airy', 'normal', 'compact'], preset.density, 'shell.density', issues),
      fontPreset: font === 'inherit' ? preset.fontPreset : font,
    },
  }
}

export function resolveSection(
  design: DesignV1, local: { tone?: unknown; density?: unknown } = {},
) {
  const issues: DesignIssue[] = []
  const tone = option(local.tone, ['inherit', 'dark', 'light'], 'inherit', 'tone', issues)
  const density = option(local.density, ['inherit', 'airy', 'normal', 'compact'], 'inherit', 'density', issues)
  return {
    surface: design.surfaces[tone === 'inherit' ? design.tone : tone],
    density: density === 'inherit' ? design.shell.density : density,
    issues,
  }
}
