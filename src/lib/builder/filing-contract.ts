// S10 uses one approved original for both languages. The copyright line remains
// a localized profile field, and is independent of either registration.
export const filingChoices = { unknown: '待核实', required: '适用', exempt: '不适用' } as const
export const filingStates = { draft: '待复核', reviewed: '已复核', withdrawn: '已撤回' } as const
export const filingLabels = {
  organizer: '主办者', domain: '适用域名',
  icp: 'ICP备案适用性', icpNumber: 'ICP备案号原文', icpHref: '工信部查询地址',
  police: '公安备案适用性', policeNumber: '公安备案号原文', policeHref: '公安核准查询地址',
  iconId: '公安图标素材编号', iconRevision: '公安图标授权版本', basis: '核对依据',
  state: '备案状态', reviewedAt: '复核时间',
} as const
export type Filing = {
  organizer: string
  domain: string
  icp: keyof typeof filingChoices
  icpNumber: string
  icpHref: string
  police: keyof typeof filingChoices
  policeNumber: string
  policeHref: string
  iconId: string
  iconRevision: number | null
  basis: string
  state: keyof typeof filingStates
  reviewedAt: string
}
export type FilingContext = {
  organizer: string
  domain: string
  reasons: string[]
  publicReasons: string[]
  icon?: { id: number; revision: number; label: string; src: string }
}
export const miitQuery = 'https://beian.miit.gov.cn/'
// Legacy localized copyright is free text. A registration in that field
// cannot bypass the current domain, site, language and authorization checks.
export function publicCopyright(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return
  const normalized = value.normalize('NFKC').replace(/[\s\p{Cf}]/gu,'')
  if (/(?:ICP备|公网安备|ICP\d{6,}|PublicSecurityRecord\d+|beian\.(?:miit\.|mps\.)?gov\.cn)/iu.test(normalized)) return
  return value.trim()
}
export const emptyFiling: Filing = {
  organizer: '', domain: '', icp: 'unknown', icpNumber: '', icpHref: '',
  police: 'unknown', policeNumber: '', policeHref: '', iconId: '', iconRevision: null,
  basis: '', state: 'draft', reviewedAt: '',
}
export const filingKeys = Object.keys(filingLabels) as (keyof Filing)[]
export const filingInputs = filingKeys.filter(k => k !== 'state' && k !== 'reviewedAt')

export function filingValue(row: Filing, key: keyof Filing): string {
  if (key === 'icp' || key === 'police') return filingChoices[row[key]]
  if (key === 'state') return filingStates[row.state]
  return String(row[key] ?? '')
}

function object(value: unknown): value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
export function validFiling(value: unknown): value is Filing {
  if (!object(value) || !filingKeys.every(key => key === 'iconRevision'
    ? value[key] === null || typeof value[key] === 'number' && Number.isSafeInteger(value[key]) && value[key] > 0
    : typeof value[key] === 'string')) return false
  return Object.hasOwn(filingChoices,String(value.icp)) && Object.hasOwn(filingChoices,String(value.police)) &&
    Object.hasOwn(filingStates,String(value.state))
}
export function validFilingContext(value: unknown): value is FilingContext {
  if (!object(value) || typeof value.organizer !== 'string' || typeof value.domain !== 'string' ||
      ![value.reasons,value.publicReasons].every(rows => Array.isArray(rows) && rows.every(r => typeof r === 'string'))) return false
  const icon = value.icon
  return icon === undefined || object(icon) && Number.isSafeInteger(icon.id) && Number.isSafeInteger(icon.revision) &&
    typeof icon.label === 'string' && typeof icon.src === 'string' && /^\/api\/media\/file\/[^/?#\\]+$/u.test(icon.src)
}
