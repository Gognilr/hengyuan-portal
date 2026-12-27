import type { PublicTechnical, PublicTechnicalSheet } from '../../lib/site/materials/technical-contract'
import type { Grade, GradeTable } from './roles/models'

type Column = PublicTechnicalSheet['columns'][number]
export type TechnicalSelection = {
  sheet?: PublicTechnicalSheet
  columns: Column[]
  diff?: '1'
  issue?: 'sheet' | 'column'
}

/** Resolve only within the current public product and language. An obsolete
 * sheet must never select a similarly named column from another sheet. */
export function selectTechnical(data: PublicTechnical | undefined, filters?: Readonly<Record<string, unknown>>,
  original?: GradeTable): TechnicalSelection | undefined {
  const sheets = data?.sheets ?? []
  const requested = filters?.sheet
  const input = filters?.column
  if (requested === undefined && input === undefined) {
    // Preserve the old table if present. Where there is only a new table,
    // resolve returning grade links by commercial code, never by column ID.
    const grades = filters?.grade
    if (!sheets.length) return
    if (Array.isArray(grades) ? grades.some(Boolean) : grades) {
      if (!original || original.state !== 'ready' || original.rows.length || !original.columns.length) return
      const matches = sheets.filter(sheet => original.columns.every(grade =>
        sheet.columns.some(c => c.kind === 'grade' && c.target === grade.gradeCode)))
      if (matches.length !== 1) return
      const sheet = matches[0]
      const columns = original.columns.flatMap(grade =>
        sheet.columns.filter(c => c.kind === 'grade' && c.target === grade.gradeCode))
      return { sheet, columns, diff: columns.length === 2 && filters?.diff === '1' ? '1' : undefined }
    }
  }
  const application = filters?.app
  const byApp = requested === undefined && input === undefined && typeof application === 'string'
    ? sheets.filter(sheet => sheet.columns.some(c => c.kind === 'application' && c.target === application)) : []
  const sheet = requested !== undefined ? sheets.find(s => s.id === requested)
    : input !== undefined && sheets.length !== 1 ? undefined : byApp.length === 1 ? byApp[0] : sheets[0]
  if (!sheet) return { columns: [], issue: 'sheet' }
  const columns: Column[] = []
  let issue: TechnicalSelection['issue']
  if (input === undefined) {
    const preferred = byApp.length === 1 && sheet.columns.find(c => c.kind === 'application' && c.target === application)
    if (preferred) columns.push(preferred)
    columns.push(...sheet.columns.filter(c => c !== preferred).slice(0, 2 - columns.length))
  } else {
    const available = new Map(sheet.columns.map(c => [c.id, c]))
    const ids = Array.isArray(input) ? input : [input]
    for (const id of ids) {
      // The native selector submits an empty second field for the single view.
      if (id === '' && columns.length === 1) continue
      const column = typeof id === 'string' && available.get(id)
      if (!column || columns.length === 2) {
        issue = 'column'
        continue
      }
      columns.push(column)
      available.delete(column.id)
    }
  }
  return {sheet, columns, issue: columns.length ? issue : 'column',
    diff: columns.length === 2 && filters?.diff === '1' ? '1' : undefined}
}

/** Column IDs are local to a sheet. Only an explicitly bound commercial
 * grade can become a product inquiry code, even if an application ID matches. */
export function technicalGrades(selection: TechnicalSelection, grades: readonly Grade[]) {
  const codes = new Set(grades.map(grade => grade.gradeCode))
  return [...new Set(selection.columns.flatMap(column =>
    column.kind === 'grade' && codes.has(column.target) ? [column.target] : []))]
}
