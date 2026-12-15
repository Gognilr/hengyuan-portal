/** The only customer-specific fallback. v1 identity never implies a layout or a public group. */
export type SitePolicy = {
  slug?: string | null
  designVersion?: string | null
  catalogMode?: string | null
  listed?: boolean | null
  directoryGroup?: string | null
}

export function isLegacySite(site: SitePolicy) {
  return site.designVersion == null || site.designVersion === 'legacy'
}

export function usesComparison(site: SitePolicy) {
  if (isLegacySite(site)) return site.slug === 'hytcl'
  return site.designVersion === 'v1' && site.catalogMode === 'compare'
}

export function directoryVisible(site: SitePolicy) {
  return site.listed === true || (site.listed == null && isLegacySite(site))
}

export function sameDirectory(source: SitePolicy, candidate: SitePolicy) {
  if (!directoryVisible(source) || !directoryVisible(candidate)) return false
  if (source.directoryGroup || candidate.directoryGroup) {
    return !!source.directoryGroup && source.directoryGroup === candidate.directoryGroup
  }
  return isLegacySite(source) && isLegacySite(candidate)
}
