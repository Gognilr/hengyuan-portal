import type { Locale, PortalImage } from '@/lib/design/public-model'
import type { readIndustryProduct } from '@/lib/site/industry-read'
import { appendTechnicalSelection } from '../../../lib/site/module-path'
import type { PublicTechnical, PublicTechnicalSheet } from '@/lib/site/materials/technical-contract'
import type { Product } from '@/payload-types'
import type { TechnicalSelection } from '../technical-selection'
import type { CarbonLinks, CarbonRecord } from './model'
import type { ReactNode } from 'react'

export type Column = PublicTechnicalSheet['columns'][number]
export type Sample = PublicTechnical['samples'][number]
export type DetailProps = {
  product: Product
  industry: NonNullable<Awaited<ReturnType<typeof readIndustryProduct>>>
  lang: Locale
  sp: Readonly<Record<string, unknown>>
  cover?: PortalImage
  technical?: TechnicalSelection
  backHref: string
  links: CarbonLinks
  records: readonly CarbonRecord[]
  inquiryHref?: string
  children?: ReactNode
}

// Only select illustration and editorial copy for an already resolved record.
// Neither an application ID nor a grade / sample binding is derived from a label.
export function carbonUse(label?: string | null) {
  switch (label?.trim().toLowerCase()) {
    case '电极焦': case '电极用': case '石墨电极用': case '石墨电极本体': case '电极本体': case '电极本体用':
    case 'electrode': case 'electrode use': case 'for electrodes':
    case 'electrodes': case 'electrode body': case 'graphite electrodes': case 'electrode coke':
      return 'electrode' as const
    case '接头焦': case '接头用': case '石墨电极接头用': case '石墨电极接头': case '螺纹接头': case '螺纹接头用':
    case 'nipple': case 'nipple use': case 'for nipples': case 'joint coke':
    case 'nipples': case 'threaded nipple': case 'electrode nipples': case 'nipple coke':
      return 'nipple' as const
    case '负极焦': case '锂电负极': case '负极用': case '人造石墨用焦':
    case 'anode coke': case 'battery anodes': case 'battery anode': case 'anode': case 'anode use': case 'for anodes':
      return 'anode' as const
  }
}

export type Use = NonNullable<ReturnType<typeof carbonUse>>
export const useArt = {
  electrode: { big:'C-M34', small:'C-M38', zh:'电极焦', en:'Electrode coke', part:'石墨电极本体', partEn:'Electrode body' },
  nipple: { big:'C-M37', small:'C-M40', zh:'接头焦', en:'Nipple coke', part:'石墨电极接头', partEn:'Threaded nipple' },
  anode: { big:'C-M35', small:'C-M39', zh:'负极焦', en:'Anode coke', part:'锂电负极', partEn:'Battery anode' },
} as const
export const columnUse = (column?: Column) => column?.kind === 'application' ? carbonUse(column.label) : undefined

// Never infer a pair from the order of columns. Applications can be
// withdrawn or appear next to a commercial grade in the same sheet.
export function applicationPair(sheet:PublicTechnicalSheet) {
  const bodies = sheet.columns.filter(column => columnUse(column) === 'electrode')
  const nipples = sheet.columns.filter(column => columnUse(column) === 'nipple')
  return bodies.length === 1 && nipples.length === 1 ? [bodies[0],nipples[0]] : []
}

export function detailLink(href: string, values: Record<string, string | undefined>) {
  const [path, query] = href.split('#')[0].split('?')
  const params = new URLSearchParams(query)
  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value)
    else params.delete(key)
  }
  return path + (params.size ? '?' + params : '')
}

// Carry list filters separately from the library's own query and tabs.
// Return destinations always come from the current site and language.
export const sourceFilters = ['tab','category','use','app','q','kind','order','process','size','page','sample'] as const

export function sheetLink(href: string, sheet: PublicTechnicalSheet, columns: readonly Column[] = [], diff = false) {
  const [path, query] = href.split('#')[0].split('?')
  const params = new URLSearchParams(query)
  for (const key of ['sheet','column','diff','grade','zoom']) params.delete(key)
  appendTechnicalSelection(params, {sheet:sheet.id,column:columns.map(c => c.id),diff:diff ? '1' : undefined})
  return path + '?' + params + '#technical-sheet'
}

export function columnLabel(sheet: PublicTechnicalSheet, column: Column, lang: Locale) {
  const mixed = sheet.columns.some(c => c.kind !== column.kind)
  const label = column.kind === 'application' ? (lang === 'en' ? 'Application' : '用途') : (lang === 'en' ? 'Grade' : '牌号')
  const duplicate = sheet.columns.some(c => c.id !== column.id && c.label === column.label && c.kind === column.kind)
  return [mixed && label, column.label, duplicate && column.target].filter(Boolean).join(' · ')
}
