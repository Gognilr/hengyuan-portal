import type { Payload, PayloadRequest } from 'payload'
import { publicFormNames } from '../lib/site/applications'
export interface SelectionSnapshot {
  productId: string
  productName: string
  gradeCodes: string[]
  locale: 'zh' | 'en'
  applicationId: string | null
  applicationLabel: string | null
  productUpdatedAt: string
  formKey?: string
  formName?: string
}
// Snapshot only values read from the public version of this site's product.
export async function inquirySelection(
  payload: Payload,
  site: number | string,
  input: unknown,
  req?: PayloadRequest,
): Promise<SelectionSnapshot | null> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const s = input as Record<string, unknown>
  if (Object.keys(s).some((k) => !['productId', 'gradeCodes', 'applicationId', 'locale', 'formKey'].includes(k)))
    return null
  if (
    typeof s.productId !== 'string' ||
    !/^\d{1,15}$/.test(s.productId) ||
    (s.locale !== 'zh' && s.locale !== 'en') ||
    (s.formKey !== undefined && typeof s.formKey !== 'string')
  )
    return null
  if (
    !Array.isArray(s.gradeCodes) ||
    (!s.gradeCodes.length && !s.formKey) ||
    s.gradeCodes.length > 2 ||
    !s.gradeCodes.every((g) => typeof g === 'string' && g.length > 0 && g.length <= 120) ||
    new Set(s.gradeCodes).size !== s.gradeCodes.length
  )
    return null
  if (
    s.applicationId != null &&
    (typeof s.applicationId !== 'string' || !s.applicationId || s.applicationId.length > 120)
  )
    return null
  const locale = s.locale as 'zh' | 'en'
  const { docs } = await payload.find({
    collection: 'products',
    where: {
      and: [
        { site: { equals: site } },
        { id: { equals: s.productId } },
        { _status: { equals: 'published' } },
      ],
    },
    locale,
    req:req ? {transactionID:req.transactionID} : undefined,
    fallbackLocale:false,
    draft:false,
    context: { publicSiteScope: site },
    overrideAccess: false,
    limit: 1,
    depth: 0,
    select: { name: true, grades: true, applications: true, forms:true, updatedAt: true },
  })
  const product = docs[0]
  if (!product?.name?.trim()) return null
  const formName = typeof s.formKey === 'string' ? publicFormNames(product.forms).get(s.formKey) : undefined
  if (s.formKey !== undefined && !formName) return null
  const source = product.grades || []
  const codes = s.gradeCodes.map((g) => source.filter((row) => row.gradeCode === g))
  if (codes.some((matches) => matches.length !== 1)) return null
  const matches = s.applicationId == null ? [] : product.applications?.filter(app => app.id === s.applicationId) ?? []
  const application = matches[0]
  if (s.applicationId != null && (matches.length !== 1 || !application?.label?.trim())) return null
  return {
    productId: String(product.id),
    productName: product.name,
    gradeCodes: codes.map(([row]) => row.gradeCode),
    locale,
    applicationId: application?.id ?? null,
    applicationLabel: application?.label ?? null,
    productUpdatedAt: product.updatedAt,
    ...(typeof s.formKey === 'string' && formName && {formKey:s.formKey, formName}),
  }
}
