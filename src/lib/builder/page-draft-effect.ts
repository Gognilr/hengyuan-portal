import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { documentById, fail, fields, key, positive, record, scoped, type Language, type Obj } from './command-utils'
import { readRequest } from './store'

const rows = (value: unknown): Obj[] => Array.isArray(value) ? value.map(record) : []
const translations = ['title','body','alt','showcase'] as const
const tree = (page: Obj) => rows(page.layout).flatMap(block => [
  { block, row: block, child: false },
  ...rows(block.items).map(row => ({ block, row, child: true })),
])
const group = (value: unknown) => value == null ? {} : record(value)
const other = (locale: Language) => locale === 'zh' ? 'en' : 'zh'
function mismatch(): never {
  fail('INVALID_PLAN','/layout','草稿回读与本次更改不一致，已取消写入。请保留输入并重新核对。')
}

// The receipt records row identities only. A reinsertion can recover a stored
// label or the other translation, never an old database ID supplied by a client.
export async function recoverDraftRows(req: PayloadRequest, page: Obj, locale: Language, refs: Map<string, unknown>, layout: Obj[]) {
  const recovered = new Map<string, Obj>()
  if (!refs.size) return recovered
  const expired = (): never => fail('INVALID_PLAN','/layout','已无法完整找回原区段的另一语言或名称，未覆盖草稿。请核对历史版本。')
  const history = await req.payload.findVersions({
    ...scoped(req,'all'), collection: 'pages', where: { parent: { equals: positive(page.id) } }, sort: '-id', limit: 20,
  })
  const versions = history.docs.flatMap(v => {
    if (String(v.parent) !== String(page.id) || !v.version) return []
    const doc = record(v.version)
    return doc.site === page.site ? tree(doc) : []
  })
  const seen = new Set<string>()
  const receipts = new Map<string, Obj[]>()
  for (const { block, child, row } of tree({layout})) {
    const id = String(row.id)
    if (!refs.has(id)) continue
    const ref = fields(refs.get(id), ['requestId','ref'])
    const requestId = key(ref.requestId)
    const handle = key(ref.ref)
    if (seen.has(handle)) fail('FORMAT')
    seen.add(handle)
    if (!receipts.has(requestId)) {
      const previous = await readRequest(req, { actorId: req.user!.id, requestId })
      if (previous?.state !== 'ready' || previous.operation !== 'pages/' + page.id + '/draft' ||
          previous.siteId !== String(page.site)) return expired()
      const result = record(previous.result)
      if (record(result.scope).locale !== locale) return expired()
      receipts.set(requestId, rows(record(result.receipt).removedRows))
    }
    const removed = receipts.get(requestId)?.find(item => item.ref === handle)
    if (!removed) return expired()
    const found = versions.find(prior => prior.child === child && prior.row.id === removed.id &&
      prior.block.blockKey === block.blockKey && prior.block.blockType === block.blockType)
    if (!found) return expired()
    recovered.set(id, found.row)
  }
  if (refs.size !== recovered.size) return expired()
  return recovered
}

// Construct the expected all-language value from the locked document. Explicit
// changes affect only the requested locale. A moved item keeps its own sibling
// translations even when the item's index and surrounding blocks both change.
export async function planPageWrite(req: PayloadRequest, pageId: string, locale: Language, changes: Obj,
  recovered: Map<string, Obj>) {
  const before = await documentById(req,'page',pageId,'all')
  const live = await documentById(req,'page',pageId,'all',false)
  const expected = structuredClone(before)
  const patch = structuredClone(changes)
  const removedRows: { id: string; ref: string }[] = []
  function translate(target: Obj, prior: Obj, name: string) {
    const pair = group(prior[name])
    if (name in target) target[name] = { ...pair, [locale]: target[name] }
    else if (prior[name] != null) target[name] = pair
  }
  if ('title' in patch) translate(patch,before,'title')
  for (const k of ['journalName','issueContents','applicationBody']) if (k in patch) translate(patch,before,k)
  // A translated stop follows its stable record through moves and insertions.
  // A new or reinstated row cannot inherit a neighbour's translation by index.
  if ('tourStops' in patch) {
    const prior = new Map(rows(before.tourStops).map(row => [row.id,row]))
    for (const row of rows(patch.tourStops)) {
      const source = prior.get(row.id)
      if (source && source.key !== row.key) mismatch()
      for (const k of ['title','body']) translate(row,source ?? {},k)
    }
  }
  for (const [name,keys] of [['pageHero',['eyebrow','summary']],['seo',['metaTitle','metaDescription','metaKeywords']]] as const) {
    if (!(name in patch)) continue
    const previous = group(before[name])
    const next = group(patch[name])
    for (const k of keys) translate(next,previous,k)
    patch[name] = { ...previous, ...next }
  }
  if ('layout' in patch) {
    const prior = new Map(tree(before).map(({row}) => [String(row.id), row]))
    for (const {row, child} of tree(patch)) {
      const id = String(row.id)
      const existing = prior.get(id)
      const source = existing ?? recovered.get(id) ?? {}
      prior.delete(id)
      if (!child && source.blockName != null) row.blockName = source.blockName
      for (const name of child ? ['label'] : translations) translate(row, source, name)
    }
    for (const row of prior.values()) {
      if (typeof row.id === 'string' && (row.blockName != null || row.imageSlots != null || row.locations != null ||
          row.media != null || row.mobileMedia != null || row.catalogView != null ||
          [...translations,'label'].some(name => group(row[name])[other(locale)] != null))) {
        removedRows.push({ id: row.id, ref: randomUUID() })
      }
    }
  }
  Object.assign(expected, patch)
  // Structural writes of translated rows use server-assembled locale maps.
  return { expected, removedRows, localized: recovered.size || 'tourStops' in patch ? structuredClone(patch) : undefined,
    live: live._status === 'published' ? structuredClone(live) : null }
}

// SQL can materialize the other locale's empty column when the first translated
// value is saved. Normalize only those columns, never arbitrary content (Lexical
// nodes and unrecognized legacy fields included).
function nullable(value: Obj, keys: readonly string[]) {
  const copy = { ...value }
  for (const key of keys) if (copy[key] == null) delete copy[key]
  return copy
}
function localized(value: Obj, keys: readonly string[]) {
  const copy = { ...value }
  for (const key of keys) {
    const pair = nullable(group(value[key]), ['zh','en'])
    if (Object.keys(pair).length) copy[key] = pair
    else delete copy[key]
  }
  return copy
}

function blockDefaults(row: Obj) {
  const motion = nullable(group(row.motion), ['intensity','periodMs'])
  const block = nullable(localized(row, translations),
    ['blockName','targetPageId','media','mobileMedia','mobileFocalX','mobileFocalY','imageSlots','locations','catalogView'])
  return { tone: 'inherit', density: 'inherit', ...block,
    ...(['intro','mediaFigure'].includes(String(row.blockType)) && {
      focalX: row.focalX ?? 0.5, focalY: row.focalY ?? 0.5,
    }),
    ...(row.blockType === 'contentList' && { items: rows(row.items).map(item => localized(item,['label'])) }),
    motion: { key: 'off', version: 1, mobile: 'reduce', ...motion },
  }
}

function content(page: Obj, normalizeLayout: boolean) {
  const { updatedAt: _at, _status, _version, ...rest } = page
  if (normalizeLayout) rest.layout = rows(page.layout).map(blockDefaults)
  rest.pageHero = localized(group(page.pageHero),['eyebrow','summary'])
  rest.seo = localized(group(page.seo),['metaTitle','metaDescription','metaKeywords'])
  if (Array.isArray(page.tourStops)) rest.tourStops = rows(page.tourStops).map(row =>
    localized(nullable(row,['image','imageRevision','readingPageId']),['title','body']))
  return localized(rest,['title','journalName','issueContents','applicationBody'])
}

export function matchesPagePublication(expected:Obj,actual:Obj) {
  return actual._status === 'published' && isDeepStrictEqual(content(expected,true),content(actual,true))
}

export async function confirmPageWrite(req: PayloadRequest, pageId: string, plan: Awaited<ReturnType<typeof planPageWrite>>,
  layoutChanged: boolean) {
  const saved = await documentById(req,'page',pageId,'all')
  if (saved._status !== 'draft' || !isDeepStrictEqual(content(plan.expected,layoutChanged),content(saved,layoutChanged))) mismatch()
  const live = await documentById(req,'page',pageId,'all',false)
  if (!isDeepStrictEqual(plan.live, live._status === 'published' ? live : null)) mismatch()
  if (!layoutChanged) return {}
  const layoutRows = rows(saved.layout).map(row => ({
    blockKey: row.blockKey, id: row.id, items: rows(row.items).map(item => item.id),
  }))
  return {layoutRows, removedRows:plan.removedRows}
}
