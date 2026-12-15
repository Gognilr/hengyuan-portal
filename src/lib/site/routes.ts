import { moduleEnabled, type Module } from '../../access/publicSite'

export const dedicated = {
  products: ['products','prices'], news: ['news','procurement'], careers: ['careers'],
  downloads: ['downloads'], certificates: ['certificates'], suppliers: ['suppliers'],
  support: ['selfService'], ir: ['investorRelations'],
} as const satisfies Record<string, readonly Module[]>

export const reservedRoots = new Set(['home','admin','api','sites',...Object.keys(dedicated)])
export function validSlug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}
export function validPageSlug(value: unknown, isHome: boolean) {
  if (isHome) return value === 'home'
  if (typeof value !== 'string') return false
  const parts = value.split('/')
  return parts.length <= 4 && parts.every(validSlug) && !reservedRoots.has(parts[0])
}
export function routeEnabled(site: Parameters<typeof moduleEnabled>[0], path: string) {
  const [first, detail, rest] = path.split('/')
  if (first === 'procurement') return moduleEnabled(site,'procurement')
  if (!Object.hasOwn(dedicated, first)) return true
  if (detail && !rest && first === 'products') return moduleEnabled(site,'products')
  return dedicated[first as keyof typeof dedicated].some(key => moduleEnabled(site,key))
}
export function isDedicated(path: string) {
  return Object.hasOwn(dedicated,path) || /^(products|news)\/[^/]+$/.test(path)
}

export function pageNumber(value: unknown): number {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return 1
  const n = Number(value)
  return Number.isSafeInteger(n) ? n : 1
}
export function slicePage<T>(values: readonly T[], value: unknown) {
  const page = pageNumber(value), offset = (page - 1) * 12
  return { page, totalPages: Math.ceil(values.length / 12), docs: values.slice(offset, offset + 12) }
}

/** Return only to a known list, never a user-provided return URL. */
export function listHref(slug: string, list: 'products' | 'news', lang: 'zh' | 'en',
  filters: Record<string, unknown>) {
  const params = new URLSearchParams()
  if (lang === 'en') params.set('lang', 'en')
  for (const key of list === 'products' ? ['q','category','use','app'] : ['tab']) {
    const value = filters[key]
    if (typeof value === 'string' && value && value.length <= 128 && !/[\x00-\x1f\x7f]/.test(value)) {
      params.set(key,value)
    }
  }
  if (list === 'products') {
    const grades = Array.isArray(filters.grade) ? filters.grade : [filters.grade]
    for (const value of new Set(grades)) {
      if (typeof value === 'string' && value.trim() && value.length <= 128 && !/[\x00-\x1f\x7f]/.test(value)) {
        params.append('grade',value)
        if (params.getAll('grade').length === 2) break
      }
    }
  }
  const page = pageNumber(filters.page)
  if (page > 1) params.set('page',String(page))
  return '/sites/' + encodeURIComponent(slug) + '/' + list + (params.size ? '?' + params : '')
}
