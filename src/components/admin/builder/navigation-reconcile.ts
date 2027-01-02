import { destinationKey } from '../../../lib/builder/navigation-contract'
import { same } from './merge'
import { chinese, draftRows, positions, type MenuEntry } from './navigation-draft'
import type { SiteBook } from './reader'
import { initialInputs, reconcileLanguages, type SiteInputs, type SiteLanguages, type TextRow } from './site-translation'

function menuText(book: SiteBook, rows: MenuEntry[]): SiteLanguages {
  const fields = positions(rows).flatMap(({ row, path, position }): TextRow[] => {
    const level = row.parent ? 2 : 1
    const label = (row.parent ? '二级入口 ' : '一级入口 ') + position.padStart(2, '0')
    const target = row.destination.href
    const term = book.translation?.terms?.find(item => item.zh === row.label.trim())?.en
    return [
      { path: path + '/label', label, level, target, limit: 24, zh: row.label, en: row.labelEn,
        suggestion: term && Array.from(term).length <= 24 ? term : undefined },
      { path: path + (row.parent ? '/description' : '/badge'), label: label + (row.parent ? '说明' : '角标'),
        level, target, limit: row.parent ? 240 : 24, zh: row.note, en: row.noteEn },
    ]
  })
  return { siteId: book.site.id, revision: book.site.revision, rows: fields }
}

// English-only saves also support non-page destinations, badges and child descriptions.
// Never align them by path until the slot identities, hierarchy and targets agree.
export function reconcileMenu(book: SiteBook, base: MenuEntry[], mine: MenuEntry[], latest: SiteBook) {
  if (!latest.navigation || !latest.navigationChoices || book.site.id !== latest.site.id ||
      book.site.revision >= latest.site.revision || book.site.state !== latest.site.state ||
      !latest.site.permissions.configure || !same(book.site.locales, latest.site.locales)) return
  const next = draftRows(latest.navigation)
  const shared = !same(chinese(base), chinese(mine))
  if (shared && !same(base, next)) return
  if (base.length !== next.length || base.some((row, i) => !row.id || row.id !== next[i].id ||
      row.parent !== next[i].parent || destinationKey(row.destination) !== destinationKey(next[i].destination) ||
      row.destination.href !== next[i].destination.href)) return
  const before = menuText(book, base)
  const values = initialInputs(shared ? before : menuText(book, mine))
  const plan = reconcileLanguages(before, menuText(latest, next), values)
  if (!plan) return
  const apply = (draft: SiteInputs) => shared ? mine : positions(next).map(({ row, path }) => ({
    ...row, labelEn: draft[path + '/label'], noteEn: draft[path + (row.parent ? '/description' : '/badge')],
  }))
  return { latest, next, plan, apply }
}

export function retryKind(status: number): 'timeout' | 'server-error' | undefined {
  if (status === 0 || status === 408) return 'timeout'
  if (status >= 500 && status < 600) return 'server-error'
}
