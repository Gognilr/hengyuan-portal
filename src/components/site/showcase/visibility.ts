import type { DisplayRow } from '../../../lib/design/showcase'
import { isPublicPath } from '../links'

// The page heading and the section must agree when the last approved item
// disappears. Previews keep the section so the editor can repair its binding.
export function emptySection({view,binding}:DisplayRow,items:readonly DisplayRow[] = []) {
  switch (view.sectionVariant) {
    case 'capacityBars': return !binding.highlights?.length
    case 'horizontalAccordion': return !items.length
    case 'memberDirectory': return !items.length && (view.sourceMode==='manual' || !binding.members?.length)
  }
  switch (view.kind) {
    case 'usageFinder': return !binding.finder
    case 'honorsCredentials': return !binding.credentials?.length
    case 'resourceSearch': return !isPublicPath(binding.documentLibrary)
    case 'specComparison': return !binding.specification
    default: return false
  }
}
