import type { Locale, PageSummary, SiteContext } from './contracts'
import { isObject, isRevision } from './transport'
import type { Term } from '../../../lib/builder/settings-contract'

type Child = { id: string; label: string; pageId: number }
type Menu = Child & { children: Child[] }
type Slot = Pick<Child, 'id' | 'pageId'>
type Structure = Slot & { children: Slot[] }
export type SiteTranslation = {
  terms?: Term[]
  locale: Locale
  name: string
  shortName: string
  navigation?: Menu[]
}
export type TextRow = {
  suggestion?: string
  path: string
  label: string
  limit: number
  zh: string
  en: string
  level: 0 | 1 | 2
  target?: string
}
export type SiteLanguages = {
  siteId: string
  revision: number
  rows: TextRow[]
  navigation?: Structure[]
}
export type SiteInputs = Record<string, string>

function readNavigation(input: unknown, pages: PageSummary[]): Menu[] | undefined {
  if (!Array.isArray(input) || input.length > 12) return
  const ids = new Set<string>()
  function item(value: unknown): Child | undefined {
    if (!isObject(value) || typeof value.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(value.id) ||
        ids.has(value.id) || typeof value.label !== 'string' || !isRevision(value.pageId) ||
        !pages.some(page => Number(page.id) === value.pageId)) return
    ids.add(value.id)
    return { id: value.id, label: value.label, pageId: value.pageId }
  }
  const rows: Menu[] = []
  for (const value of input) {
    const parent = item(value)
    if (!parent || !isObject(value) || !Array.isArray(value.children) || value.children.length > 8) return
    const children: Child[] = []
    for (const raw of value.children) {
      const child = item(raw)
      if (!child || !isObject(raw) || raw.children != null) return
      children.push(child)
    }
    rows.push({ ...parent, children })
  }
  return rows
}

export function siteTranslation(input: unknown, site: SiteContext, pages: PageSummary[], locale: Locale): SiteTranslation | undefined {
  if (!site.permissions.configure || !site.locales.includes('en') || !isObject(input) || input.locale !== locale ||
      input.revision !== site.revision ||
      typeof input.name !== 'string' || typeof input.shortName !== 'string') return
  const terms = Array.isArray(input.terms) ? input.terms.filter((row): row is Term =>
    isObject(row) && typeof row.zh === 'string' && typeof row.en === 'string') : undefined
  return { locale, name: input.name, shortName: input.shortName, navigation: readNavigation(input.navigation, pages), terms }
}

const menuPath = (index: number) => '/site/navigation/' + index
const labelPath = (path: string, child?: number) => path + (child == null ? '' : '/children/' + child) + '/label'
const sameChild = (a: Slot, b: Slot) => a.id === b.id && a.pageId === b.pageId
function sameMenu(a: Structure[], b: Structure[]) {
  return a.length === b.length && a.every((row, i) =>
    sameChild(row, b[i]) && row.children.length === b[i].children.length &&
    row.children.every((child, j) => sameChild(child, b[i].children[j])))
}

/** Both projections must already belong to the same site and revision. Never
 * match translated rows by their label, path or array position alone. */
export function pairLanguages(site: SiteContext, pages: PageSummary[], zh?: SiteTranslation, en?: SiteTranslation): SiteLanguages | undefined {
  if (!zh || !en || zh.locale !== 'zh' || en.locale !== 'en') return
  const rows: TextRow[] = [
    { path: '/site/name', label: '站点名称', limit: 120, zh: zh.name, en: en.name, level: 0 },
    { path: '/site/shortName', label: '站点简称', limit: 32, zh: zh.shortName, en: en.shortName, level: 0 },
  ]
  const snapshot: SiteLanguages = { siteId: site.id, revision: site.revision, rows }
  const source = zh.navigation
  const target = en.navigation
  const suggest = () => {
    for (const row of rows) {
      const suggestion = en.terms?.find(term => term.zh === row.zh.trim())?.en
      if (suggestion && Array.from(suggestion).length <= row.limit) row.suggestion = suggestion
    }
    return snapshot
  }
  if (!source || !target || !sameMenu(source, target)) return suggest()
  snapshot.navigation = target.map(({ id, pageId, children }) => ({
    id, pageId, children: children.map(child => ({ id: child.id, pageId: child.pageId })),
  }))
  const links = new Map(pages.map(page => [Number(page.id), page.role === 'home' ? '/' : '/' + page.slug]))
  source.forEach((menu, i) => {
    const path = menuPath(i)
    rows.push({ path: labelPath(path), label: '一级入口 ' + (i + 1), level: 1, limit: 24,
      target: links.get(menu.pageId), zh: menu.label, en: target[i].label })
    menu.children.forEach((child, j) => rows.push({
      path: labelPath(path, j), label: '二级入口 ' + (i + 1) + '.' + (j + 1), level: 2, limit: 24,
      target: links.get(child.pageId), zh: child.label, en: target[i].children[j].label,
    }))
  })
  return suggest()
}

export const initialInputs = (snapshot: SiteLanguages): SiteInputs =>
  Object.fromEntries(snapshot.rows.map(field => [field.path, field.en]))
export const visibleText = (text: string) =>
  text.replace(/[\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}]/gu, '').length > 0
export const changed = (row: TextRow, value: string) => value !== row.en && value.trim() !== row.en

export function invalidInput(row: TextRow, value: string) {
  if (!changed(row, value)) return ''
  if (!visibleText(row.zh)) return '请先核对中文原文'
  if (!visibleText(value)) return row.en ? '不能清空现有译文' : '请填写可见文字'
  if (Array.from(value.trim()).length > row.limit) return '最多 ' + row.limit + ' 个字符'
  if (/[\uD800-\uDFFF\p{Cc}\p{Bidi_Control}]/u.test(value.trim())) return '请删除控制字符或不完整字符'
  return ''
}

/** Explicit output allow-list. Existing row IDs identify every original slot;
 * never round-trip the source, URLs, targets, a slug, metadata or a new ID. */
export function translationChanges(snapshot: SiteLanguages, values: SiteInputs) {
  const amendments = new Map<string, string>()
  for (const row of snapshot.rows) {
    const value = values[row.path]
    if (typeof value !== 'string' || invalidInput(row, value)) return
    if (changed(row, value)) amendments.set(row.path, value.trim())
  }
  if (!amendments.size) return
  const name = amendments.get('/site/name')
  const shortName = amendments.get('/site/shortName')
  const navigation = snapshot.navigation
  const labels = (id: string, path: string) => {
    const label = amendments.get(path)
    return label ? { id, label } : { id }
  }
  return {
    ...(name ? { name } : {}),
    ...(shortName ? { shortName } : {}),
    ...(navigation && [...amendments.keys()].some(key => key.startsWith('/site/navigation/')) ? {
      navigation: navigation.map((parent, i) => ({
        ...labels(parent.id, labelPath(menuPath(i))),
        children: parent.children.map((child, j) => labels(child.id, labelPath(menuPath(i), j))),
      })),
    } : {}),
  }
}

/** Reconcile a successful write against the actual English projection,
 * including untouched labels. Never infer read-back from a revision alone. */
export function matchesEnglishReadback(expected: SiteLanguages, site: SiteContext, en?: SiteTranslation) {
  if (!en || en.locale !== 'en' || expected.siteId !== site.id || site.revision !== expected.revision ||
      !site.permissions.configure || !site.locales.includes('en')) return false
  const values = initialInputs(expected)
  if (values['/site/name'] !== en.name || values['/site/shortName'] !== en.shortName) return false
  if (!expected.navigation) return true // Only the names were available in this projection.
  if (!en.navigation || !sameMenu(expected.navigation, en.navigation)) return false
  return en.navigation.every((row, i) => values[labelPath(menuPath(i))] === row.label &&
    row.children.every((child, j) => values[labelPath(menuPath(i), j)] === child.label))
}

export type Reconciliation = {
  latest: SiteLanguages
  draft: SiteInputs
  changes: { original: TextRow; latest: TextRow; mine: string; conflict: boolean }[]
}

/** If a row moved or changed target, position-based reconciliation is unsafe.
 * A changed Chinese source also requires an explicit review of local English. */
export function reconcileLanguages(
  original: SiteLanguages, latest: SiteLanguages, values: SiteInputs,
): Reconciliation | undefined {
  if (original.siteId !== latest.siteId || latest.revision <= original.revision ||
      original.rows.length !== latest.rows.length || !!original.navigation !== !!latest.navigation ||
      (original.navigation && latest.navigation && !sameMenu(original.navigation, latest.navigation))) return
  const result: Reconciliation = { latest, draft: initialInputs(latest), changes: [] }
  for (const [i, row] of original.rows.entries()) {
    const fresh = latest.rows[i]
    if (row.path !== fresh.path || row.target !== fresh.target) return
    const mine = values[row.path]
    const edited = changed(row, mine) && mine.trim() !== fresh.en
    const remote = row.en !== fresh.en || row.zh !== fresh.zh
    if (edited && !remote) result.draft[row.path] = mine
    if (remote || edited) result.changes.push({ original: row, latest: fresh, mine, conflict: edited && remote })
  }
  return result
}
