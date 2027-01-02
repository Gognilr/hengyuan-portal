import type { PortalPageModel, PortalSite } from '../design/public-model'

type Presentation = Pick<PortalSite, 'identity' | 'fullCover' | 'groupLinks' | 'carbonLinks' | 'ruilaiLinks'>

/** Select templates from the server's projected scenes and destinations.
 * A brand mark, page title or public slug alone never grants a data source. */
export function portalPresentation(shell: Presentation, page?: PortalPageModel) {
  const brand = shell.identity?.key
  const corporate = shell.groupLinks || page?.group
  const materials = shell.carbonLinks
  const applications = shell.ruilaiLinks
  // A projection for a different assigned pack must fail closed, including
  // a stale second read when a published assignment has just changed.
  if ((corporate && brand !== 'group') || ((materials || page?.carbon) && brand !== 'carbon') ||
      ((applications || page?.ruilai) && brand !== 'ruilai')) return null

  // The original cover suppresses the material menu, but bookmarked sitemap
  // and newsroom tabs still exist. Signed journal previews omit live links.
  const coveredMaterials = shell.fullCover && brand === 'carbon'
  const sitemap = applications ? 'applications' : materials || coveredMaterials ? 'materials' : undefined
  const newsroom = applications ? 'media' : materials || coveredMaterials ? 'bulletins'
    : corporate ? 'notices' : 'directory'
  return {
    brand, sitemap, newsroom, applications, materials,
    journal: !!corporate || (!!page?.special?.length && brand === 'group'),
    services: !!corporate || (brand === 'group' && page?.pageRole === 'standard'),
    // Do not silently replace a withdrawn dedicated catalogue with a generic one.
    missingCatalogue: brand === 'carbon' && !materials,
  } as const
}

export function listingPresentation(owner: Pick<PortalSite, 'identity'>, shell: Presentation) {
  if (owner.identity?.key !== shell.identity?.key) return null
  if (owner.identity?.key === 'ruilai' && !shell.ruilaiLinks) return null
  return portalPresentation(shell)
}
