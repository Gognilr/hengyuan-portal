export type ThemeKey = 'industrial-blue-dark' | 'enterprise-navy' | 'modern-chemical'

export interface ThemeTokens {
  key: ThemeKey
  labelZh: string
  labelEn: string
  isDarkBase: boolean
  // 页面基础底色与交替通栏色
  pageBg: string
  pageText: string
  surfaceDark: string
  surfaceDarkAlt: string
  surfaceLight: string
  surfaceLightAlt: string
  // 品牌色（严禁绿色主调）
  primary: string
  primaryHover: string
  accent: string
  // 边框与细线
  borderDark: string
  borderLight: string
  // 文本层级
  mutedOnDark: string
  mutedOnLight: string
  // 导航滚出首屏后的实体底色
  navScrolledBg: string
  navScrolledText: string
  navScrolledBorder: string
}

export const THEMES: Record<ThemeKey, ThemeTokens> = {
  'industrial-blue-dark': {
    key: 'industrial-blue-dark',
    labelZh: '极夜工业蓝黑',
    labelEn: 'Industrial Blue Dark',
    isDarkBase: true,
    pageBg: '#080D17',
    pageText: '#F8FAFC',
    surfaceDark: '#080D17',
    surfaceDarkAlt: '#0E1626',
    surfaceLight: '#FFFFFF',
    surfaceLightAlt: '#F4F6FA',
    primary: '#0052D9',
    primaryHover: '#003CAB',
    accent: '#38BDF8',
    borderDark: 'rgba(148, 163, 184, 0.16)',
    borderLight: '#E2E8F0',
    mutedOnDark: '#94A3B8',
    mutedOnLight: '#475569',
    navScrolledBg: 'rgba(8, 13, 23, 0.94)',
    navScrolledText: '#FFFFFF',
    navScrolledBorder: 'rgba(148, 163, 184, 0.18)',
  },
  'enterprise-navy': {
    key: 'enterprise-navy',
    labelZh: '深海集团蓝金',
    labelEn: 'Enterprise Navy',
    isDarkBase: false,
    pageBg: '#FFFFFF',
    pageText: '#0F172A',
    surfaceDark: '#0B2D5B',
    surfaceDarkAlt: '#071E3D',
    surfaceLight: '#FFFFFF',
    surfaceLightAlt: '#F5F7FA',
    primary: '#0B2D5B',
    primaryHover: '#071E3D',
    accent: '#B8893A',
    borderDark: 'rgba(255, 255, 255, 0.14)',
    borderLight: '#E2E8F0',
    mutedOnDark: '#CBD5E1',
    mutedOnLight: '#475569',
    navScrolledBg: 'rgba(255, 255, 255, 0.96)',
    navScrolledText: '#0B2D5B',
    navScrolledBorder: '#E2E8F0',
  },
  'modern-chemical': {
    key: 'modern-chemical',
    labelZh: '洁净银白钴蓝',
    labelEn: 'Modern Chemical',
    isDarkBase: false,
    pageBg: '#FFFFFF',
    pageText: '#0F172A',
    surfaceDark: '#0F172A',
    surfaceDarkAlt: '#1E293B',
    surfaceLight: '#FFFFFF',
    surfaceLightAlt: '#F4F7FB',
    primary: '#1D4ED8',
    primaryHover: '#1E40AF',
    accent: '#D97706',
    borderDark: 'rgba(255, 255, 255, 0.14)',
    borderLight: '#DCE4F0',
    mutedOnDark: '#CBD5E1',
    mutedOnLight: '#475569',
    navScrolledBg: 'rgba(255, 255, 255, 0.96)',
    navScrolledText: '#0F172A',
    navScrolledBorder: '#DCE4F0',
  },
}

export function getThemeTokens(theme?: string | null): ThemeTokens {
  if (theme && theme in THEMES) {
    return THEMES[theme as ThemeKey]
  }
  return THEMES['industrial-blue-dark']
}

export function resolveSiteHref(siteSlug: string, href?: string | null, lang: 'zh' | 'en' = 'zh'): string {
  if (!href) return `/sites/${siteSlug}${lang === 'en' ? '?lang=en' : ''}`
  if (href.startsWith('http://') || href.startsWith('https://')) return href
  if (href.startsWith('#')) return href

  const suffix = lang === 'en' ? (href.includes('?') ? '&lang=en' : '?lang=en') : ''
  if (href.startsWith('/sites/')) {
    const [base, hash] = href.split('#')
    const joined = `${base}${suffix}`
    return hash ? `${joined}#${hash}` : joined
  }

  const normalized = href.startsWith('/') ? href : `/${href}`
  const [base, hash] = normalized.split('#')
  const fullPath = base === '/' ? `/sites/${siteSlug}` : `/sites/${siteSlug}${base}`
  const joined = `${fullPath}${suffix}`
  return hash ? `${joined}#${hash}` : joined
}

// Hero images are site-specific. Missing imagery leaves the text on its own surface.
export function heroImage(slide?: { image?: { url?: string } | number | null; imageUrl?: string | null }) {
  const src = typeof slide?.image === 'object' && slide.image?.url || slide?.imageUrl
  return typeof src === 'string' ? src.trim() : ''
}

export function resolveMediaUrl(media?: any, fallbackUrl?: string | null): string {
  if (media && typeof media === 'object' && typeof media.url === 'string' && media.url) {
    return media.url
  }
  return fallbackUrl || '/images/hero-carbon-night.jpg'
}
