import { carbonTemplates } from './carbon-home'
import type { PlannedBlock } from './registry'
import type { Locale } from './public-model'

// The page's own block identity opts in. A brand assignment alone never
// replaces a live home page or erases older layouts.
export function carbonLayout(blocks:readonly PlannedBlock[],lang:Locale) {
  const lead = blocks[0]
  if (lead?.type !== 'intro' || lead.variant === 'locations') return
  return carbonTemplates.find(item => item.lang === lang && item.sections[0]?.key === lead.key)
}
