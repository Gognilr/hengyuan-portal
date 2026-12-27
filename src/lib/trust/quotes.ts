import { isoExpiry, validPhotoText } from '../builder/editorial-image'
import { e9Id, publicFormNames } from '../site/applications'
import { gradeOptions, validGradeCode } from '../site/materials/grade-matrix'
import { validFormKey } from './document-policy'
import { relId } from './records'

// The Payload collection is an editorial record. Only this site's server
// projection may read it anonymously, then check the exact product version.
export const quoteProjection = { quoteProjection:Symbol.for('hengyuan-portal.trust.public-quote-projection') }
type Row = Readonly<Record<string,unknown>>
const reference = (value:unknown) => e9Id(relId(value))
const defined = (value:unknown) => validPhotoText(value) && value.trim() === value && !/[\u200b-\u200f\ufeff]/u.test(value)
const example = (value:unknown) => typeof value === 'string' &&
  /Ω|示例|样例|虚构|模拟|演示|测试|(?:^|[^a-z])(?:demo|dummy|fixture|mock|example|test|synthetic)(?:$|[^a-z])/iu
    .test(value.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu,''))

export function quoteIssue(row:Row) {
  if (!reference(row.site) || !reference(row.product) || !isoExpiry(row.productRevision) ||
      row.formKey != null && row.formKey !== '' && !validFormKey(row.formKey)) return '请核对本站产品、交付形态及已发布版本。'
  if (!validGradeCode(row.gradeCode) ||
      ![row.gradeCode,row.gradeName,row.sourceRef,row.unitCode,row.taxBasis,row.deliveryPlace,
        row.deliveryTerm,row.quoteKind].every(defined) ||
      (row.currency !== 'CNY' && row.currency !== 'USD') || typeof row.historyPublic !== 'boolean' ||
      (row.note != null && row.note !== '' && !validPhotoText(row.note))) {
    return '请核对规格、币种、计量单位、税费、交付地、交付条件、报价种类、公开来源及历史范围。'
  }
  if (typeof row.price !== 'number' || !Number.isFinite(row.price) || row.price <= 0) return '请填写大于零的有效单价。'
  if (!isoExpiry(row.quotedAt) || !isoExpiry(row.validUntil) || row.quotedAt >= row.validUntil) return '截止时间需晚于生效时间。'
  if (row.quotedAt.startsWith('2099-') || row.validUntil.startsWith('2099-') ||
      [row.gradeName,row.gradeCode,row.sourceRef,row.unitCode,row.taxBasis,row.deliveryPlace,
        row.deliveryTerm,row.quoteKind,row.note,row.formKey].some(example)) return '演示记录不能用于公开报价。'
}

// Delivery forms and commercial grades are separate product registries. A
// missing form is never a wildcard, and a label cannot establish a grade.
export function quoteTargetIssue(row:Row, product?:Row | null) {
  if (!product || !reference(row.site) || reference(product.site) !== reference(row.site) ||
      !reference(row.product) || e9Id(product.id) !== reference(row.product) || product._status !== 'published' ||
      product.entryKind === 'service' || !validPhotoText(product.name) ||
      !isoExpiry(row.productRevision) || row.productRevision !== product.updatedAt) {
    return '产品已变更或尚未在本站公开，请重新核对适用版本。'
  }
  const forms = product.forms ?? []
  const name = validFormKey(row.formKey) ? publicFormNames(forms).get(row.formKey) : undefined
  if (!Array.isArray(forms) || (forms.length ? !name : !!row.formKey)) return '请选择该产品已发布的交付形态。'
  if (example(product.name) || example(name)) return '演示产品和形态不能用于公开报价。'
  const grades = product.grades ?? []
  if (!Array.isArray(grades) || !validGradeCode(row.gradeCode) ||
      (grades.length && !gradeOptions(grades).some(grade => grade.gradeCode === row.gradeCode))) return '请核对产品的商业牌号或规格编码。'
}

// Never convert units, infer tax treatment from free text, or join different
// terms by their translated display names. Intervals are [start, end).
export function quoteKey(row:Row) {
  return JSON.stringify([reference(row.site),reference(row.product),row.formKey ?? '',row.gradeCode,
    row.currency,row.unitCode,row.taxBasis,row.deliveryPlace,row.deliveryTerm,row.quoteKind])
}

export function quoteOverlap(a:Row,b:Row) {
  return quoteKey(a) === quoteKey(b) && Date.parse(String(a.quotedAt)) < Date.parse(String(b.validUntil)) &&
    Date.parse(String(b.quotedAt)) < Date.parse(String(a.validUntil))
}

export const sourceKey = (source:string) => source.normalize('NFKC').trim().toLowerCase()
export function duplicateSource(a:Row,b:Row) {
  return quoteKey(a) === quoteKey(b) && typeof a.sourceRef === 'string' && typeof b.sourceRef === 'string' &&
    sourceKey(a.sourceRef) === sourceKey(b.sourceRef)
}

const dimensions = ['gradeCode','currency','unitCode','formKey','taxBasis','deliveryPlace','deliveryTerm','quoteKind']
export function quoteConflict(existing:Row,candidate:Row) {
  if (reference(existing.site) !== reference(candidate.site) || reference(existing.product) !== reference(candidate.product)) return false
  if (duplicateSource(existing,candidate)) return true
  if (existing.archived === true) return false
  if (quoteOverlap(existing,candidate)) return true
  // Missing legacy conditions cannot establish independent scopes. Never
  // parse the combined tradeTerm to infer tax or delivery conditions.
  return !isoExpiry(existing.productRevision) && dimensions.some(key=>existing[key] == null) &&
    dimensions.every(key=>existing[key] == null || existing[key] === candidate[key]) &&
    Date.parse(String(existing.quotedAt)) < Date.parse(String(candidate.validUntil)) &&
    Date.parse(String(candidate.quotedAt)) < Date.parse(String(existing.validUntil))
}

export type PublicQuote = {
  id:number; site:number; product:number; productRevision:string; formKey:string
  gradeName:string; gradeCode:string; currency:'CNY'|'USD'; unitCode:string; quoteKind:string
  taxBasis:string; deliveryPlace:string; deliveryTerm:string; sourceRef:string; price:number; note?:string|null
  publicationState:'approved'; quotedAt:string; validUntil:string; historyPublic:boolean; archived:boolean
}

export function quoteStatus(row:Row,now:number) {
  if (row.publicationState !== 'approved' || typeof row.archived !== 'boolean' || quoteIssue(row) ||
      !(Date.parse(String(row.quotedAt)) <= now)) return
  if (row.archived === false && Date.parse(String(row.validUntil)) > now) return 'current'
  if (row.historyPublic === true) return 'history'
}

export function publicQuote(row:Row,product:Row | undefined,site:number,now:number):PublicQuote | undefined {
  const id = e9Id(row.id), productId = reference(row.product)
  if (!id || !productId || reference(row.site) !== site || !quoteStatus(row,now) || quoteTargetIssue(row,product)) return
  // Only the approved grade/specification label and pricing terms travel
  // with the price. The catalogue separately controls product/form labels.
  return {
    id,site,product:productId,productRevision:String(row.productRevision),formKey:String(row.formKey ?? ''),
    gradeName:String(row.gradeName),gradeCode:String(row.gradeCode),unitCode:String(row.unitCode),
    currency:row.currency === 'USD' ? 'USD' : 'CNY',quoteKind:String(row.quoteKind),taxBasis:String(row.taxBasis),
    deliveryPlace:String(row.deliveryPlace),deliveryTerm:String(row.deliveryTerm),sourceRef:String(row.sourceRef),
    price:Number(row.price),note:typeof row.note === 'string' ? row.note : null,publicationState:'approved',
    quotedAt:String(row.quotedAt),validUntil:String(row.validUntil),historyPublic:row.historyPublic===true,
    archived:row.archived===true,
  }
}

export function quoteLedger(rows:readonly PublicQuote[],site:number,now=Date.now()) {
  const active:PublicQuote[] = [], archived:PublicQuote[] = []
  const counts = new Map<string,number>()
  for (const row of rows) {
    if (row.site !== site) continue
    const status = quoteStatus(row,now)
    if (status === 'history') archived.push(row)
    if (status === 'current') {
      const key = quoteKey(row)
      counts.set(key,(counts.get(key) ?? 0)+1)
      active.push(row)
    }
  }
  // Never let sort order choose between two conflicting current records.
  return {active:active.filter(row=>counts.get(quoteKey(row)) === 1),archived}
}

export function priceTerms(row:PublicQuote) {
  return [row.quoteKind,row.taxBasis,row.deliveryPlace,row.deliveryTerm].join(' · ')
}

export function quotedAmount(price:number,lang:'zh'|'en') {
  // Do not silently round a small but genuine unit price to zero.
  const value = price.toLocaleString(lang === 'en' ? 'en' : 'zh-CN',{minimumFractionDigits:2,maximumFractionDigits:20})
  return Number(value.replaceAll(',','')) === price ? value : String(price)
}
