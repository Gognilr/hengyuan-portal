import type { EditableBlock, PageFields } from './contracts'
import { isObject, requestKey } from './transport'

type RestoreRef = { requestId: string; ref: string }
type Item = NonNullable<EditableBlock['items']>[number]
const sameBlock = (fields: PageFields, block: EditableBlock) =>
  fields.layout.find(b => b.blockKey === block.blockKey && b.blockType === block.blockType)

// The editor key lives for the whole session, including before a new item has
// a Payload row ID. Never fall back to the visual position when matching edits.
export function localRows(fields: PageFields, known?: PageFields) {
  return { ...fields, layout: fields.layout.map(block => {
    if (!block.items) return block
    const previous = known && sameBlock(known, block)
    return { ...block, items: block.items.map(item => {
      const match = item.id && previous?.items?.find(p => p.id === item.id)
      return { ...item, localKey: (match && match.localKey) || item.localKey ||
        (item.id ? 'row:' + item.id : 'new:' + requestKey()) }
    }) }
  }) }
}

export class DraftRows {
  private removed = new Map<string, RestoreRef>()

  // Build the wire layout from the last confirmed identities. A historical
  // entry never has authority to assign a row ID, even after a conflict.
  prepare(base: PageFields, layout: EditableBlock[]) {
    const bind = (prior: string | undefined, old?: string) => {
      if (prior) return { id: prior }
      const reinsert = old && this.removed.get(old)
      return reinsert ? { reinsert } : {}
    }
    return layout.map(block => {
      const prior = sameBlock(base, block)
      const { id, items, ...rest } = block
      const clear = Object.fromEntries((['body','title','alt','targetPageId','media','mobileMedia',
        'mobileFocalX','mobileFocalY','catalogView','showcase'] as const)
        .filter(k => prior?.[k] != null && rest[k] === undefined).map(k => [k, null]))
      const children = items?.map(({id, localKey, ...item}) => {
        const kept = prior?.items?.find(p => p.localKey === localKey)
        return { ...item, ...bind(kept?.id, id) }
      })
      return { ...rest, ...clear, ...bind(prior?.id, id), ...(children && { items: children }) }
    })
  }

  // A receipt describes exactly the immutable submitted sequence. Translate
  // it once to stable keys before touching any newer input or history entry.
  accept(body: unknown, requestId: string, base: PageFields, sent: PageFields) {
    if (!isObject(body) || !Array.isArray(body.layoutRows) || !Array.isArray(body.removedRows) ||
        body.layoutRows.length !== sent.layout.length) throw Error('Incomplete row receipt')
    const seen = new Set<string>()
    const previousIds = new Set(base.layout.flatMap(b => [b.id,...(b.items ?? []).map(item => item.id)]))
    const acceptId = (id: unknown, existing?: string) => {
      if (typeof id !== 'string' || !id.trim() || seen.has(id) || (existing ? id !== existing : previousIds.has(id))) {
        throw Error('Unexpected row identity')
      }
      seen.add(id)
      return id
    }
    const assigned = new Map<string, { id: string; items: Map<string,string> }>()
    for (const [index, block] of sent.layout.entries()) {
      const row = body.layoutRows[index]
      const previous = sameBlock(base, block)
      if (!isObject(row) || row.blockKey !== block.blockKey || !Array.isArray(row.items) ||
          row.items.length !== (block.items?.length ?? 0) || assigned.has(block.blockKey)) throw Error('Wrong row')
      const items = new Map<string,string>()
      for (const [i, item] of (block.items ?? []).entries()) {
        if (!item.localKey || items.has(item.localKey)) throw Error('Wrong item')
        const prior = previous?.items?.find(p => p.localKey === item.localKey)
        items.set(item.localKey, acceptId(row.items[i], prior?.id))
      }
      assigned.set(block.blockKey, { id: acceptId(row.id, previous?.id), items })
    }
    for (const removed of body.removedRows) {
      if (!isObject(removed) || typeof removed.id !== 'string' || !previousIds.has(removed.id) ||
          seen.has(removed.id) || typeof removed.ref !== 'string' || !removed.ref) throw Error('Wrong removal')
      this.removed.set(removed.id, { requestId, ref: removed.ref })
    }
    return (fields: PageFields): PageFields => ({
      ...fields, layout: fields.layout.map(block => {
        const row = assigned.get(block.blockKey)
        if (!row) return block
        const items = block.items?.map((item: Item) => {
          const id = item.localKey && row.items.get(item.localKey)
          return id ? { ...item, id } : item
        })
        return { ...block, id: row.id, ...(items && { items }) }
      }),
    })
  }
}
