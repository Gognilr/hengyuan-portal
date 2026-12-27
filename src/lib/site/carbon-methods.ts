import type { PublicCell, PublicTechnicalSheet } from './materials/technical-contract'
import type { CarbonRecord } from '../../components/site/carbon-d/model'

export type CarbonMethod = {
  sheet:string; title:string; revision:string; row:string; name:string; id:string
  code:string; version:string; condition:string; specimen:string; scope:string
  values:{id:string;label:string;raw:string;unit:string;pending:boolean}[]
}

// A method reference is local to a product. Group only the exact version,
// specimen and condition on the same row of the same published sheet.
export function carbonMethods(record:CarbonRecord,only?:PublicTechnicalSheet) {
  const result:CarbonMethod[] = []
  for (const sheet of only ? [only] : record.technical?.sheets ?? []) {
    for (const row of sheet.rows) {
      const groups = new Map<string,CarbonMethod>()
      const cells = new Map<string,PublicCell>(row.cells.map(cell=>[cell.columnId,cell]))
      for (const column of sheet.columns) {
        const cell = cells.get(column.id)
        if (!cell?.methodId || !cell.method.trim()) continue
        const {methodId:id,method:code,version,scope,specimen,condition} = cell
        const key = JSON.stringify([id,code,version,scope,specimen,condition])
        let group = groups.get(key)
        if (!group) {
          group = {sheet:sheet.id,title:sheet.title,revision:sheet.version,row:row.id,name:row.name,
            id,code,version,scope,specimen,condition,values:[]}
          groups.set(key,group)
        }
        group.values.push({id:column.id,label:column.label,raw:cell.operator==='missing'?'':cell.raw,
          unit:cell.unit,pending:cell.pending})
      }
      result.push(...groups.values())
    }
  }
  return result
}
