import { isDeepStrictEqual } from 'node:util'
import { record, type Obj } from './command-utils'
import { addressKey, hasPlacement, placementsOf, slotsOf, validImageBlock } from './image-slots'
import { omitFields } from './omit-fields'

// Only for server-resolved versions with parent/site identity checked separately.
// A Payload version lacks the top-level document ID. Nested IDs always matter.
function snapshot(doc: Obj): Obj {
  const { id: _id, createdAt: _created, updatedAt: _updated, _status, _version, ...content } = doc
  return content
}
function group(v: unknown): v is Obj {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function translated(v: unknown): v is Obj & { zh: string; en: string } {
  return group(v) && typeof v.zh === 'string' && !!v.zh.trim() &&
    typeof v.en === 'string' && !!v.en.trim()
}

const localized = [
  ['title'], ['pageHero','eyebrow'], ['pageHero','summary'],
  ['seo','metaTitle'], ['seo','metaDescription'], ['seo','metaKeywords'],
] as const

/**
 * API-10 has no cross-language confirmation. For a bilingual page, prove the
 * historical document is *exactly* today's draft plus a finite list of translated
 * Chinese text substitutions. Read locale:all without fallback, never substitute
 * empty strings for missing data. Layout, relations and future fields stay locked.
 */
export function chineseRestore(current: Obj, historical: Obj) {
  if (!translated(current.title) || !translated(historical.title)) return
  const expected = structuredClone(snapshot(current))
  const changes: Obj = {}
  const fields: { path: string; current: string; historical: string }[] = []
  for (const [key, sub] of localized) {
    const groupA = expected[key]
    const groupB = historical[key]
    const from = sub ? group(groupA) && groupA[sub] : groupA
    const to = sub ? group(groupB) && groupB[sub] : groupB
    if (isDeepStrictEqual(from, to)) continue
    if (!translated(from) || !translated(to) || from.zh === to.zh) return
    fields.push({ path: '/' + key + (sub ? '/' + sub : ''), current: from.zh, historical: to.zh })
    from.zh = to.zh
    if (sub) {
      const prior = changes[key]
      changes[key] = { ...(group(prior) ? prior : {}), [sub]: to.zh }
    } else changes[key] = to.zh
  }
  if (!isDeepStrictEqual(expected, snapshot(historical))) return
  return { changes, fields, expected }
}

export function matchesChineseRestore(actual: Obj, expected: Obj) {
  return actual._status === 'draft' && isDeepStrictEqual(snapshot(actual), expected)
}

/** An image-only page version may restore the recorded positions. Match the
 * entire non-image document first, including both texts, targets, order and
 * row IDs. Build the write from today's localized rows, never a client patch. */
export function imageRestore(current: Obj, historical: Obj, localized: Obj) {
  const mediaKeys = ['imageSlots','media','mobileMedia','focalX','focalY','mobileFocalX','mobileFocalY']
  function strip(page: Obj) {
    const plain = snapshot(page)
    if (!Array.isArray(plain.layout)) return plain
    plain.layout = plain.layout.map(input => {
      const row = { ...record(input) }
      if (slotsOf(row).length) {
        for (const key of mediaKeys) delete row[key]
        if (group(row.alt)) row.alt = omitFields(row.alt, 'zh')
      }
      return row
    })
    return plain
  }
  if (!Array.isArray(current.layout) || !Array.isArray(historical.layout) || !Array.isArray(localized.layout) ||
      current.layout.length !== localized.layout.length || !isDeepStrictEqual(strip(current),strip(historical))) return
  const layout = localized.layout.map(row => ({ ...record(row) }))
  const fields: {path:string; label:string; current:string; historical:string}[] = []
  for (const [i,block] of layout.entries()) {
    if (!slotsOf(block).length) continue
    const from = record(current.layout[i]), to = record(historical.layout[i])
    if (from.blockKey !== block.blockKey || from.id !== block.id || from.blockType !== block.blockType ||
        !validImageBlock(from) || !validImageBlock(to)) return
    if (block.blockType === 'mediaFigure') {
      for (const alt of [from.alt,to.alt]) {
        if (alt != null && (!group(alt) || alt.zh != null && typeof alt.zh !== 'string')) return
      }
      if ((group(from.alt) ? from.alt.zh ?? null : null) !== (block.alt ?? null)) return
    }
    const values = (b: Obj) => new Map(placementsOf(b).filter(hasPlacement).map(row => {
      return [addressKey(row),omitFields(row,'revision')] as const
    }))
    const oldAlt = group(to.alt) ? to.alt.zh : undefined
    if (isDeepStrictEqual(values(from),values(to)) && (block.alt ?? null) === (oldAlt ?? null)) continue
    for (const key of mediaKeys) {
      if (to[key] == null) delete block[key]
      else block[key] = to[key]
    }
    if (block.blockType === 'mediaFigure') block.alt = oldAlt ?? null
    fields.push({path:'/blocks/' + block.blockKey + '/imageSlots',label:'区段 ' + (i+1) + ' · ' + block.blockKey,
      current:'当前图位、取景与说明',historical:'恢复该区段历史配图，保留现有使用许可'})
  }
  if (fields.length) return { changes:{ layout },fields }
}
