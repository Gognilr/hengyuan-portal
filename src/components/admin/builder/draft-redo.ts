import type { PageFields, PageSnapshot } from './contracts'
import { same } from './merge'
import { isObject } from './transport'

const storageKey = 'builder:page:redo:v1'
let generation = 0
export function clearDraftRedo() {
  generation++
  try { sessionStorage.removeItem(storageKey) } catch { /* Tab storage is optional. */ }
}
type Target = { block: string; item?: string }
const identifier = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value)

function remove(fields: PageFields, target: Target) {
  const block = fields.layout.find(row => row.id === target.block)
  if (!block) return
  if (!target.item) return { ...fields, layout: fields.layout.filter(row => row !== block) }
  const items = block.items?.filter(item => item.id !== target.item)
  if (!items?.length || items.length === block.items?.length) return
  return { ...fields, layout: fields.layout.map(row => row === block ? { ...block, items } : row) }
}

function removedTarget(now: PageFields, next: PageFields) {
  for (const block of now.layout) {
    if (!identifier(block.id)) continue
    const after = next.layout.find(row => row.blockKey === block.blockKey)
    const child = after && block.items?.find(item => !after.items?.some(current => current.localKey === item.localKey))
    if (after && !identifier(child?.id)) continue
    const target = { block: block.id, ...(child?.id && { item: child.id }) }
    if (same(remove(now, target), next)) return target
  }
}

// Only the next pure deletion is reproducible from the server's exact saved
// revision without storing any text, layout, references or authentication data.
export function draftRedo(binding: string) {
  async function proof(page: PageSnapshot, target: Target) {
    const bytes = new TextEncoder()
    const key = await crypto.subtle.importKey('raw', bytes.encode(binding),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const data = [storageKey, page.siteId, page.id, page.locale, page.revision, target.block, target.item]
    const value = await crypto.subtle.sign('HMAC', key, bytes.encode(JSON.stringify(data)))
    return Array.from(new Uint8Array(value), b => b.toString(16).padStart(2,'0')).join('')
  }
  return {
    forget: clearDraftRedo,
    async remember(page: PageSnapshot, next: PageFields | undefined) {
      clearDraftRedo()
      if (!next || !page.canArrange || !page.editableLayout) return
      const target = removedTarget(page.fields, next)
      if (!target) return
      const writing = generation
      try {
        const signature = await proof(page, target)
        if (generation === writing) sessionStorage.setItem(storageKey, JSON.stringify({ ...target, signature }))
      } catch { /* The live undo stack remains available. */ }
    },
    async read(page: PageSnapshot) {
      if (!page.canArrange || !page.editableLayout) return
      const reading = generation
      try {
        const raw = sessionStorage.getItem(storageKey)
        if (!raw || raw.length > 512) return
        const value: unknown = JSON.parse(raw)
        if (!isObject(value) || !identifier(value.block) || value.item !== undefined && !identifier(value.item)) return
        const target = { block: value.block, item: value.item }
        if (value.signature !== await proof(page,target) || reading !== generation || sessionStorage.getItem(storageKey) !== raw) return
        return remove(page.fields,target)
      } catch { /* Ignore an unavailable or corrupt local hint. */ }
    },
  }
}
