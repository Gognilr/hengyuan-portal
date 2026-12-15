import { applicationFacets, type Material } from '../../../components/pilot/materials'

type MaterialSamples = readonly Pick<Material, 'id' | 'applications'>[]

/**
 * Use the complete authorized projection in the destination language,
 * never a pre-paginated product list or a source-language label.
 * Untranslated, withdrawn or ambiguous row identities do not get substituted.
 */
export function projectApplicationSelection(products: MaterialSamples, requestedId: unknown) {
  if (requestedId == null || requestedId === '') return { state: 'unselected' as const }
  if (typeof requestedId !== 'string' || !requestedId.trim() || requestedId.length > 128) {
    return { state: 'unavailable' as const }
  }
  const matches = products.flatMap(p => (p.applications ?? []).filter(a => a.id === requestedId))
  if (matches.length !== 1) return { state: 'unavailable' as const }
  const label = matches[0].label?.trim()
  if (!label) return { state: 'untranslated' as const }
  const facets = applicationFacets(products.map(p => ({
    id: p.id, slug: '', name: '', seriesCode: '', applications: p.applications,
  })))
  const facet = facets.find(item => item.label === label)
  if (!facet) return { state: 'unavailable' as const }
  // Identical display labels group within the destination locale; only the exact
  // requested row ID (not the representative label/key) should survive language switches.
  if (products.flatMap(p => p.applications ?? []).filter(a => a.id === facet.key).length !== 1) {
    return { state: 'unavailable' as const }
  }
  return { state: 'selected' as const, rowId: requestedId, facetKey: facet.key, label }
}
