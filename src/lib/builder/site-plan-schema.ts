import { PlanFormatError, pointer } from './site-plan-input'
import { validSlug } from '../site/routes'
import { businessKeys } from '../site/module-catalog'

// Mirrors docs/v2/plan/data/site-plan.schema.json v1.0 only. No coercion, trimming,
// defaults, undocumented legacy block conversion, or mutation of the decoded input.
type Rule<T = unknown> = (value: unknown, path: string) => T
type Fields = Record<string, Rule>
type Shape<F extends Fields> = { [K in keyof F]: ReturnType<F[K]> }

function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new PlanFormatError(path, '应为对象')
  }
  return value as Record<string, unknown>
}

function object<R extends Fields, O extends Fields = Record<never, never>>(
  required: R, optional?: O,
): Rule<Shape<R> & Partial<Shape<O>>> {
  return (value, path) => {
    const data = record(value, path)
    for (const key of Object.keys(data)) {
      if (!Object.hasOwn(required, key) && !(optional && Object.hasOwn(optional, key))) {
        throw new PlanFormatError(pointer(path, key), '不支持此字段')
      }
    }
    for (const [key, validate] of Object.entries(required)) {
      const at = pointer(path, key)
      if (!Object.hasOwn(data, key)) throw new PlanFormatError(at, '缺少必填字段')
      validate(data[key], at)
    }
    if (optional) {
      for (const [key, validate] of Object.entries(optional)) {
        if (Object.hasOwn(data, key)) validate(data[key], pointer(path, key))
      }
    }
    return data as Shape<R> & Partial<Shape<O>>
  }
}

function list<T>(item: Rule<T>, min: number, max: number): Rule<T[]> {
  return (value, path) => {
    if (!Array.isArray(value) || value.length < min || value.length > max) {
      throw new PlanFormatError(path, '列表项数应为 ' + min + ' 至 ' + max)
    }
    value.forEach((entry, i) => item(entry, path + '/' + i))
    return value as T[]
  }
}

function choice<const T extends string>(...values: T[]): Rule<T> {
  return (value, path) => {
    if (typeof value !== 'string' || !values.includes(value as T)) {
      throw new PlanFormatError(path, '不是允许的选项')
    }
    return value as T
  }
}

function text(max: number): Rule<string> {
  return (value, path) => {
    if (typeof value !== 'string' || !/\S/u.test(value) || /[\uD800-\uDFFF]/u.test(value) ||
        value.length > max * 2 || Array.from(value).length > max) {
      throw new PlanFormatError(path, '请填写有效的非空文本，最多 ' + max + ' 个字符')
    }
    return value
  }
}

const key: Rule<string> = (value, path) => {
  if (!validSlug(value)) {
    throw new PlanFormatError(path, '仅限小写英文、数字和单个连接短横线，不超过 48 个字符')
  }
  return value
}

const pageSlug: Rule<string> = (value, path) => {
  if (typeof value !== 'string' || value.length > 195 || value.split('/').length > 4) {
    throw new PlanFormatError(path, '页面路径最多四段')
  }
  for (const part of value.split('/')) key(part, path)
  return value
}

const locales: Rule<['zh'] | ['zh', 'en']> = (value, path) => {
  if (!Array.isArray(value) || value[0] !== 'zh' ||
      !(value.length === 1 || (value.length === 2 && value[1] === 'en'))) {
    throw new PlanFormatError(path, '语言须为中文或中英双语，中文在前')
  }
  return value as ['zh'] | ['zh', 'en']
}

const moduleName = choice(...businessKeys)
const moduleList = list(moduleName, 0, businessKeys.length)
const modules: typeof moduleList = (value, path) => {
  const names = moduleList(value, path)
  if (new Set(names).size !== names.length) throw new PlanFormatError(path, '模块不能重复')
  return names
}

const site = object({
  name: text(80), shortName: text(32), slug: key,
  starterKey: choice('blank', 'brand', 'catalog', 'services'),
  primaryLocale: choice('zh'), locales,
  theme: choice('enterprise-navy', 'industrial-blue-dark', 'modern-chemical', 'editorial-gallery'),
  catalogMode: choice('standard', 'compare'), modules,
}, {
  brand: object({ primary: text(7), accent: text(7) }),
  shell: object({
    header: choice('top', 'overlay', 'masthead', 'rail'),
    footer: choice('simple', 'directory'), density: choice('normal', 'compact', 'airy'),
  }),
})

const link = { label: text(24), to: key }
const item = object(link)
const nav = object(link, { children: list(item, 0, 8) })
const motion = choice('off', 'reveal', 'strata', 'ribbon')
const limit: Rule<number> = (value, path) => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 12) {
    throw new PlanFormatError(path, '列表条数须为 1 至 12 的整数')
  }
  return value
}

const listFields = {
  key, type: choice('contentList'), variant: choice('rows', 'gallery'), title: text(80), limit,
}
const manual = object({ ...listFields, source: choice('manual'), items: list(item, 1, 12) }, { motion })
const dynamic = object({ ...listFields, source: choice('pages', 'products', 'news', 'procurement') }, { motion })
const intro = object(
  { key, type: choice('intro'), variant: choice('text', 'split'), title: text(120) },
  { body: text(600), mediaKey: key, target: key, motion },
)
const richText = object(
  { key, type: choice('richText'), variant: choice('reading'), body: text(6000) },
  { title: text(120), motion },
)
const mediaFigure = object(
  { key, type: choice('mediaFigure'), variant: choice('wide', 'portrait'), mediaKey: key, alt: text(160) },
  { body: text(240), motion },
)
const contactInfo = object({
  key, type: choice('contactInfo'), variant: choice('inline', 'columns'), title: text(80), body: text(600),
}, { motion })

function block(value: unknown, path: string) {
  const data = record(value, path)
  switch (data.type) {
    case 'intro': return intro(value, path)
    case 'richText': return richText(value, path)
    case 'mediaFigure': return mediaFigure(value, path)
    case 'contentList': return data.source === 'manual' ? manual(value, path) : dynamic(value, path)
    case 'contactInfo': return contactInfo(value, path)
    default: throw new PlanFormatError(path + '/type', '不支持此区块类型')
  }
}

const page = object({
  key, slug: pageSlug, title: text(120), role: choice('home', 'standard', 'contact', 'feature'),
  leadMode: choice('auto', 'story', 'finder', 'split', 'gallery', 'none'), blocks: list(block, 0, 24),
})

export const checkPlanShape = object({
  schemaVersion: choice('1.0'), site, pages: list(page, 1, 24), navigation: list(nav, 0, 12),
})
export type SitePlanV1 = ReturnType<typeof checkPlanShape>
