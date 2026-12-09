export type LocaleCode = 'zh' | 'en'

export function parseLocale(raw?: string | string[] | null): LocaleCode {
  const val = Array.isArray(raw) ? raw[0] : raw
  return val === 'en' ? 'en' : 'zh'
}

export function formatDateStr(dateInput?: string | null, _locale: LocaleCode = 'zh'): string {
  if (!dateInput) return '—'
  const d = new Date(dateInput)
  if (Number.isNaN(d.getTime())) return String(dateInput)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
