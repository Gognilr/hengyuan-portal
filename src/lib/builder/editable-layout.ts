import { isDeepStrictEqual } from 'node:util'
import { can } from '../../access/policy'
import { validSlug } from '../site/routes'
import { catalogueView } from '../site/catalogue-contract'
import { editableVariant, listVariantIssue, type EditableType } from '../design/registry'
import { displayOf } from '../design/showcase'
import { paragraphs } from './compile'
import { editableLocations, validImageBlock } from './image-slots'
import { fail, record, type Obj } from './command-utils'

export function canArrange(user: unknown, siteId: string, pageId: string) {
  return can(user, 'edit', siteId, 'pages', pageId) &&
    can(user, 'arrange', siteId, 'pages', pageId)
}

/** Only a byte-for-structure equivalent simple paragraph document is editable as
 * plain text. Rich text, old blocks and unrecognized subfields never round-trip. */
export function editableText(body: unknown) {
  if (typeof body === 'string') return body
  if (!body || typeof body !== 'object' || !('root' in body)) return
  const root = body.root
  if (!root || typeof root !== 'object' || !('children' in root) || !Array.isArray(root.children)) return
  const plain = root.children.map(p => {
    const leaf = Array.isArray(p?.children) ? p.children[0] : undefined
    return typeof leaf?.text === 'string' ? leaf.text : ''
  }).join('\n')
  if (isDeepStrictEqual(paragraphs(plain), body)) return plain
}

export const shared = ['id','blockName','blockKey','blockType','version','variant','hidden','tone','density','motion']
const mediaFields = ['media','mobileMedia','focalX','focalY','mobileFocalX','mobileFocalY','imageSlots']
export const byType: Record<string, string[]> = {
  intro: ['title','body','targetPageId','locations','showcase',...mediaFields],
  mediaFigure: ['alt','body',...mediaFields],
  richText: ['title','body'],
  contactInfo: ['title','body'],
  contentList: ['title','limit','source','items','catalogView'],
} satisfies Record<EditableType, string[]>

// Check structure independently of content, also for callers bypassing the UI.
function structure(rows: Obj[]) {
  return rows.map(row => ({
    ...Object.fromEntries([...shared, 'source', 'limit', 'catalogView', 'showcase'].filter(k => k !== 'blockName' && row[k] != null)
      .map(k => [k, row[k]])),
    items: Array.isArray(row.items) ? row.items.map(item => record(item).id) : [],
  }))
}

export function requireContentOnly(before: Obj[], after: Obj[]) {
  const previous = editableLayout(before)
  const proposed = editableLayout(after)
  if (!previous || !proposed || !isDeepStrictEqual(structure(previous), structure(proposed))) {
    fail('SCOPE_VIOLATION','/layout','当前可填写内容，新增、删除、移动和调整版式需要页面设计权限。')
  }
}

export function simpleFields(obj: Obj, whitelist: Set<string>) {
  const out: Obj = {}
  for (const [k,v] of Object.entries(obj)) {
    if (v == null) continue
    if (!whitelist.has(k) || !['string','boolean','number'].includes(typeof v)) return
    out[k] = v
  }
  return out
}

export function editableLayout(input: unknown) {
  if (input == null) return []
  if (!Array.isArray(input) || input.length > 24) return
  const blocks: Obj[] = []
  const seen = new Set<string>()
  const ids = new Set<string>()
  function identity(value: unknown) {
    if (typeof value !== 'string' || !value.trim() || ids.has(value)) return false
    ids.add(value)
    return true
  }
  for (const raw of input) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
    const row = record(raw)
    const { motion, items, body, imageSlots, locations, catalogView, showcase, blockName: _label, ...scalar } = row
    if (typeof row.blockType !== 'string' || !Object.hasOwn(byType, row.blockType) ||
        !identity(row.id) || (_label != null && typeof _label !== 'string')) return
    const keys = new Set([...shared, ...byType[row.blockType]])
    const next = simpleFields(scalar, keys)
    if (!next ||
        !validSlug(next.blockKey) || seen.has(next.blockKey) || next.version !== 1 ||
        !editableVariant(next.blockType, next.variant) || typeof next.hidden !== 'boolean' ||
        listVariantIssue(next.variant,row.source)) return
    seen.add(next.blockKey)
    if (showcase != null) {
      if (!keys.has('showcase') || row.variant==='locations' || !displayOf(showcase)) return
      next.showcase = showcase
    }
    if (catalogView != null) {
      const view = catalogueView(catalogView)
      if (!keys.has('catalogView') || row.source !== 'products' || !view) return
      next.catalogView = view
    }
    if (imageSlots != null) {
      if (!keys.has('imageSlots') || !validImageBlock(row)) return
      next.imageSlots = imageSlots
    }
    if (!editableLocations(row)) return
    if (locations != null) next.locations = locations
    if (body != null) {
      if (!keys.has('body') || (row.blockType !== 'richText' && typeof body !== 'string')) return
      next.body = editableText(body)
      if (next.body === undefined) return
    }
    if (motion != null) {
      if (typeof motion !== 'object' || Array.isArray(motion)) return
      next.motion = simpleFields(record(motion), new Set(['key','version','intensity','periodMs','mobile']))
      if (!next.motion) return
    }
    if (items != null) {
      if (!keys.has('items') || !Array.isArray(items) || items.length > 12 ||
          items.some(item => !item || typeof item !== 'object' || Array.isArray(item) || !identity(item.id))) return
      const list = items.map(item => simpleFields(record(item), new Set(['label','pageId','id'])))
      if (list.some(item => !item || typeof item.id !== 'string' ||
          !Number.isSafeInteger(item.pageId) || Number(item.pageId) < 1 ||
          item.label != null && typeof item.label !== 'string')) return
      next.items = list
    }
    blocks.push(next)
  }
  return blocks
}

