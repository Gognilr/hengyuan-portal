import { hasAsciiControl } from '../../ascii-controls'

export type GradeEntry = { gradeCode: string; value: string }
type RawValue = { value?: unknown } | null | undefined
type GradeHeader = { gradeCode?: unknown; gradeTag?: unknown }
type RawRow = {
  id?: unknown
  indicator?: unknown
  unit?: unknown
  method?: unknown
  valueMode?: unknown
  gradeValues?: readonly RawValue[] | null
  gradeEntries?: readonly unknown[] | null
}
type Id = string | number
export type RawMatrix = {
  productId: Id
  revision: string
  grades?: readonly GradeHeader[] | null
  specMatrix?: readonly RawRow[] | null
}

/**
 * Construct only in the trusted migration/read adapter, after resolving the
 * original saved grade order and matching product and row versions. Never take
 * this proof from displayed headers, a newer grade list or the editor's JSON.
 */
export type LegacyMatrixProof = {
  productId: Id
  revision: string
  savedGradeCodes: readonly string[]
  rows: readonly { id: string; gradeValues?: readonly RawValue[] | null }[]
}

function text(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() !== '' ? v : undefined
}
function optional(v: unknown): string | null | undefined {
  return v == null ? null : typeof v === 'string' ? v : undefined
}
export function validGradeCode(v: unknown): v is string {
  // No alias guessing, normalization, rewriting, or index lookup outside a verified legacy snapshot.
  return typeof v === 'string' && v.length > 0 && v.length <= 128 && v.trim() === v &&
    !hasAsciiControl(v)
}
function codes(values: readonly unknown[]): string[] | undefined {
  if (!Array.isArray(values)) return
  const found: string[] = []
  for (const value of values) {
    if (!validGradeCode(value) || found.includes(value)) return
    found.push(value)
  }
  return found
}

/** A repeated header is ambiguous even if its visible label is identical. */
export function gradeOptions(headers?: readonly GradeHeader[] | null) {
  const counts = new Map<string,number>()
  for (const h of headers ?? []) {
    if (validGradeCode(h?.gradeCode)) counts.set(h.gradeCode, (counts.get(h.gradeCode) ?? 0) + 1)
  }
  return (headers ?? []).flatMap(h => validGradeCode(h?.gradeCode) && counts.get(h.gradeCode) === 1
    ? [{ gradeCode: h.gradeCode, gradeTag: optional(h.gradeTag) ?? null }] : [])
}

type Grade = ReturnType<typeof gradeOptions>[number]
export function selectedGrades(grades: readonly Grade[], requested: readonly unknown[]) {
  const available = new Map(grades.map(g => [g.gradeCode, g]))
  const selected: Grade[] = []
  for (const value of requested) {
    if (!validGradeCode(value)) continue
    const grade = available.get(value)
    if (!grade) continue
    selected.push(grade)
    available.delete(value)
    if (selected.length === 2) break
  }
  return selected
}

type Value = { ok: true; value: string | null } | { ok: false }
function legacyValue(item: unknown): Value {
  if (item == null) return { ok: true, value: null }
  if (typeof item !== 'object' || Array.isArray(item) || !Object.hasOwn(item, 'value')) return { ok: false }
  const v = (item as { value?: unknown }).value
  if (v == null || v === '' || (typeof v === 'string' && !v.trim())) return { ok: true, value: null }
  // Existing storage is text. Do not silently coerce unexpected database types.
  return typeof v === 'string' ? { ok: true, value: v } : { ok: false }
}

type Reason = 'INVALID_HEADERS' | 'LEGACY_PROOF_REQUIRED' | 'LEGACY_PROOF_MISMATCH' |
  'INVALID_ROW' | 'INVALID_ROW_MODE' | 'INVALID_CELL' | 'UNKNOWN_GRADE' | 'DUPLICATE_CELL'
type StableRow = {
  id: string; indicator: string; unit: string | null; method: string | null
  valueMode: 'gradeEntries'; gradeEntries: GradeEntry[]
}
type Checked = { ok: true; rows: StableRow[]; grades: { gradeCode: string; gradeTag: string | null }[] } |
  { ok: false; reason: Reason; rowId?: string; retainLegacyRead: true }
const blocked = (reason: Reason, rowId?: string): Checked => ({ ok: false, reason, rowId, retainLegacyRead: true })

function matchProof(matrix: RawMatrix, currentCodes: string[], proof: LegacyMatrixProof | undefined) {
  if (!proof || !matrix.revision || String(proof.productId) !== String(matrix.productId) ||
      proof.revision !== matrix.revision || !Array.isArray(proof.rows)) return
  const order = codes(proof.savedGradeCodes)
  if (!order || order.length !== currentCodes.length || order.some(g => !currentCodes.includes(g))) return
  const rows = new Map<string, LegacyMatrixProof['rows'][number]>()
  for (const row of proof.rows) {
    if (!row || !text(row.id) || rows.has(row.id)) return
    rows.set(row.id, row)
  }
  return { order, rows }
}

function differs(a: readonly RawValue[], b: readonly RawValue[]) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return true
  for (let i = 0; i < a.length; i++) {
    const x = legacyValue(a[i]), y = legacyValue(b[i])
    if (!x.ok || !y.ok || Object.hasOwn(a, i) !== Object.hasOwn(b, i)) return true
    const av = a[i], bv = b[i]
    if (av == null || bv == null ? av !== bv : av.value !== bv.value) return true
  }
  return false
}

function newEntries(raw: readonly unknown[], all: string[]) {
  const entries: GradeEntry[] = []
  const used = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { reason: 'INVALID_CELL' as const }
    const { gradeCode, value } = item as Record<string, unknown>
    if (!validGradeCode(gradeCode) || !all.includes(gradeCode)) return { reason: 'UNKNOWN_GRADE' as const }
    if (used.has(gradeCode)) return { reason: 'DUPLICATE_CELL' as const }
    used.add(gradeCode)
    // New format uses an absent entry for unprovided values, not empty placeholders.
    if (typeof value !== 'string' || !value.trim()) return { reason: 'INVALID_CELL' as const }
    entries.push({ gradeCode, value })
  }
  return { entries }
}

function checkedRows(matrix: RawMatrix, proof?: LegacyMatrixProof): Checked {
  const heads = matrix.grades ?? []
  if (!Array.isArray(heads)) return blocked('INVALID_HEADERS')
  const all = codes(heads.map(h => h?.gradeCode))
  if (!all || heads.some(h => optional(h?.gradeTag) === undefined)) return blocked('INVALID_HEADERS')
  const grades = all.map((gradeCode, i) => ({ gradeCode, gradeTag: optional(heads[i].gradeTag) ?? null }))
  const rows = matrix.specMatrix ?? []
  if (!Array.isArray(rows)) return blocked('INVALID_ROW')
  const hasLegacy = rows.some(row => row?.valueMode == null || row.valueMode === 'gradeValues')
  const legacy = hasLegacy ? matchProof(matrix, all, proof) : undefined
  if (hasLegacy && !legacy) return blocked(proof ? 'LEGACY_PROOF_MISMATCH' : 'LEGACY_PROOF_REQUIRED')
  if (legacy && legacy.rows.size !== rows.filter(row => row?.valueMode == null || row.valueMode === 'gradeValues').length) {
    return blocked('LEGACY_PROOF_MISMATCH')
  }
  const result: StableRow[] = []
  const used = new Set<string>()
  for (const row of rows) {
    const id = text(row?.id), indicator = text(row?.indicator)
    if (!row || !id || !indicator || used.has(id)) return blocked('INVALID_ROW', id)
    used.add(id)
    const unit = optional(row.unit), method = optional(row.method)
    if (unit === undefined || method === undefined) return blocked('INVALID_ROW', id)
    let gradeEntries: GradeEntry[]
    if (row.valueMode === 'gradeEntries') {
      if (!Array.isArray(row.gradeEntries ?? []) || !Array.isArray(row.gradeValues ?? []) ||
          row.gradeValues?.length) return blocked('INVALID_ROW_MODE', id)
      const read = newEntries(row.gradeEntries ?? [], all)
      if (read.reason) return blocked(read.reason, id)
      gradeEntries = read.entries
    } else if (legacy && (row.valueMode == null || row.valueMode === 'gradeValues')) {
      if (row.gradeEntries != null && (!Array.isArray(row.gradeEntries) || row.gradeEntries.length)) {
        return blocked('INVALID_ROW_MODE', id)
      }
      const saved = legacy.rows.get(id)
      const old = row.gradeValues ?? []
      if (!saved || differs(old, saved.gradeValues ?? [])) return blocked('LEGACY_PROOF_MISMATCH', id)
      // P07 permits an omitted tail only when the complete stored row and
      // its proof agree on the shorter length and every original position.
      // Never infer an order from the display headers or pad the saved row.
      if (old.length > legacy.order.length) return blocked('INVALID_CELL', id)
      if (old.length < legacy.order.length &&
          (!Array.isArray(row.gradeValues) || !Array.isArray(saved.gradeValues))) {
        return blocked('LEGACY_PROOF_MISMATCH', id)
      }
      gradeEntries = []
      for (let i = 0; i < old.length; i++) {
        const read = legacyValue(old[i])
        if (!read.ok) return blocked('INVALID_CELL', id)
        if (read.value !== null) gradeEntries.push({ gradeCode: legacy.order[i], value: read.value })
      }
    } else return blocked('INVALID_ROW_MODE', id)
    result.push({ id, indicator, unit, method, valueMode: 'gradeEntries', gradeEntries })
  }
  return { ok: true, rows: result, grades }
}

/** Returns a whole-matrix write proposal. The caller must version-check and
 * preserve all old gradeValues and docs. No inference of missing pairs. */
export function convertLegacySpec(matrix: RawMatrix, proof: LegacyMatrixProof) {
  return checkedRows(matrix, proof)
}

function columnsFor(grades: Grade[], requested: unknown) {
  return Array.isArray(requested) && requested.length ? selectedGrades(grades, requested) : grades.slice(0, 2)
}

function cellsFor(columns: Grade[], entries: GradeEntry[]) {
  const values = new Map(entries.map(({ gradeCode, value }) => [gradeCode, value]))
  return columns.map(({ gradeCode }) => {
    const value = values.get(gradeCode)
    return value === undefined ? { gradeCode, state: 'not-provided' as const }
      : { gradeCode, state: 'provided' as const, value }
  })
}

export type OriginalValues = {
  reason: Reason
  values: { gradeCode?: string; value: string | number | null }[]
}
// Invalid storage types cannot be converted. A finite numeric original can
// still be read as recorded, including zero, without inventing a text cell.
function originalValue(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : text(value) ?? null
}
type GradeRow = {
  id: string; indicator: string; unit: string | null; method: string | null
  cells: ReturnType<typeof cellsFor>
  original?: OriginalValues
}

export function materialGradeTable(matrix: RawMatrix, requested: unknown, proof?: LegacyMatrixProof) {
  const checked = checkedRows(matrix, proof)
  if (!checked.ok) return { state: 'needs-review' as const, ...checked }
  const { grades, rows } = checked
  const columns = columnsFor(grades, requested)
  return {
    state: grades.length ? 'ready' as const : 'no-grades' as const,
    columns,
    rows: rows.map(({ id, indicator, unit, method, gradeEntries }): GradeRow => ({
      id, indicator, unit, method, cells: cellsFor(columns, gradeEntries),
    })),
  }
}

/** Read-only recovery stays separate from a conversion proposal. A missing
 * historical header never hides an adjacent coded row. Preserve positions
 * without assigning a current grade, sorting, or treating a blank as zero. */
export function publishedGradeTable(matrix: RawMatrix, requested: unknown, proof?: LegacyMatrixProof) {
  const table = materialGradeTable(matrix, requested, proof)
  if (table.state !== 'needs-review') return table
  if (!Array.isArray(matrix.specMatrix)) return table
  const grades = gradeOptions(Array.isArray(matrix.grades) ? matrix.grades : [])
  const columns = columnsFor(grades, requested)
  const all = grades.map(g => g.gradeCode)
  const counts = new Map<string,number>()
  for (const row of matrix.specMatrix) {
    const id = text(row?.id)
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const rows: GradeRow[] = []
  for (const row of matrix.specMatrix) {
    const indicator = text(row?.indicator)
    if (!indicator) continue
    const id = text(row.id) ?? ''
    const meta = { id, indicator, unit: optional(row.unit) ?? null, method: optional(row.method) ?? null }
    const old: readonly RawValue[] = Array.isArray(row.gradeValues) ? row.gradeValues : []
    const entries: readonly unknown[] = Array.isArray(row.gradeEntries) ? row.gradeEntries : []
    let reason: Reason = table.reason
    if (!id || counts.get(id) !== 1) reason = 'INVALID_ROW'
    else if (row.valueMode === 'gradeEntries' && !old.length && Array.isArray(row.gradeEntries ?? []) &&
        Array.isArray(row.gradeValues ?? [])) {
      const read = newEntries(entries, all)
      if (read.reason) reason = read.reason
      else {
        rows.push({ ...meta, cells: cellsFor(columns, read.entries) })
        continue
      }
    } else if ((row.valueMode != null && row.valueMode !== 'gradeValues') || entries.length) reason = 'INVALID_ROW_MODE'
    else if (!Array.isArray(row.gradeValues ?? []) || old.some(cell => !legacyValue(cell).ok)) reason = 'INVALID_CELL'
    else if (table.reason === 'INVALID_HEADERS') reason = 'INVALID_HEADERS'
    else if (old.length !== all.length) reason = 'INVALID_CELL'
    else if (!proof) reason = 'LEGACY_PROOF_REQUIRED'
    const values: OriginalValues['values'] = Array.from(old, cell => ({ value: originalValue(cell?.value) }))
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue
      const cell = entry as Record<string,unknown>
      values.push({ gradeCode: text(cell.gradeCode), value: originalValue(cell.value) })
    }
    rows.push({ ...meta, cells: [], original: { reason, values } })
  }
  return { state: grades.length ? 'ready' as const : 'no-grades' as const, columns, rows }
}
