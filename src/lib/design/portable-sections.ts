import type { HonorsCredentialsBlock, ResourceSearchBlock, SpecComparisonBlock } from './block-contracts'
import type { PublicTechnicalSheet } from '../site/materials/technical-contract'
import { validGradeCode } from '../site/materials/grade-matrix'
import { appendTechnicalSelection } from '../site/module-path'
import { fileCategories } from '../trust/document-policy'

export type Specification = Pick<SpecComparisonBlock, 'productId' | 'sheetId' | 'columnIds'>
export type CredentialCategory = HonorsCredentialsBlock['categories'][number]
export const credentialCategories = {iso:'体系认证',license:'行政许可',patent:'专利',honor:'荣誉'} satisfies Record<CredentialCategory,string>
export function validCredentials(values:unknown):values is CredentialCategory[] {
  return Array.isArray(values) && values.length>0 && values.length<=4 && new Set(values).size===values.length &&
    Array.from(values).every(v=>typeof v==='string' && Object.hasOwn(credentialCategories,v))
}

export function specificationLink(path:string, sheet:PublicTechnicalSheet, start=0) {
  const [route, search] = path.split('?')
  const query = new URLSearchParams(search)
  appendTechnicalSelection(query,{sheet:sheet.id,column:sheet.columns.slice(start,start+2).map(c=>c.id)})
  return route+'?'+query+'#technical-sheet'
}

export type DocumentCategory = ResourceSearchBlock['docCategories'][number]

export function isSpecification(value: unknown): value is Specification {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 3) return false
  const { productId, sheetId, columnIds } = value as Partial<Specification>
  return typeof productId === 'string' && /^[1-9]\d*$/.test(productId) && Number.isSafeInteger(+productId) &&
    validGradeCode(sheetId) && Array.isArray(columnIds) && columnIds.length >= 2 && columnIds.length <= 4 &&
    Array.from(columnIds).every(validGradeCode) && new Set(columnIds).size === columnIds.length
}

export function isDocumentCategory(value: unknown): value is DocumentCategory {
  return typeof value === 'string' && Object.hasOwn(fileCategories, value)
}

export function validCategories(values: unknown): values is DocumentCategory[] {
  return Array.isArray(values) && values.length > 0 && values.length <= Object.keys(fileCategories).length &&
    Array.from(values).every(isDocumentCategory) && new Set(values).size === values.length
}

// Preserve the selection order across translations. A retired column never borrows the
// value at its old position. Only the chosen public rows and cells enter the page DTO.
export function selectedSpecifications(ref: Specification, sheets?: readonly PublicTechnicalSheet[]) {
  const sheet = sheets?.find(row => row.id === ref.sheetId)
  if (!sheet) return
  const columns = ref.columnIds.flatMap(id => sheet.columns.find(column => column.id === id) ?? [])
  if (!columns.length) return
  const rows = sheet.rows.slice(0, 6).map(row => ({
    ...row, cells: row.cells.filter(cell => columns.some(column => column.id === cell.columnId)),
  }))
  if (rows.length) return { ...sheet, columns, rows }
}
