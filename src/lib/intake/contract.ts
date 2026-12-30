import type { CustomForm } from '../../payload-types'

type Locale = 'zh' | 'en'
export type ContactCard = {
  key: string
  department: string
  purpose: string
  phone: string
  fax?: string
  address: string
  hours: string
  email: string
  external: string
}
export type ContactEntry = ContactCard & { locale: Locale; verified: boolean }
// Reserved contact fragments have their own approval and recipient policy.
export const protectedContact = (key:string) => key==='complaint' || key==='report'
export const optionalFields = ['companyName', 'email', 'companyAddress', 'quantityOrBudget', 'productInterest'] as const
export type IntakeKind = 'inquiry' | 'form' | 'career' | 'supplier'
export const maxApplicationBytes = 2 * 1024 * 1024
export const maxApplicationBase64 = Math.ceil(maxApplicationBytes / 3) * 4
export function allowedOptionalFields(kind: IntakeKind): readonly string[] {
  switch (kind) {
    case 'career': return ['companyName','email','attachmentNote','attachment']
    case 'supplier': return ['email','attachment']
    case 'form': return []
    case 'inquiry': return optionalFields
  }
}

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
  kind: IntakeKind
  version: string
  open: boolean
  form?: CustomForm
}

export type IntakePosition = {
  locale: Locale
  stale?: boolean
  placement: string
  label: string
  kind: IntakeKind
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
