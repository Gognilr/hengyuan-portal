import { moduleEnabled, type Module } from '../../access/publicSite'
import { hasAsciiControl } from '../ascii-controls'
import { hasVisiblePublicationText as visibleText } from '../builder/publication-language'

const displayedText = {
  jobs: ['title', 'department', 'location', 'responsibilities', 'requirements'],
  documents: ['title'],
  certificates: ['title', 'issuer'],
  faqs: ['question', 'answer'],
  'custom-forms': ['title'],
  'ir-reports': ['title'],
} as const
export type ModuleRecords = keyof typeof displayedText
const fieldTypes = new Set(['text', 'textarea', 'tel', 'email', 'select'])

/** Input must already be the public scoped result for one exact locale with
 * fallback disabled. This checks presentation readiness, not prose or grants. */
export function completeModuleLocale(kind: ModuleRecords, doc: unknown) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return false
  const row = doc as Record<string, unknown>
  if (!displayedText[kind].every(field => visibleText(row[field]))) return false
  if (kind !== 'custom-forms') return true
  if (!visibleText(row.slug) || !Array.isArray(row.fields) || !row.fields.length) return false
  const keys = new Set<string>()
  return row.fields.every(field => {
    if (!field || typeof field !== 'object') return false
    const key = field.name
    if (typeof key !== 'string' || !visibleText(key) || key.trim() !== key || hasAsciiControl(key) ||
        Object.hasOwn(Object.prototype, key) || keys.has(key) || !visibleText(field.label) ||
        !fieldTypes.has(field.fieldType)) return false
    keys.add(key)
    return field.fieldType !== 'select' || (typeof field.optionsText === 'string' &&
      field.optionsText.split(/[,，]/).some(visibleText))
  })
}

/** The registration form stays under suppliers. Its separate report form
 * uses the existing inquiries endpoint and may not advertise a closed channel. */
export function supplierComplaintVisible(site: { designVersion?: string | null; enabledModules?: Partial<Record<Module, unknown>> | null }) {
  return moduleEnabled(site, 'suppliers') && moduleEnabled(site, 'inquiries')
}
