import type { Payload } from 'payload'
export interface SelectionSnapshot {
  productId: string
  productName: string
  gradeCodes: string[]
  locale: 'zh' | 'en'
  applicationId: string | null
  applicationLabel: string | null
  productUpdatedAt: string
}
// Snapshot only values read from the public version of this site's product.
export async function inquirySelection(
  payload: Payload,
  site: number | string,
  input: unknown,
): Promise<SelectionSnapshot | null> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const s = input as Record<string, unknown>
  if (Object.keys(s).some((k) => !['productId', 'gradeCodes', 'applicationId', 'locale'].includes(k)))
    return null
  if (
    typeof s.productId !== 'string' ||
    !/^\d{1,15}$/.test(s.productId) ||
    !['zh', 'en'].includes(String(s.locale))
  )
    return null
  if (
    !Array.isArray(s.gradeCodes) ||
    s.gradeCodes.length < 1 ||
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
    context: { publicSiteScope: site },
    overrideAccess: false,
    limit: 1,
    depth: 0,
    select: { name: true, grades: true, applications: true, updatedAt: true },
  })
  const product = docs[0]
  if (!product) return null
  const source = product.grades || []
  const codes = s.gradeCodes.map((g) => source.filter((row) => row.gradeCode === g))
  if (codes.some((matches) => matches.length !== 1)) return null
  const application =
    s.applicationId == null ? null : product.applications?.find((app) => app.id === s.applicationId)
  if (s.applicationId != null && !application) return null
  return {
    productId: String(product.id),
    productName: product.name,
    gradeCodes: codes.map(([row]) => row.gradeCode),
    locale,
    applicationId: application?.id ?? null,
    applicationLabel: application?.label ?? null,
    productUpdatedAt: product.updatedAt,
  }
}
