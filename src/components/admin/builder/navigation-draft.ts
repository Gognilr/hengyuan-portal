import { destinationKey, destinationKeys, type NavigationChoice, type NavigationRow } from '../../../lib/builder/navigation-contract'
import type { BuilderRequest, Locale } from './contracts'
import { same } from './merge'
import { api, requestKey } from './transport'
import { visibleText } from './site-translation'

// The local key survives sibling moves and reparenting. It is never sent as a
// new row ID. Level determines whether the extra text is a badge or a description.
export type MenuEntry = {
  key: string
  id?: string
  parent?: string
  destination: Pick<NavigationChoice, 'targetKind'|'href'|'pageId'|'moduleKey'|'targetSiteId'|'linkId'|'anchorKey'>
  label: string
  labelEn: string
  note: string
  noteEn: string
  hidden: boolean
}

export function draftRows(tree: NavigationRow[]): MenuEntry[] {
  const flatten = (row: NavigationRow, parent?: string): MenuEntry => ({
    id:row.id, key:row.id!, parent, destination:row, hidden:!!row.hidden,
    label:row.label, labelEn:row.labelEn ?? '',
    note:(parent ? row.description : row.badge) ?? '', noteEn:(parent ? row.descriptionEn : row.badgeEn) ?? '',
  })
  return tree.flatMap(row => [flatten(row), ...(row.children ?? []).map(child => flatten(child,row.id))])
}

export function newEntry(choice: NavigationChoice, parent?: string): MenuEntry {
  return { key:'new:' + requestKey(), parent, destination:choice, hidden:false,
    label:Array.from(choice.title).slice(0,24).join(''), labelEn:'', note:'', noteEn:'' }
}

export const siblings = (rows: MenuEntry[], parent?: string) => rows.filter(row => row.parent === parent)
export function positions(rows: MenuEntry[]) {
  return siblings(rows).flatMap((row,i) => {
    const path = '/site/navigation/' + i
    return [{ row, path, position:String(i + 1), hidden:row.hidden },
      ...siblings(rows,row.key).map((child,j) => ({ row:child, path:path + '/children/' + j,
        position:(i + 1) + '.' + (j + 1), hidden:row.hidden || child.hidden }))]
  })
}
export function moveEntry(rows: MenuEntry[], row: MenuEntry, step: -1|1) {
  const group = siblings(rows,row.parent)
  const other = group[group.indexOf(row) + step]
  return other ? rows.map(item => item === row ? other : item === other ? row : item) : rows
}
export function destinationOf(row: MenuEntry) {
  const { destination } = row
  const field = destinationKeys[destination.targetKind]
  return { targetKind:destination.targetKind, [field]:destination[field] }
}
const textChanged = (row: MenuEntry, base?: MenuEntry) =>
  row.labelEn.trim() !== (base?.labelEn ?? '') || row.noteEn.trim() !== (base?.noteEn ?? '')
export const needsEnglish = (rows: MenuEntry[], base: MenuEntry[]) =>
  rows.some(row => textChanged(row,base.find(old => old.key === row.key)))

function tree(rows: MenuEntry[], item: (row: MenuEntry) => Record<string,unknown>) {
  return siblings(rows).map(row => ({ ...item(row), children:siblings(rows,row.key).map(item) }))
}
export function chinese(rows: MenuEntry[]) {
  return tree(rows,row => ({
    ...(row.id && { id:row.id }), label:row.label.trim(), hidden:row.hidden,
    [row.parent ? 'description' : 'badge']:row.note.trim(), ...destinationOf(row),
  }))
}
function english(rows: MenuEntry[], base: MenuEntry[]) {
  return tree(rows,row => {
    const original = base.find(old => old.id === row.id)
    return { id:row.id, ...(row.labelEn.trim() && { label:row.labelEn.trim() }),
      ...(row.noteEn.trim() !== original?.noteEn && { [row.parent ? 'description' : 'badge']:row.noteEn.trim() }) }
  })
}

export function rowProblem(row: MenuEntry, base: MenuEntry[], choices: NavigationChoice[]) {
  const original = base.find(old => old.id && old.id === row.id)
  if (!visibleText(row.label)) return '请填写中文标题'
  if ((original?.labelEn || row.labelEn) && !visibleText(row.labelEn)) return '请填写英文标题，已有译名不能清空'
  if ([row.label,row.labelEn].some(v => Array.from(v.trim()).length > 24)) return '标题最多 24 个字'
  if ([row.note,row.noteEn].some(v => Array.from(v.trim()).length > (row.parent ? 240 : 24))) {
    return row.parent ? '说明最多 240 个字' : '角标最多 24 个字'
  }
  if (!choices.some(item => destinationKey(item) === destinationKey(row.destination))) return '原去向已不可选，请更换或移除入口'
}

export type MenuAttempt = { locale:Locale; command:BuilderRequest; revision?:number }
export function saveMenu(siteId: string, baseRevision: number, locale: Locale, rows: MenuEntry[], base: MenuEntry[]): MenuAttempt {
  return { locale, command:{ method:'PATCH', path:api + '/sites/' + siteId + '/draft',
    body:{ requestId:requestKey(), baseRevision, locale,
      changes:{ navigation:locale === 'zh' ? chinese(rows) : english(rows,base) } } } }
}

// Bind newly assigned IDs only after the entire saved tree, destinations, old IDs
// and order match. The next locale must use the freshly read revision and IDs.
export function rebind(base: MenuEntry[], input: MenuEntry[], actual: MenuEntry[], locale: Locale) {
  const order = positions(input)
  if (order.length !== actual.length) return
  const result: MenuEntry[] = []
  for (const [index, saved] of actual.entries()) {
    const { row, position } = order[index]
    const prior = row.id && base.find(v => v.id === row.id)
    if (!saved.id || (row.id ? row.id !== saved.id : base.some(old => old.id === saved.id)) ||
        !!saved.parent !== position.includes('.') || row.hidden !== saved.hidden ||
        destinationKey(row.destination) !== destinationKey(saved.destination) ||
        row.label.trim() !== saved.label || row.note.trim() !== saved.note ||
        (locale === 'en' && textChanged(row,saved)) ||
        (locale === 'zh' && (prior ? textChanged(saved,prior) : saved.labelEn || saved.noteEn))) return
    result.push({ ...saved, labelEn:row.labelEn.trim(), noteEn:row.noteEn.trim() })
  }
  return same(chinese(input.map(row => ({ ...row, id:undefined }))),
    chinese(result.map(row => ({ ...row, id:undefined })))) ? result : undefined
}
