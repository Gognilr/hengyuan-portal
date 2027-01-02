import type { PublicCell } from '../../../lib/site/materials/technical-contract'
import { compareCells } from '../../../lib/site/materials/technical-values'

// Compare all comparable groups, including those beyond the first two grades.
// A missing value, a different unit or a different method is never a numeric difference.
export function compareTechnicalRow(cells: readonly (PublicCell | undefined)[]) {
  let result: ReturnType<typeof compareCells> = 'same'
  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      const pair = compareCells(cells[i], cells[j])
      if (pair === 'different') return pair
      if (pair === 'missing' || (pair === 'incomparable' && result !== 'missing')) result = pair
    }
  }
  return result
}
