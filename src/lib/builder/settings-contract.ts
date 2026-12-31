import { completeModules, moduleCatalog, moduleKeys, type Switches } from '../site/module-catalog'
import { catalogueKeys, catalogueLabels, readCatalogueTerms, type CatalogueTerms } from '../site/catalogue-contract'
import { filingKeys, filingLabels, filingValue, validFiling, validFilingContext,
  type Filing, type FilingContext } from './filing-contract'

export type Term = { zh: string; en: string }
export type Preferences = { terms: Term[]; requestedDomain: string | null }
export const profileFields = {
  name: ['网站名称', 120, true],
  shortName: ['网站简称', 32, true],
  industrySector: ['所属产业', 120, true],
  tagline: ['品牌定位语', 180, true],
  overview: ['网站简介', 1200, true],
  logoMonogram: ['文字标志', 32, false],
  'contact.phone': ['联系电话', 80, false],
  'contact.email': ['联系邮箱', 254, false],
  'contact.stockOrCode': ['企业编号', 80, false],
  'contact.address': ['联系地址', 240, true],
  'contact.workHours': ['服务时间', 120, true],
  'footer.copyright': ['版权声明', 240, true],
} as const
export type ProfileKey = keyof typeof profileFields
export const profileKeys = Object.keys(profileFields) as ProfileKey[]
export type Profile = Partial<Record<ProfileKey, string>>
export type Settings = {
  profile: { zh: Profile; en: Profile }
  filing: Filing
  modules: Switches
  catalogMode: 'standard' | 'compare'
  catalogTerms?: CatalogueTerms
}
export type SiteReview = {
  siteId: string
  revision: number
  current: Settings | null
  draft: Settings
  domain: string | null
  filingContext: FilingContext
  preferences: Preferences
  blockers: string[]
  dependencies: Partial<Record<keyof Switches, number>>
  locales: ('zh' | 'en')[]
  state: 'staging' | 'active' | 'paused'
}
export const editableKeys = (locale: 'zh' | 'en') =>
  profileKeys.filter(key => locale === 'zh' || profileFields[key][2])

export function settingDifferences(from: Settings, to: Settings) {
  const rows: { path: string; label: string; before: string; after: string }[] = []
  for (const key of moduleKeys) {
    if (from.modules[key] === to.modules[key]) continue
    rows.push({ path: 'modules.' + key, label: moduleCatalog[key][0],
      before: from.modules[key] ? '开启' : '关闭', after: to.modules[key] ? '开启' : '关闭' })
  }
  if (from.catalogMode !== to.catalogMode) rows.push({ path: 'catalogMode', label: '产品目录',
    before: from.catalogMode === 'compare' ? '允许对比' : '标准',
    after: to.catalogMode === 'compare' ? '允许对比' : '标准' })
  for (const locale of ['zh','en'] as const) for (const key of catalogueKeys) {
    const before = from.catalogTerms?.[locale]?.[key] ?? '', after = to.catalogTerms?.[locale]?.[key] ?? ''
    if (before !== after) rows.push({path:'catalogTerms.' + locale + '.' + key, before, after,
      label:(locale === 'zh' ? '中文' : '英文') + ' · 目录 · ' + catalogueLabels[key]})
  }
  for (const locale of ['zh', 'en'] as const) for (const key of editableKeys(locale)) {
    const before = from.profile[locale][key] ?? '', after = to.profile[locale][key] ?? ''
    if (before !== after) rows.push({ path: locale + '.' + key, before, after,
      label: (profileFields[key][2] ? (locale === 'zh' ? '中文' : '英文') : '共用') + ' · ' + profileFields[key][0] })
  }
  for (const key of filingKeys) {
    const before = filingValue(from.filing,key), after = filingValue(to.filing,key)
    if (before !== after) rows.push({ path: 'filing.' + key, label: filingLabels[key], before, after })
  }
  return rows
}

const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const positive = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
export function validSettings(x: unknown): x is Settings {
  if (!object(x) || !completeModules(x.modules) || !object(x.profile) || !validFiling(x.filing) ||
      !readCatalogueTerms(x.catalogTerms) ||
      !(x.catalogMode === 'standard' || (x.catalogMode === 'compare' && x.modules.products))) return false
  for (const locale of ['zh','en'] as const) {
    const row = x.profile[locale]
    if (!object(row) || editableKeys(locale).some(key => typeof row[key] !== 'string')) return false
  }
  return true
}

export function validReview(x: unknown, siteId: string): x is SiteReview {
  if (!object(x) || x.siteId !== siteId || !positive(x.revision) || !validSettings(x.draft) || !validFilingContext(x.filingContext) ||
      (x.current !== null && !validSettings(x.current)) || !object(x.preferences) || !object(x.dependencies)) return false
  const { terms, requestedDomain } = x.preferences
  const bilingual = x.draft.modules.bilingual || !!x.current?.modules.bilingual
  return Array.isArray(terms) && terms.length <= 100 && terms.every(term =>
    object(term) && typeof term.zh === 'string' && typeof term.en === 'string') &&
    (requestedDomain === null || typeof requestedDomain === 'string') &&
    (x.domain === null || typeof x.domain === 'string') &&
    (x.state === 'active' || x.state === 'staging' || x.state === 'paused') &&
    Object.entries(x.dependencies).every(([key,n]) => Object.hasOwn(moduleCatalog,key) && positive(n)) &&
    Array.isArray(x.locales) && x.locales[0] === 'zh' &&
    (bilingual ? x.locales.length === 2 && x.locales[1] === 'en' : x.locales.length === 1) &&
    Array.isArray(x.blockers) && x.blockers.every(reason => typeof reason === 'string' && !!reason)
}
