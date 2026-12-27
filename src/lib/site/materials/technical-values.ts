import { hasAsciiControl } from '../../ascii-controls'
import type { PublicCell, TechnicalValue } from './technical-contract'

// Keep the exact source string. Only the numeric projection is used for comparison.
const scalar = /^(<=|>=|[≤≥<>=≦≧＜＞＝])?\s*([+−-]?(?:\d+(?:\.\d+)?|\.\d+))$/u
const range = /^([+−-]?(?:\d+(?:\.\d+)?|\.\d+))\s*[-–—~～至]\s*([+−-]?(?:\d+(?:\.\d+)?|\.\d+))$/u
const operators = new Map<string, TechnicalValue['operator']>([
  ['', ''], ['=', '='], ['<', '<'], ['>', '>'], ['≤', '≤'], ['≥', '≥'], ['<=', '≤'], ['>=', '≥'],
  ['＝', '='], ['＜', '<'], ['＞', '>'], ['≦', '≤'], ['≧', '≥'],
])

function decimalPlaces(value: string) {
  return value.split('.')[1]?.length ?? 0
}

// Align decimal places as integers. Rounding through Number could hide a real
// difference or accept reversed bounds when a source carries many digits.
function decimalDifference(a: string, b: string) {
  const places = Math.max(decimalPlaces(a), decimalPlaces(b))
  const scaled = (value: string) => {
    const [whole, fraction = ''] = value.replace('−', '-').split('.')
    return BigInt(whole + fraction.padEnd(places, '0'))
  }
  return scaled(a) - scaled(b)
}

function numericValue(raw: string, token: string): TechnicalValue | null {
  const number = scalar.exec(token)
  if (number) {
    const lower = number[2]
    const operator = operators.get(number[1] ?? '')
    if (operator === undefined) return null
    return { raw, operator, lower, upper: '', precision: String(decimalPlaces(lower)) }
  }
  const bounds = range.exec(token)
  if (!bounds) return null
  const [, lower, upper] = bounds
  if (decimalDifference(lower, upper) > 0n) return null
  const precision = [decimalPlaces(lower), decimalPlaces(upper)].join('/')
  return { raw, operator: 'range', lower, upper, precision }
}

function plain(value: string, max: number) {
  return typeof value === 'string' && value.length <= max && !hasAsciiControl(value) &&
    !/[\p{Cs}\p{Cf}\p{Zl}\p{Zp}\uFFFD]/u.test(value)
}

export function parseTechnicalValue(raw: string, unit: string): TechnicalValue | null {
  if (!plain(raw, 256) || !plain(unit, 64) || unit !== unit.trim()) return null
  const token = raw.trim()
  const empty = { raw, lower: '', upper: '', precision: '' }
  if (!token) return { ...empty, operator: 'missing' }

  const number = numericValue(raw, token)
  if (number) return number
  // A unit may be written in the source cell or supplied by the row. Never
  // guess the suffix, convert units, or discard a mismatched unit as prose.
  if (unit && token.endsWith(unit)) {
    const withUnit = numericValue(raw, token.slice(0, -unit.length).trimEnd())
    if (withUnit) return withUnit
  }
  if (/^[\p{Nd}.,，。+−=<>≤≥≦≧＜＞＝＋－±~～@-]/u.test(token)) return null
  return { ...empty, operator: 'text' }
}

export function validTechnicalValue(cell: TechnicalValue, unit: string): boolean {
  const parsed = parseTechnicalValue(cell?.raw, unit)
  return !!parsed && cell.operator === parsed.operator && cell.lower === parsed.lower &&
    cell.upper === parsed.upper && cell.precision === parsed.precision
}

const unknownUnit = /^(?:[-–—/?？]+|(?:未标(?:注|明)?|未注明|未列|未提供|未知|待核|待确认|不详)(?:单位)?|n\/?a|unknown)$/iu
type Comparison = 'same' | 'different' | 'missing' | 'incomparable'

/** Compare two projections of one indicator. The same method record binds
 * both sides even when the original standard did not specify an edition. */
export function compareCells(a: PublicCell | undefined, b: PublicCell | undefined): Comparison {
  if (!a || !b) return 'missing'
  if (!validTechnicalValue(a, a.unit) || !validTechnicalValue(b, b.unit)) return 'incomparable'
  if (a.operator === 'missing' || b.operator === 'missing') return 'missing'
  if (a.operator === 'text' || b.operator === 'text' ||
      !a.unit || unknownUnit.test(a.unit) || a.unit !== b.unit ||
      !a.methodId || !a.method.trim() || a.methodId !== b.methodId || a.method !== b.method ||
      a.version !== b.version || a.scope !== b.scope || a.specimen !== b.specimen ||
      a.condition !== b.condition) return 'incomparable'
  if (a.operator !== b.operator || a.precision !== b.precision ||
      decimalDifference(a.lower, b.lower) !== 0n ||
      (a.operator === 'range' && decimalDifference(a.upper, b.upper) !== 0n)) return 'different'
  return 'same'
}
