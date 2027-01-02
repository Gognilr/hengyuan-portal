// Artwork slots for the edition. The caller has already established the
// published owner, product revision and any application/form relationship.
export type CarbonUse = 'electrode'|'nipple'|'anode'

// R14's original product application rows were assigned document-local IDs.
// Only the original sample relationships can recover their column roles.
export function r14ColumnUse(sheetId:string,columnId:string,
  samples:readonly {id:string;sheetId:string;columnId:string}[]) {
  if (sheetId!=='r14-needle-coke' || !columnId) return
  const bound = samples.filter(sample=>sample.sheetId===sheetId && sample.columnId===columnId)
  const nipple = bound.some(sample=>sample.id==='r14-zzj2-15')
  const electrode = bound.some(sample=>/^r14-zzj2-1[0-3]$/.test(sample.id))
  if (nipple!==electrode) return nipple ? 'nipple' as const : 'electrode' as const
}

export function carbonProductUse(row:{slug:string;seriesCode?:string|null}):CarbonUse|undefined {
  switch (row.slug) {
    case 'electrode': case 'electrode-coke': return 'electrode'
    case 'nipple': case 'nipple-coke': case 'joint-coke': return 'nipple'
    case 'anode': case 'anode-coke': case 'anode-grade-needle-coke': return 'anode'
  }
  if (row.seriesCode === 'HY-FJ-ANODE') return 'anode'
}

// The historical combined green / calcined family is a catalogue entry.
// It has no single-material shortcut in the approved R14 navigation.
export function carbonShortcut(row:{slug:string;seriesCode?:string|null}) {
  if (row.seriesCode!=='HY-FJ-ANODE') return carbonProductUse(row)
}

export function carbonApplicationScene(href:string) {
  const key = /\/applications\/([\w-]+)$/.exec(href.split(/[?#]/,1)[0])?.[1]
  switch (key) {
    case 'steel': case 'steelmaking': case 'electric-arc-furnace': return 'steel'
    case 'battery': case 'battery-anodes': case 'lithium-ion-batteries': return 'battery'
  }
}
