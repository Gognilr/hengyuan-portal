import type { EditableBlock, PageFields } from './contracts'

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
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

export function changesBetween(before: PageFields, after: PageFields) {
  const next: Partial<PageFields> = {}
  if (before.title !== after.title) next.title = after.title
  if (before.slug !== after.slug) next.slug = after.slug
  if (before.leadMode !== after.leadMode) next.leadMode = after.leadMode
  if (!same(before.layout, after.layout)) next.layout = after.layout
  return next
}

const blockLabels: Partial<Record<keyof EditableBlock, string>> = {
  body: '正文', title: '标题', variant: '版式', hidden: '是否隐藏', media: '配图', alt: '替代文字',
  items: '手工条目', targetPageId: '目标页面', source: '来源', limit: '数量', motion: '动效',
  tone: '色调', density: '密度', focalX: '横向焦点', focalY: '纵向焦点',
  mobileFocalX: '手机横向焦点', mobileFocalY: '手机纵向焦点', mobileMedia: '手机配图',
}

/** Match by stable identity. Never combine two reorders by array index, replace
 * a concurrent deletion, or recursively rewrite a proprietary rich-text shape. */
export function differences(base: PageFields, mine: PageFields, latest: PageFields): Difference[] {
  const rows: Difference[] = []
  function add(row: Difference) {
    if (same(row.mine, row.latest)) return
    if (same(row.original, row.mine)) row.initial = 'latest'
    if (same(row.original, row.latest)) row.initial = 'mine'
    rows.push(row)
  }
  function field<K extends keyof PageFields>(key: K, label: string) {
    add({ key, label, original: base[key], mine: mine[key], latest: latest[key],
      write: (target, choice) => { target[key] = (choice === 'mine' ? mine : latest)[key] } })
  }
  field('title', '页面标题')
  field('slug', '页面路径')
  field('leadMode', '首屏布局')
  const identity = (page: PageFields) => page.layout.map(b => [b.blockKey, b.blockType, b.version, b.id])
  if (!same(identity(base), identity(mine)) || !same(identity(base), identity(latest))) {
    field('layout', '区块顺序与完整内容（结构已改变，须整组选取）')
    return rows
  }
  for (const [i, block] of base.layout.entries()) {
    const local = mine.layout[i]
    const fresh = latest.layout[i]
    const keys = new Set([...Object.keys(block), ...Object.keys(local), ...Object.keys(fresh)]) as Set<keyof EditableBlock>
    for (const key of keys) {
      add({
        key: 'layout/' + block.blockKey + '/' + key, label: (block.title || block.blockKey) + ' · ' + (blockLabels[key] ?? key),
        original: block[key], mine: local[key], latest: fresh[key],
        write: (target, choice) => {
          const chosen = choice === 'mine' ? local : fresh
          if (chosen[key] === undefined) delete target.layout[i][key]
          else Object.assign(target.layout[i], { [key]: chosen[key] })
        },
      })
    }
  }
  return rows
}
