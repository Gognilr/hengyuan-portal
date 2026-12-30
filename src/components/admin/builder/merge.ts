import type { EditableBlock, PageFields } from './contracts'
import { addressKey, type ImagePlacement } from '../../../lib/builder/image-slots'

// Object field order can change on readback. Array order is part of the draft.
const stable = (value: unknown) => JSON.stringify(value, (_, item: unknown) =>
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : item)
export const same = (a: unknown, b: unknown) => a === b || stable(a) === stable(b)
export type Selection = 'mine' | 'latest'
export type Difference = {
  key: string
  label: string
  original: unknown
  mine: unknown
  latest: unknown
  initial?: Selection
  write: (fields: PageFields, choice: Selection) => void
}

const pageLabels = {
  title: '页面标题', slug: '页面路径', leadMode: '首屏布局', pageRole: '页面类型', featureKind: '专题类型',
  intakePlacement: '联系页受理入口',
  relatedProducts: '关联产品（整组选取）', relatedDocuments: '关联资料（整组选取）',
}
const pageKeys = Object.keys(pageLabels) as (keyof typeof pageLabels)[]

export function changesBetween(before: PageFields, after: PageFields) {
  const next: Partial<PageFields> = {}
  for (const key of [...pageKeys, 'pageHero', 'layout'] as const) {
    if (after[key] !== undefined && !same(before[key], after[key])) Object.assign(next, { [key]: after[key] })
  }
  return next
}

const blockLabels: Partial<Record<keyof EditableBlock, string>> = {
  body: '正文', title: '标题', variant: '版式', hidden: '是否隐藏', media: '配图', alt: '替代文字',
  items: '手工条目', targetPageId: '目标页面', source: '来源', limit: '数量', motion: '动效', locations:'两地名称与目标',
  showcase:'展示与资料引用', catalogView: '产品与服务展示规则',
  tone: '色调', density: '密度', focalX: '横向焦点', focalY: '纵向焦点',
  mobileFocalX: '手机横向焦点', mobileFocalY: '手机纵向焦点', mobileMedia: '手机配图',
}

type Versions<T> = { original: T; mine: T; latest: T }
function project<T, U>(versions: Versions<T>, read: (value: T) => U): Versions<U> {
  return { original: read(versions.original), mine: read(versions.mine), latest: read(versions.latest) }
}

function put<T extends object, K extends keyof T>(target: T, key: K, value: T[K]) {
  if (value === undefined) delete target[key]
  else target[key] = structuredClone(value)
}

type Item = NonNullable<EditableBlock['items']>[number]
const itemKey = (item: Item) => item.localKey ?? (item.id ? 'row:' + item.id : '')

// Group comparisons still need child identity (e.g. delete vs. replace). Only
// the presentation projection omits it. Neither projection feeds the request.
function groupValue(value: unknown, compare: boolean): unknown {
  if (Array.isArray(value)) return value.map(entry => groupValue(entry, compare))
  if (!value || typeof value !== 'object') return value
  const content = Object.fromEntries(Object.entries(value)
    .filter(([key]) => key !== 'id' && key !== 'localKey' && key !== 'blockKey')
    .map(([key, entry]) => [key, groupValue(entry, compare)]))
  if (compare && 'pageId' in value) return [itemKey(value as Item), content]
  if (compare && 'blockKey' in value) return [value.blockKey, content]
  return content
}
const comparable = (value: unknown) => groupValue(value, true)
const visible = (value: unknown) => groupValue(value, false)

export function differences(base: PageFields, mine: PageFields, latest: PageFields): Difference[] {
  const rows: Difference[] = []
  const pages = { original: base, mine, latest }

  function add<T>(key: string, label: string, values: Versions<T>, write: (target: PageFields, value: T) => void,
    compare: (value: T) => unknown = value => value, display: (value: T) => unknown = visible) {
    const compared = project(values, compare)
    if (same(compared.mine, compared.latest)) return
    const initial = same(compared.original, compared.mine) ? 'latest'
      : same(compared.original, compared.latest) ? 'mine' : undefined
    rows.push({ key, label, ...project(values, display), initial,
      write: (target, choice) => write(target, values[choice]) })
  }

  const roleAndKind = mine.pageRole !== latest.pageRole && mine.featureKind !== latest.featureKind
  if (roleAndKind) {
    add('pageRole', '页面类型与专题类型（整组选取）',
      project(pages, ({ pageRole, featureKind }) => ({ pageRole, featureKind })), (target, value) => {
        put(target, 'pageRole', value.pageRole)
        put(target, 'featureKind', value.featureKind)
      })
  }
  for (const key of pageKeys) {
    if (roleAndKind && (key === 'pageRole' || key === 'featureKind')) continue
    add(key, pageLabels[key], project(pages, page => page[key]), (target, value) => put(target, key, value))
  }
  for (const key of ['eyebrow', 'summary'] as const) {
    add('pageHero/' + key, key === 'eyebrow' ? '首屏引题' : '首屏摘要', project(pages, page => page.pageHero?.[key]),
      (target, value) => {
        if (value !== undefined) target.pageHero = { ...target.pageHero, [key]: value }
        else if (target.pageHero) delete target.pageHero[key]
      })
  }

  // Only shared rows can be merged field by field. Include the full values of
  // the rest in the order choice so deleting a concurrently edited row always
  // requires a decision. Reorder the target's current rows, never stale copies.
  function collection<T>(
    path: string, label: string, versions: Versions<T[]>, identity: (row: T) => string, title: (row: T) => string,
    targetList: (target: PageFields) => T[],
    visit: (values: Versions<T>, name: string, targetRow: (target: PageFields) => T) => void,
  ) {
    const maps = project(versions, list => new Map(list.map(row => [identity(row), row])))
    const replace = (target: PageFields, list: T[]) => {
      const current = targetList(target)
      current.splice(0, current.length, ...list)
    }
    if ((['original', 'mine', 'latest'] as const).some(side =>
      maps[side].has('') || maps[side].size !== versions[side].length)) {
      add(path, label + '（无法逐条对应，须整组选取）', versions,
        (target, list) => replace(target, structuredClone(list)), comparable)
      return
    }
    const names = new Map<string, string>()
    for (const [index, row] of versions.original.entries()) {
      const key = identity(row)
      if (maps.mine.has(key) && maps.latest.has(key)) {
        names.set(key, '原第 ' + (index + 1) + ' 项' + (title(row) ? ' · ' + title(row) : ''))
      }
    }
    const structural = Object.values(maps).some(map => map.size !== names.size)
    const describe = (list: T[]) => list.map(row => names.get(identity(row)) ?? visible(row))
    const compare = (list: T[]) => list.map(row => {
      const key = identity(row)
      return names.has(key) ? key : comparable(row)
    })
    add(path, label + (structural ? '增删和顺序（含增删项内容，须整组选取）' : '顺序'), versions, (target, list) => {
      const current = new Map(targetList(target).map(row => [identity(row), row]))
      replace(target, list.map(row => names.has(identity(row)) ? current.get(identity(row))! : structuredClone(row)))
    }, compare, describe)
    for (const [key, name] of names) {
      visit(project(maps, map => map.get(key)!), name, target => targetList(target).find(row => identity(row) === key)!)
    }
  }

  function mergeBlock(blocks: Versions<EditableBlock>, name: string, targetBlock: (target: PageFields) => EditableBlock) {
    const { original, mine: local, latest: fresh } = blocks
    const path = 'layout/' + original.blockKey
    const label = '区段 · ' + name
    if (Object.values(blocks).some(block => block.blockType !== original.blockType || block.version !== 1 ||
      !['intro', 'richText', 'contentList', 'mediaFigure', 'contactInfo'].includes(block.blockType))) {
      add(path, label + '（区段格式不同或无法识别，须整组选取）', blocks, (target, chosen) => {
        const current = targetBlock(target)
        target.layout = target.layout.map(block => block === current ? structuredClone(chosen) : block)
      }, comparable)
      return
    }
    const sourceChanged = local.source !== fresh.source
    const positions = project(blocks, block => new Map((block.imageSlots ?? []).map(row => [addressKey(row),row])))
    for (const key of new Set(Object.values(positions).flatMap(map => [...map.keys()]))) {
      const values = project(positions,map => map.get(key))
      const position = values.mine ?? values.latest ?? values.original!
      const slot = position.slot === 'media' ? '配图' : position.slot === 'locations.left.media' ? '左侧图' : '右侧图'
      const lang = {shared:'本站共用',zh:'中文',en:'英文'}[position.scope]
      const device = {common:'通用',desk:'电脑',tablet:'平板',phone:'手机'}[position.device]
      add(path + '/imageSlots/' + key, [label,slot,lang,device].join(' · '),values,(target,value) => {
        const block = targetBlock(target)
        const rows = new Map((block.imageSlots ?? []).map(row => [addressKey(row),row]))
        if (value) rows.set(key,structuredClone(value))
        else rows.delete(key)
        block.imageSlots = [...rows.values()]
      },value => value,(row:ImagePlacement | undefined) => row ?
        {图片:row.unavailable ? '失效' : row.none ? '文字' : row.media ?? '继承',横向:row.x,纵向:row.y,替代文字:row.alt,素材版本:row.mediaVersion} : '继承')
    }
    if (sourceChanged) {
      add(path + '/source', label + ' · 来源与展示绑定（整组选取）',
        project(blocks, ({ source, items, catalogView }) => ({ source, items, catalogView })), (target, chosen) => {
          put(targetBlock(target), 'source', chosen.source)
          put(targetBlock(target), 'items', chosen.items)
          put(targetBlock(target), 'catalogView', chosen.catalogView)
        }, comparable)
    }
    for (const key of Object.keys(blockLabels) as (keyof EditableBlock)[]) {
      if (key === 'source' || key === 'items' || sourceChanged && key === 'catalogView') continue
      add(path + '/' + key, label + ' · ' + blockLabels[key], project(blocks, block => block[key]),
        (target, value) => put(targetBlock(target), key, value))
    }
    if (sourceChanged) return
    const itemsPath = path + '/items'
    const itemsLabel = label + ' · 手工条目'
    if (!original.items || !local.items || !fresh.items) {
      add(itemsPath, itemsLabel + '（整组选取）', project(blocks, block => block.items),
        (target, items) => put(targetBlock(target), 'items', items), comparable)
      return
    }
    collection(itemsPath, itemsLabel, project(blocks, block => block.items!), itemKey,
      item => item.label || '', target => targetBlock(target).items!, (items, itemName, targetItem) => {
        for (const key of ['label', 'pageId'] as const) {
          const itemLabel = itemsLabel + ' · ' + itemName + (key === 'label' ? ' · 链接文字' : ' · 目标页面')
          add(itemsPath + '/' + itemKey(items.original) + '/' + key, itemLabel, project(items, item => item[key]),
            (target, value) => put(targetItem(target), key, value))
        }
      })
  }

  collection('layout', '区段', project(pages, page => page.layout), block => block.blockKey || '',
    block => block.title || block.alt || '', target => target.layout, mergeBlock)
  return rows
}
