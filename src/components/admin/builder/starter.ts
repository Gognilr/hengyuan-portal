import type { Enterprise, ModuleKey, Session, SitePlanV1, Starter, Theme } from './contracts'
import { validSegment } from './transport'

export type Intent = {
  name: string
  shortName: string
  slug: string
  english: boolean
  starter: Starter
  theme: Theme
  enabled: ModuleKey[]
  omit: string[]
  compare: boolean
}
export const defaultIntent: Intent = {
  name: '', shortName: '', slug: '', english: false, starter: 'blank',
  theme: 'enterprise-navy', enabled: [], omit: [], compare: false,
}
export const creationStorageKey = (session: Session) => 'builder:create:' + (session.requestNamespace ?? session.scopeKey)
export function pendingCreation(storageKey: string) {
  const saved = sessionStorage.getItem(storageKey)
  return saved && /^[a-zA-Z0-9_-]{8,64}$/.test(saved) ? saved : undefined
}
export function resumableCreation(key: string) {
  const value = localStorage.getItem(key)
  const match = value?.match(/^([a-f0-9]{32}):(\d{13})$/)
  if (match && Number(match[2]) > Date.now()) return match[1]
  if (value) localStorage.removeItem(key)
}
export function validEnterpriseName(name: string) {
  return !!name.trim() && Array.from(name.trim()).length <= 120 && !/[\p{Cc}\p{Cs}]/u.test(name)
}
export const enterpriseLabel = (row: Enterprise) => row.name + ' · 企业编号 ' + row.id
export function invalidField(fields: Intent) {
  if (!fields.name.trim() || Array.from(fields.name.trim()).length > 80) {
    return { key: 'name', text: '请填写 1 至 80 字的网站名称。' }
  }
  if (Array.from(fields.shortName.trim()).length > 32) return { key: 'shortName', text: '简称最多 32 字。' }
  if (!validSegment(fields.slug)) return { key: 'slug', text: '路径只用小写英文、数字和分隔短横线，限 1 至 48 位。' }
}

/** No facts, media, boilerplate phone numbers or guessed customer data. */
export function planFor(fields: Intent): SitePlanV1 {
  const name = fields.name.trim()
  const { starter, slug, theme, omit } = fields
  const catalog = starter === 'catalog'
  const modules = [...fields.enabled]
  if (catalog && !modules.includes('products')) modules.push('products')
  const home: SitePlanV1['pages'][number] = {
    key: 'home', title: name, slug: 'home', role: 'home',
    leadMode: catalog ? 'finder' : starter === 'blank' ? 'none' : 'story', blocks: [],
  }
  const plan: SitePlanV1 = {
    schemaVersion: '1.0',
    site: {
      name, shortName: fields.shortName.trim() || Array.from(name).slice(0, 32).join(''), slug,
      primaryLocale: 'zh', locales: fields.english ? ['zh', 'en'] : ['zh'], theme, starterKey: starter,
      modules, catalogMode: modules.includes('products') && fields.compare ? 'compare' : 'standard',
    },
    pages: [home], navigation: [{ label: '首页', to: 'home' }],
  }
  if (starter === 'blank') return plan
  const intro: Extract<typeof home.blocks[number], { type: 'intro' }> = {
    type: 'intro', key: 'lead', variant: 'text', title: name, motion: 'off',
  }
  home.blocks.push(intro)
  function add(key: string, label: string) {
    plan.pages.push({
      key, slug: key, role: key === 'contact' ? 'contact' : 'standard',
      title: label, leadMode: 'none', blocks: [],
    })
    plan.navigation.push({ label, to: key })
  }
  if (starter === 'brand' && !omit.includes('about')) {
    add('about', '关于我们')
    intro.target = 'about'
  }
  if (starter === 'services' && !omit.includes('work')) {
    add('work', '项目档案')
    intro.target = 'work'
    home.blocks.push({
      key: 'projects', type: 'contentList', title: '项目索引', variant: 'rows', source: 'manual',
      limit: 3, items: [{ label: '项目档案', to: 'work' }],
    })
  }
  if (catalog) {
    home.blocks.push({
      key: 'catalog', type: 'contentList', title: '产品目录', variant: 'rows', source: 'products', limit: 6,
    })
  }
  if (!omit.includes('contact')) add('contact', '联系')
  return plan
}
