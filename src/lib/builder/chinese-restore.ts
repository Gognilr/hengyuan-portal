import { isDeepStrictEqual } from 'node:util'
import type { Obj } from './command-utils'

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
