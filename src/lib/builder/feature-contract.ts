import { record } from '../design/text'

export const featureKinds = {
  case: '案例与项目', research: '研究', application: '应用', journalIssue: '期刊',
} as const
export type FeatureKind = keyof typeof featureKinds
export type FeatureOption = { id: number; label: string }
export type FeatureChoices = {
  mode: 'edit' | 'links' | 'translation' | 'managed'
  // A missing grant, disabled module or incomplete original selection locks the
  // whole relation. Only an actual array can be used to replace a selection.
  products: FeatureOption[] | null
  documents: FeatureOption[] | null
}

export function isFeatureKind(value: unknown): value is FeatureKind {
  return typeof value === 'string' && Object.hasOwn(featureKinds, value)
}

export function featureIds(value: unknown): value is number[] {
  if (!Array.isArray(value)) return false
  const ids = new Set<number>()
  for (const id of value) {
    if (!Number.isSafeInteger(id) || id < 1 || ids.has(id)) return false
    ids.add(id)
  }
  return true
}

function validSelection(selected: unknown, options: unknown) {
  if (options === null) return selected === undefined
  if (!Array.isArray(options) || !featureIds(selected)) return false
  const ids = new Set<number>()
  for (const item of options) {
    const option = record(item)
    if (!option || Object.keys(option).some(key => key !== 'id' && key !== 'label') ||
        typeof option.id !== 'number' || !Number.isSafeInteger(option.id) || option.id < 1 ||
        ids.has(option.id) || typeof option.label !== 'string' || !option.label.trim()) return false
    ids.add(option.id)
  }
  return selected.every(id => ids.has(id))
}

export function validFeatureProjection(fields: Record<string, unknown>, choices: unknown): boolean {
  const { pageRole, featureKind, relatedProducts, relatedDocuments } = fields
  if (choices === undefined) {
    return (pageRole === undefined || pageRole === 'home' || pageRole === 'contact') &&
      featureKind === undefined && relatedProducts === undefined && relatedDocuments === undefined
  }
  const options = record(choices)
  if (!options || (pageRole !== 'standard' && pageRole !== 'feature') ||
      Object.keys(options).some(key => !['mode', 'products', 'documents'].includes(key)) ||
      (featureKind !== null && !isFeatureKind(featureKind)) ||
      (options.mode !== 'edit' && options.mode !== 'links' && options.mode !== 'translation' && options.mode !== 'managed') ||
      (options.mode === 'links' && (pageRole !== 'feature' || featureKind !== 'research')) ||
      (options.mode === 'managed' && (options.products !== null || options.documents !== null)) ||
      (options.mode !== 'managed' && (featureKind === 'journalIssue' || featureKind === 'application' ||
        (pageRole === 'standard' && featureKind !== null)))) return false
  return validSelection(relatedProducts, options.products) && validSelection(relatedDocuments, options.documents)
}
