import { hasAsciiControl } from '../../ascii-controls'
import type { TechnicalCell, TechnicalMethod, TechnicalSheet } from './technical-contract'
import { technicalDraft } from './technical-validation'
import { parseTechnicalValue, validTechnicalValue } from './technical-values'

const fields = ['表标识', '表版本', '行标识', '列标识', '原文', '单位', '方法标识', '方法版本', '空缺原因']
export const technicalHeader = fields.join('\t')
const maxBytes = 2 * 1024 * 1024
const maxCells = 200 * 24
type Report = { issues: string[]; changes: string[]; sheet?: TechnicalSheet }
const rejected = (issue: string): Report => ({ issues: [issue], changes: [] })

// IDs cannot contain tabs. A localized name or a visible position is never a key.
const position = (rowId: string, columnId: string) => rowId + '\t' + columnId
function indexSheet(sheet: TechnicalSheet, methods: TechnicalMethod[]) {
  if (!technicalDraft({ sheets: [sheet], methods, samples: [], references: [] }) ||
      !sheet.version.trim() || !sheet.columns.length || !sheet.rows.length) return
  const methodById = new Map(methods.map(m => [m.id, m]))
  const columns = new Set(sheet.columns.map(c => c.id))
  if (methodById.size !== methods.length || columns.size !== sheet.columns.length ||
      new Set(sheet.columns.map(c => position(c.kind, c.target))).size !== columns.size ||
      new Set(sheet.rows.map(r => r.id)).size !== sheet.rows.length) return
  const cells = new Map<string, { name: string; cell: TechnicalCell }>()
  for (const row of sheet.rows) {
    if (row.cells.length !== columns.size) return
    for (const cell of row.cells) {
      const key = position(row.id, cell.columnId)
      if (!columns.has(cell.columnId) || cells.has(key)) return
      cells.set(key, { name: row.name.zh.trim() || row.id, cell })
    }
  }
  return { methodById, cells }
}

function safeFields(values: string[]) {
  return values.every((value, index) => {
    if (/[\p{Cs}\p{Cf}\p{Zl}\p{Zp}\uFFFD]|<[/!?\p{L}]/u.test(value)) return false
    if (index === 5 && value === '-') return true
    if (!/^[\s'"]*[=+@＝＋＠－-]/u.test(value)) return true
    // Preserve signed measurements and explicit equality, but never accept
    // spreadsheet expressions in any field, including the free-text reason.
    if (index !== 4 || /[()!|;'"[\]{}]/u.test(value)) return false
    const parsed = parseTechnicalValue(value, values[5])
    return !!parsed && parsed.operator !== 'text' && parsed.operator !== 'missing'
  })
}

/** A long-form table. Removing a line leaves that cell untouched. */
export function technicalTemplate(sheet: TechnicalSheet, methods: TechnicalMethod[]): string {
  const base = indexSheet(sheet, methods)
  if (!base) return technicalHeader
  const lines = [technicalHeader]
  for (const row of sheet.rows) {
    for (const cell of row.cells) {
      const method = base.methodById.get(cell.methodId)
      const values = [sheet.id, sheet.version, row.id, cell.columnId, cell.raw, cell.unit,
        cell.methodId, method?.version ?? '', cell.missingReason]
      if (!safeFields(values)) return technicalHeader
      lines.push(values.join('\t'))
    }
  }
  return lines.join('\n')
}

const describe = (cell: TechnicalCell) => cell.operator === 'missing'
  ? '未提供（' + cell.missingReason + '）' : cell.raw

/** Stage edits against one existing sheet. No partial proposal escapes on error. */
export function preflightTechnicalImport(sheet: TechnicalSheet, tsv: string, methods: TechnicalMethod[]): Report {
  if (typeof tsv !== 'string' || tsv.length > maxBytes || new TextEncoder().encode(tsv).length > maxBytes) {
    return rejected('请使用不超过 2 MiB 的 UTF-8 制表符文本。')
  }
  const text = tsv.replace(/^\uFEFF/u, '').replaceAll('\r\n', '\n').replace(/\n$/, '')
  if (hasAsciiControl(text, 'TAB+LF')) return rejected('表格含控制字符，请使用制表符分列、换行分行。')
  const lines = text.split('\n', maxCells + 2)
  if (lines[0] !== technicalHeader || lines.length < 2) return rejected('请带入当前表，保留完整首行并填写需更新的单元格。')
  if (lines.length > maxCells + 1) return rejected('每次最多导入 200 行指标、24 列，共 4800 格。')
  const base = indexSheet(sheet, methods)
  if (!base) return rejected('请先核对当前表的版本、行列标识、单元格及方法标识，保持标识唯一。')

  const seen = new Set<string>()
  const edits = new Map<string, TechnicalCell>()
  const issues: string[] = []
  const changes: string[] = []
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split('\t', fields.length + 1)
    const warn = (reason: string) => issues.push('第 ' + (i + 1) + ' 行，' + reason)
    if (values.length !== fields.length || !safeFields(values)) {
      warn('请按首行列数填写纯文本，不能包含公式、标记或异常字符。')
      continue
    }
    const [sheetId, version, rowId, columnId, raw, unit, methodId, edition, missingReason] = values
    if (sheetId !== sheet.id || version !== sheet.version) {
      warn('表标识或表版本不符，请从当前表重新带入。')
      continue
    }
    const key = position(rowId, columnId)
    const entry = base.cells.get(key)
    if (!entry || seen.has(key)) {
      warn(entry ? '同一单元格重复，请只保留一行。' : '找不到该行列标识对应的单元格。')
      continue
    }
    seen.add(key)
    const { cell, name } = entry
    if (unit !== cell.unit) {
      warn('单位不符，请保留原单位' + (cell.unit ? '“' + cell.unit + '”' : '空白') + '。')
      continue
    }
    const method = base.methodById.get(cell.methodId)
    if (methodId !== cell.methodId || edition !== (method?.version ?? '') ||
        (methodId && (!method || !method.code.trim() || !method.source.trim() || method.conflict))) {
      warn('方法标识、版本或依据有冲突，请先核对检测方法。')
      continue
    }
    const parsed = parseTechnicalValue(raw, unit)
    if (!parsed || !validTechnicalValue(cell, cell.unit)) {
      warn('请核对原文与单位、比较符、数值、精度和区间两端。')
      continue
    }
    if (missingReason.length > 256 || (parsed.operator === 'missing') !== !!missingReason.trim()) {
      warn('仅在缺值时填写空缺原因，最多 256 个字符。')
      continue
    }
    if (cell.raw === raw && cell.missingReason === missingReason) continue
    const next = { ...cell, ...parsed, missingReason }
    edits.set(key, next)
    changes.push(name + ' / ' + columnId + '　原值 ' + describe(cell) + '，改为 ' + describe(next))
  }
  if (issues.length) return { issues, changes: [] }
  const rows = sheet.rows.map(row => ({
    ...row, cells: row.cells.map(cell => edits.get(position(row.id, cell.columnId)) ?? cell),
  }))
  return { issues, changes, sheet: { ...sheet, rows } }
}
