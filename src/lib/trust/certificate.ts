import type { Where } from 'payload'
import type { Certificate } from '../../payload-types'

export const certificateCategories = {
  system: '体系认证', license: '安全生产与行政许可', patent: '发明与工艺专利', honor: '历史荣誉',
} satisfies Record<Certificate['category'], string>

// 企业证照上的日期是自然日，按北京时间计，截止日当天仍有效。数据库统一以 UTC 午夜保存日期。
export function certificateDay(now = Date.now()) {
  return new Date(now + 8 * 3600_000).toISOString().slice(0,10)
}

export function calendarDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const time = Date.parse(value)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === value
}

type Term = Pick<Certificate, 'category' | 'issuedAt' | 'validUntil' | 'hideWhenExpired'>
type Period = 'incomplete' | 'future' | 'hidden' | 'honor' | 'historical' | 'expiring' | 'current'
export function certificateTerm(row: Term, today = certificateDay()):Period {
  const start = row.issuedAt?.slice(0,10)
  const end = row.validUntil?.slice(0,10)
  if (!calendarDay(start) || (row.validUntil && (!calendarDay(end) || end < start))) return 'incomplete'
  if (start > today) return 'future'
  if (end && end < today && row.hideWhenExpired !== false) return 'hidden'
  if (row.category === 'honor') return 'honor'
  if (end && end < today) return 'historical'
  if (end && Date.parse(end) - Date.parse(today) <= 30 * 86400_000) return 'expiring'
  return 'current'
}

// Applied by Payload to anonymous REST, GraphQL, counts and populated relations too.
export function publicCertificates(): Where {
  const today = certificateDay()
  const tomorrow = new Date(Date.parse(today) + 86400_000).toISOString()
  return { and:[
    { publicationState:{ equals:'approved' } },
    { category:{ in:Object.keys(certificateCategories) } },
    ...['certCode','title','holder','issuer','scope'].map(field => ({ [field]:{ exists:true,not_equals:'' } })),
    { issuedAt:{ less_than:tomorrow } },
    { or:[{ validUntil:{ exists:false } },{ validUntil:{ greater_than_equal:today + 'T00:00:00.000Z' } },
      { hideWhenExpired:{ equals:false } }] },
  ] }
}

export function publicCertificate(row: Certificate, today: string) {
  if (row.publicationState !== 'approved' || !Object.hasOwn(certificateCategories,row.category) ||
      !row.certCode?.trim() || !row.holder?.trim() || !row.issuer?.trim() || !row.title?.trim() || !row.scope?.trim()) return null
  const term = certificateTerm(row,today)
  if (term === 'future' || term === 'hidden' || term === 'incomplete') return null
  return { id:row.id, category:row.category, certCode:row.certCode, title:row.title, issuer:row.issuer,
    holder:row.holder, scope:row.scope, issuedAt:row.issuedAt!.slice(0,10), validUntil:row.validUntil?.slice(0,10) ?? null, term }
}

export type PublicCertificate = NonNullable<ReturnType<typeof publicCertificate>>
