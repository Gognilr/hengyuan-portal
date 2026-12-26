// Normalize the old homepage CTA destinations at render time, including saved CMS blocks.
// Contact and product pages still use the original intake component and ACLs.
type HomeBlock = {
  blockType: string
  slides?: unknown
  primaryHref?: string | null
  secondaryHref?: string | null
}

export function homepageContactBlocks<T extends HomeBlock>(blocks: T[], href: string, label: string): T[] {
  // Even a saved legacy layout cannot collect personal information on home.
  return blocks.filter(block => block.blockType !== 'embeddedForm').map(block => {
    if (block.blockType === 'heroSlider' && Array.isArray(block.slides)) {
      return {
        ...block,
        slides: block.slides.map(slide => ({
          ...slide,
          ...(slide.primaryCtaHref === '#inquiry' && { primaryCtaHref: href, primaryCtaLabel: label }),
          ...(slide.secondaryCtaHref === '#inquiry' && { secondaryCtaHref: href, secondaryCtaLabel: label }),
        })),
      }
    }
    if (block.blockType !== 'ctaBanner') return block
    return {
      ...block,
      ...(block.primaryHref === '#inquiry' && {
        primaryHref: href, primaryLabel: label, heading: label, eyebrow: null, description: null,
      }),
      ...(block.secondaryHref === '#inquiry' && { secondaryHref: href, secondaryLabel: label }),
    }
  })
}
