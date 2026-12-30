import { hasVisiblePublicationText } from '../builder/publication-language'

export function usesCataloguePhoto(data: unknown) {
  return !!data && typeof data === 'object' &&
    'cataloguePhotoOnly' in data && data.cataloguePhotoOnly === true &&
    (!('entryKind' in data) || data.entryKind == null || data.entryKind === 'product')
}

export function validateProductSummary(value: unknown, data: unknown) {
  if (usesCataloguePhoto(data) && (value == null || value === '')) return true
  return hasVisiblePublicationText(value) || '请填写简介。仅有名称与原图的产品可勾选对应选项。'
}

export function validDisplayOrder(value: unknown) {
  return value == null || typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}
