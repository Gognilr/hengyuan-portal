import type { Where } from 'payload'
import type { Document } from '../../payload-types'
import { isoExpiry, validPhotoText } from '../builder/editorial-image'
import { hasOriginal, relId } from './records'

// Next and Payload can load separate copies of this module. Compare the shared symbol, never its key.
export const documentProjection = { documentProjection:Symbol.for('hengyuan-portal.trust.public-document-projection') }
export type DocumentLocale = 'zh' | 'en'
export type Applicability = { productId:number; formKey:string | null }
export const fileCategories = {
  tds:'产品技术手册', msds:'安全说明书', batch:'批次证明', esg:'可持续发展报告',
  brochure:'画册与目录', journal:'期刊', compliance:'合规制度',
} as const
export const fileModes = { internal:'仅内部登记', description:'只公开说明', download:'公开说明和原件' } as const
export const fileLanguages = { zh:'中文', en:'英文', 'zh-en':'中英共用同一原件' } as const

export function publicDocumentFilter(locale:DocumentLocale): Where {
  const now = new Date().toISOString()
  return { and:[
    { publicationState:{ equals:'approved' } }, { withdrawnAt:{ exists:false } },
    { accessMode:{ in:['description','download'] } }, { languageTag:{ in:[locale,'zh-en'] } },
    { publishedAt:{ less_than_equal:now } }, { issuedAt:{ less_than_equal:now } },
    { or:[{ expiresAt:{ exists:false } },{ expiresAt:{ greater_than:now } }] },
  ] }
}

export function validFormKey(value:unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value)
}

export function validTargets(value:unknown): value is Applicability[] {
  if (!Array.isArray(value) || value.length > 40) return false
  const seen = new Set<string>()
  for (const target of value) {
    if (!target || typeof target !== 'object' || Object.keys(target).length !== 2 ||
        !Number.isSafeInteger(target.productId) || target.productId < 1 ||
        (target.formKey !== null && !validFormKey(target.formKey))) return false
    const key = target.productId + '/' + (target.formKey ?? '')
    if (seen.has(key)) return false
    seen.add(key)
  }
  return true
}

export type DocumentProduct = { id:number; name:string; forms:{ key:string; name:string }[]; hasForms?:boolean }
// P03 owns the set of forms. A product-level grant never implicitly covers
// a form, including a new form introduced after this file was approved.
export function targetLabels(category:Document['category'], targets:unknown, products:Map<number,DocumentProduct>) {
  if (!validTargets(targets) || (!targets.length && ['tds','msds','batch'].includes(category))) return null
  const labels:string[] = []
  for (const { productId,formKey } of targets) {
    const product = products.get(productId)
    if (!product) return null
    if (formKey === null) {
      if (product.hasForms || product.forms.length) return null
      labels.push(product.name)
    } else {
      const forms = product.forms.filter(form => form.key === formKey)
      if (forms.length !== 1) return null
      labels.push(product.name + ' · ' + forms[0].name)
    }
  }
  return labels
}

// Read each original grant independently. A product-level approval issued
// before the first form stays product-only. Removing one expressly approved
// form cannot grant access to its siblings or revoke a separate live target.
export function approvedTargets(category:Document['category'],targets:unknown,products:Map<number,DocumentProduct>) {
  if (!validTargets(targets)) return null
  const labels:string[] = []
  const active:Applicability[] = []
  for (const target of targets) {
    const product = products.get(target.productId)
    if (!product) continue
    const title = target.formKey === null ? product.name : targetLabels(category,[target],products)?.[0]
    if (title) { labels.push(title); active.push(target) }
  }
  if (!active.length && (targets.length || ['tds','msds','batch'].includes(category))) return null
  return {labels,active}
}

export function currentDocument(row:Document, siteId:number, locale:DocumentLocale, now = Date.now()) {
  return relId(row.site) === siteId && row.publicationState === 'approved' && !row.withdrawnAt &&
    (row.languageTag === locale || row.languageTag === 'zh-en') &&
    (row.accessMode === 'description' || row.accessMode === 'download') &&
    !!row.title?.trim() && !!row.summary?.trim() && validPhotoText(row.docCode,100) &&
    validPhotoText(row.version,80) && validPhotoText(row.sourceRef) && validPhotoText(row.license) &&
    Object.hasOwn(fileCategories,row.category) && Number.isSafeInteger(row.revision) && Number(row.revision) > 0 &&
    isoExpiry(row.issuedAt) && Date.parse(row.issuedAt) <= now &&
    isoExpiry(row.publishedAt) && Date.parse(row.publishedAt) <= now &&
    (row.expiresAt == null || (isoExpiry(row.expiresAt) && Date.parse(row.expiresAt) > now))
}

export function approvedDocumentFile(row:Document) {
  const approval = row.originalApproval
  return row.accessMode === 'download' && hasOriginal(approval) && !!approval &&
    approval.revision === row.version && approval.issuedAt === row.issuedAt &&
    approval.mediaId === relId(row.file) && approval.sha256 === row.fileDigest
}

export function documentLink(site:string, id:number, version:string, locale:DocumentLocale, target?:Applicability) {
  const params = new URLSearchParams({ site, version, lang:locale })
  if (target) {
    params.set('product',String(target.productId))
    if (target.formKey) params.set('form',target.formKey)
  }
  return '/api/documents/' + id + '/download?' + params.toString()
}
