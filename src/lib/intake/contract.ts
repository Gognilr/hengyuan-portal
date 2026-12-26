import type { CustomForm } from '../../payload-types'

type Locale = 'zh' | 'en'
export type ContactCard = {
  key: string
  department: string
  purpose: string
  phone: string
  address: string
  hours: string
  email: string
  external: string
}
export type ContactEntry = ContactCard & { locale: Locale; verified: boolean }
export const optionalFields = ['companyName', 'email', 'quantityOrBudget', 'productInterest'] as const

type Disclosure = {
  placement: string
  locale: Locale
  purpose: string
  notice: string
  noticeVersion: string
  reason: string
  retentionDays: number
  query: boolean
  paused: string
  alternative: string
  optional: string[]
}
export type IntakeRoute = Disclosure & {
  mode: 'info' | 'open' | 'paused'
  recipientId: number | null
  approved: boolean
}
export type PublicIntake = Disclosure & {
  mode: IntakeRoute['mode']
  kind: 'inquiry' | 'form'
  version: string
  open: boolean
  form?: CustomForm
}

export type IntakePosition = {
  locale: Locale
  stale?: boolean
  placement: string
  label: string
  kind: 'inquiry' | 'form'
  formId?: number
  fields: string[]
  recipients: { id: number; name: string }[]
}
export type IntakeSettings = {
  siteId: string
  revision: number
  basis: string
  configure: boolean
  contacts: ContactEntry[]
  routes: IntakeRoute[]
  bilingual: boolean
  selfService: boolean
  positions: IntakePosition[]
  expired: number
}
