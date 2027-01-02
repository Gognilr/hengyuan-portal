import type { SiteStructure, StructureBlock } from '../../../lib/builder/site-structure-contract'
import { starterNames, themeNames, type Enterprise, type ModuleKey, type Session, type SitePlanV1, type Starter, type Theme } from './contracts'
import { isObject, isRevision, validSegment } from './transport'

export type Intent = {
  name: string
  shortName: string
  slug: string
  english: boolean
  starter: Starter
  theme: Theme
  brand?: SitePlanV1['site']['brand']
  shell?: SitePlanV1['site']['shell']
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

export function structureResponse(value: unknown, siteId: string): value is SiteStructure {
  if (!isObject(value) || !isRevision(value.revision) || !isObject(value.copyFrom) ||
      value.copyFrom.siteId !== siteId || !isRevision(value.copyFrom.expiresAt) ||
      typeof value.copyFrom.basis !== 'string' || !/^[a-f0-9]{64}$/.test(value.copyFrom.basis) ||
      typeof value.theme !== 'string' || !Object.hasOwn(themeNames, value.theme) ||
      typeof value.starter !== 'string' || !Object.hasOwn(starterNames, value.starter) ||
      !Array.isArray(value.pages) || !value.pages.length || value.pages.length > 24 ||
      !Array.isArray(value.navigation) || value.navigation.length > 12) return false
  const link = (v: unknown) => isObject(v) && validSegment(v.to) && typeof v.label === 'string'
  return value.navigation.every(row => isObject(row) && link(row) && Array.isArray(row.children) && row.children.every(link)) &&
    value.pages.every(page => isObject(page) && validSegment(page.key) && typeof page.title === 'string' &&
      Array.isArray(page.blocks) && page.blocks.length <= 24 && page.blocks.every(block =>
        isObject(block) && (block.type !== 'contentList' || Array.isArray(block.items) && block.items.every(link))))
}

// These empty labels are for the inert four-theme preview only. No preview
// label or image key is ever included in the destination plan or proposal.
export function structurePreview(plan: SitePlanV1, structure: SiteStructure): SitePlanV1 {
  const selected = new Set(plan.pages.map(page => page.key))
  function preview(block: StructureBlock, index: number): SitePlanV1['pages'][number]['blocks'][number] {
    const key = 'slot-' + index
    switch (block.type) {
      case 'intro': return { key, type: block.type, variant: block.variant === 'locations' ? 'split' : block.variant,
        title: block.variant === 'locations' ? '两地位置' : '导语' }
      case 'richText': return { key, type: block.type, variant: block.variant, body: '正文' }
      case 'mediaFigure': return { key, type: block.type, variant: block.variant, alt: '图片位置', mediaKey: key }
      case 'contactInfo': return { key, type: block.type, variant: block.variant, title: '联系信息', body: '待填写' }
      case 'contentList': {
        const base = { key, type: block.type, variant: block.variant, title: '内容列表', limit: block.limit } as const
        return block.source === 'manual' ? { ...base, source: 'manual', items: block.items.filter(item => selected.has(item.to)) }
          : { ...base, source: block.source }
      }
    }
  }
  return { ...plan, pages: plan.pages.map(page => ({ ...page,
    blocks: structure.pages.find(row => row.key === page.key)?.blocks.filter(block => !block.hidden).map(preview) ?? [],
  })) }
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
      ...(fields.brand && {brand: fields.brand}), ...(fields.shell && {shell: fields.shell}),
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
