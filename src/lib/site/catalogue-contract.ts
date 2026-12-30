import { hasAsciiControl } from '../ascii-controls'
import { applicationFacets } from '../../components/pilot/materials'
import { record, words } from '../design/text'
import type { Locale } from '../design/public-model'
import { relId } from '../trust/records'
import { projectApplicationSelection } from './materials/application-selection'

export const catalogueLabels = {
  title: '目录标题', item: '对象名称', name: '品名提示', code: '规格或型号', use: '用途',
} as const
export type CatalogueLabel = keyof typeof catalogueLabels
export const catalogueKeys = Object.keys(catalogueLabels) as CatalogueLabel[]
export type CatalogueTerms = Partial<Record<Locale, Partial<Record<CatalogueLabel, string>>>>
export const catalogueDefaults = {
  zh: {title:'产品目录', item:'产品', name:'产品名称', code:'规格', use:'用途'},
  en: {title:'Product directory', item:'Products', name:'Product name', code:'Specification', use:'Application'},
} as const
export const materialTerms = {
  zh: {title:'按用途选材', item:'材料', name:'材料名称', code:'牌号', use:'应用用途'},
  en: {title:'Find a material', item:'Materials', name:'Material name', code:'Grade', use:'Application'},
} as const

// Only the reviewed copy for this language. Never infer vocabulary from a
// comparison switch, a theme, the site's name or its URL.
export function readCatalogueTerms(input: unknown): CatalogueTerms | null {
  if (input == null) return {}
  const source = record(input)
  if (!source || Object.keys(source).some(key => key !== 'zh' && key !== 'en')) return null
  const terms: CatalogueTerms = {}
  for (const lang of ['zh','en'] as const) {
    if (!Object.hasOwn(source,lang)) continue
    const fields = record(source[lang])
    if (!fields || Object.keys(fields).some(key => !Object.hasOwn(catalogueLabels,key))) return null
    const labels: Partial<Record<CatalogueLabel,string>> = {}
    for (const key of catalogueKeys) {
      if (!Object.hasOwn(fields,key)) continue
      const value = fields[key]
      if (typeof value !== 'string' || value.length > 64 || hasAsciiControl(value) ||
          Array.from(value).some(c => c.charCodeAt(0) >= 128 && c.charCodeAt(0) <= 159) ||
          /[\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(value)) return null
      const text = value.trim()
      if (text && !text.replace(/[\p{White_Space}\p{Default_Ignorable_Code_Point}]/gu,'')) return null
      if (text) labels[key] = text
    }
    if (Object.keys(labels).length) terms[lang] = labels
  }
  return terms
}

export function catalogueTerms(site: {catalogTerms?:unknown}, lang: Locale, hasServices = false) {
  const en = lang === 'en'
  const mixed = en ? {title:'Products and services',item:'Products and services',name:'Product or service name'}
    : {title:'产品与服务',item:'产品与服务',name:'产品或服务名称'}
  const {title,item,name,code,use} = {...catalogueDefaults[lang], ...(hasServices && mixed),
    ...readCatalogueTerms(site.catalogTerms)?.[lang]}
  return {
    title, item, name, code, use,
    search: hasServices ? name : en ? name + ' or ' + code : name + '或' + code,
    results: en ? item + ' found' : '符合条件的' + item,
    filter: en ? 'Filter ' + item : '筛选' + item,
    lead: hasServices ? (en ? 'Search by name or application.' : '按' + name + '或' + use + '查找。')
      : en ? 'Search by name or application, then open a record to view its specifications.'
      : '按' + name + '或' + use + '查找，打开档案查看' + code + '。',
  }
}
export type CatalogueCopy = ReturnType<typeof catalogueTerms>

export const catalogueOrders = ['name','nameDesc','newest','category','recommended'] as const
export type CatalogueOrder = typeof catalogueOrders[number]
export type CatalogueKind = 'product' | 'service'
export type CatalogueView = {
  categoryId?: number
  kind?: CatalogueKind
  order?: CatalogueOrder
  featuredOnly?: boolean
  use?: string
}
export function catalogueOrder(value: unknown): value is CatalogueOrder {
  return catalogueOrders.some(order => order === value)
}
export function catalogueKind(value: unknown): value is CatalogueKind {
  return value === 'product' || value === 'service'
}
export function catalogueView(value: unknown): CatalogueView | null {
  if (value == null) return {}
  const row = record(value)
  if (!row || Object.keys(row).some(key => !['categoryId','kind','order','featuredOnly','use'].includes(key))) return null
  const {categoryId,kind,order,featuredOnly,use} = row
  if (categoryId !== undefined && (typeof categoryId !== 'number' || !Number.isSafeInteger(categoryId) || categoryId <= 0)) return null
  if (kind !== undefined && !catalogueKind(kind)) return null
  if (order !== undefined && !catalogueOrder(order)) return null
  if (featuredOnly !== undefined && typeof featuredOnly !== 'boolean') return null
  if (use !== undefined && (typeof use !== 'string' || !use || use !== use.trim() || use.length > 128 ||
      hasAsciiControl(use) || use.startsWith('page:'))) return null
  return {...(categoryId && {categoryId}), ...(kind && {kind}), ...(order && {order}),
    ...(featuredOnly !== undefined && {featuredOnly}), ...(use && {use})}
}

export type CatalogueCategory = {
  id: number | string
  parentId?: number | {id:number} | null
  sortOrder?: number | null
  name?: string | null
  aliases?: string | null
}
export type CatalogueItem = {
  id: number | string
  name?: string | null
  entryKind?: CatalogueKind | null
  category?: unknown
  featured?: boolean | null
  catalogueOrder?: number | null
  featuredOrder?: number | null
  updatedAt?: string | null
  applications?: {id?:string|null;label?:string|null}[] | null
}

// Use the same representative as the language switch. A duplicate row ID
// cannot become a menu choice just because one translation is missing.
export function catalogueFacets(rows: readonly Pick<CatalogueItem,'applications'>[]) {
  const seen = new Set<string>(), duplicate = new Set<string>()
  for (const row of rows) for (const item of row.applications ?? []) {
    if (!item.id) continue
    if (seen.has(item.id)) duplicate.add(item.id)
    seen.add(item.id)
  }
  return applicationFacets(rows).filter(({key,label}) => !duplicate.has(key) && catalogueView({use:key}) &&
    label.replace(/[\p{White_Space}\p{Default_Ignorable_Code_Point}]/gu,''))
}

// Build the tree only from this language's authorized set. An unavailable
// parent has no label and confers no membership. Never follow a cyclic path.
export function catalogueTree<T extends CatalogueCategory>(categories: readonly T[]) {
  const byId = new Map(categories.map(category => [Number(category.id),category]))
  const children = new Map<number,T[]>()
  for (const row of categories) {
    const id = Number(relId(row.parentId))
    const parent = byId.has(id) ? id : 0
    const group = children.get(parent) ?? []
    group.push(row)
    children.set(parent,group)
  }
  const result = new Map<number,{category:T; path:T[]; index:number}>()
  function visit(parent:number, path:T[]) {
    const rows = children.get(parent) ?? []
    rows.sort((a,b) => (a.sortOrder ?? 10) - (b.sortOrder ?? 10) || Number(a.id) - Number(b.id))
    for (const row of rows) {
      const id = Number(row.id)
      if (!Number.isSafeInteger(id) || id < 1 || result.has(id)) continue
      const branch = [...path,row]
      result.set(id,{category:row,path:branch,index:result.size})
      visit(id,branch)
    }
  }
  visit(0,[])
  return result
}

function compareOrder(a?: number | null, b?: number | null) {
  if (a == null || b == null) return Number(a == null) - Number(b == null)
  return a - b
}

/** Receives the complete authorized owner set before any limit, search or
 * paging. Keep the original records and never rewrite a slug, column or ID. */
export function selectCatalogue<T extends CatalogueItem>(rows: readonly T[], categories: readonly CatalogueCategory[],
  view: CatalogueView, lang: Locale): T[] {
  const tree = catalogueTree(categories)
  const category = (row:T) => tree.get(Number(relId(row.category)))
  const application = projectApplicationSelection(rows,view.use)
  if ((view.categoryId && !tree.has(view.categoryId)) ||
      (view.use && application.state !== 'selected')) return []
  const selected = rows.filter(row => (!view.kind || (row.entryKind ?? 'product') === view.kind) &&
    (!view.featuredOnly || row.featured === true) &&
    (!view.categoryId || category(row)?.path.some(parent => Number(parent.id) === view.categoryId)) &&
    (application.state !== 'selected' || row.applications?.some(item => words(item.label) === application.label)))
  // Preserve source order (normally name, id) for unnumbered or tied rows.
  // Never apply a previous home position to an entry no longer featured.
  if (!view.order || view.order === 'recommended') return selected.sort((a,b) => {
    if (view.featuredOnly || view.order === 'recommended') {
      const priority = Number(b.featured === true) - Number(a.featured === true)
      if (priority) return priority
      const position = a.featured && compareOrder(a.featuredOrder,b.featuredOrder)
      if (position) return position
    }
    return compareOrder(a.catalogueOrder,b.catalogueOrder)
  })
  const collator = new Intl.Collator(lang,{numeric:true})
  return selected.sort((a,b) => {
    const name = collator.compare(words(a.name),words(b.name))
    const first = view.order === 'category' ? (category(a)?.index ?? tree.size) - (category(b)?.index ?? tree.size)
      : view.order === 'newest' ? (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0)
      : view.order === 'nameDesc' ? -name : name
    return first || name || Number(a.id) - Number(b.id)
  })
}
