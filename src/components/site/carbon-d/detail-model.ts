import type { Locale, PortalImage } from '@/lib/design/public-model'
import type { readIndustryProduct } from '@/lib/site/industry-read'
import { r14ColumnUse, type CarbonUse } from '../../../lib/site/carbon-content'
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

export type Use = CarbonUse

// The application key belongs to its current product. Localized labels and
// column order never determine a material, a link, or a technical comparison.
export function carbonUse(applicationId?:string|null,technical?:PublicTechnical):Use|undefined {
  if (applicationId==='electrode' || applicationId==='nipple' || applicationId==='anode') return applicationId
  if (!applicationId || !technical) return
  const roles = new Set<Use>()
  for (const sheet of technical.sheets) for (const column of sheet.columns) {
    if (column.kind!=='application' || column.target!==applicationId) continue
    const role = column.r14Use ?? r14ColumnUse(sheet.id,column.id,technical.samples)
    if (role) roles.add(role)
  }
  if (roles.size===1) return [...roles][0]
}

export function facetUse(applicationId:string,records:readonly CarbonRecord[]) {
  const roles = records.flatMap(row=>carbonUse(applicationId,row.technical) ?? [])
  return carbonUse(applicationId) ?? (roles.length===1 ? roles[0] : undefined)
}

export const useArt = {
  electrode: { big:'C-M34', small:'C-M38', zh:'电极焦', en:'Electrode coke', part:'石墨电极本体', partEn:'Electrode body' },
  nipple: { big:'C-M37', small:'C-M40', zh:'接头焦', en:'Nipple coke', part:'石墨电极接头', partEn:'Threaded nipple' },
  anode: { big:'C-M35', small:'C-M39', zh:'负极焦', en:'Anode coke', part:'锂电负极', partEn:'Battery anode' },
} as const
export function columnUse(column?:Column,sheetId?:string,samples:readonly Sample[]=[]) {
  if (column?.kind==='application') {
    return carbonUse(column.target) ?? column.r14Use ?? (sheetId ? r14ColumnUse(sheetId,column.id,samples) : undefined)
  }
}

// Never infer a pair from the order of columns. Applications can be
// withdrawn or appear next to a commercial grade in the same sheet.
export function applicationPair(sheet:PublicTechnicalSheet,samples:readonly Sample[]=[]) {
  const bodies = sheet.columns.filter(column => columnUse(column,sheet.id,samples) === 'electrode')
  const nipples = sheet.columns.filter(column => columnUse(column,sheet.id,samples) === 'nipple')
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
