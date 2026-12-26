import { hasOriginal } from '../trust/records'
import { documentLink } from '../trust/document-policy'

type Row = Readonly<Record<string, unknown>>
type Locale = 'zh' | 'en'

export type PublicJournalSite = {
  id: number | string
  slug: string
  siteStatus: string
  _status: string
  // Resolved by the public site adapter, not read from the browser.
  downloads: boolean
  bilingual: boolean
}

export type PublicJournalIssue = {
  year: number
  number: number
  title: string
  summary: string
  href: string
  cover: { src: string; alt: string } | null
  originals: { title: string; href: string }[]
}
type Filter = { kind: 'all' } | { kind: 'year'; value: number } | { kind: 'invalid' }

function object(input: unknown): Row | null {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null
  return input as Row
}

function positive(input: unknown): number | null {
  return typeof input === 'number' && Number.isSafeInteger(input) && input > 0 ? input : null
}

function id(input: unknown): number | null {
  if (typeof input === 'string' && /^[1-9][0-9]{0,15}$/.test(input)) return positive(Number(input))
  return positive(input)
}

function relation(input: unknown) {
  return id(object(input)?.id ?? input)
}

function slug(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
}

function issuePath(input: unknown) {
  if (typeof input !== 'string' || !input.startsWith('journal/')) return null
  const key = input.slice('journal/'.length)
  return slug(key) ? input : null
}

function text(value: unknown) { return typeof value === 'string' ? value.trim() : '' }

/** Preflight for a database uniqueness constraint; callers include drafts and unpublished versions.
 * Skips only valid unrelated rows and the previously resolved current object, never published-state filters.
 * A unique transactional claim on (site, year, issue) remains required to cover competing writes.
 */
export function findIssueConflict(proposed: {
  siteId: number | string
  year: unknown
  number: unknown
  currentPageId?: number | string
}, candidates: readonly Row[]) {
  const { siteId, year, number, currentPageId } = proposed
  const owner = id(siteId)
  const self = id(currentPageId)
  if (!owner || !positive(year) || !positive(number) || (currentPageId !== undefined && !self)) {
    return { valid: false, conflict: false } as const
  }
  const conflict = candidates.some(row => row.featureKind === 'journalIssue' && relation(row.site) === owner &&
    row.issueYear === year && row.issueNumber === number && (!self || id(row.id) !== self))
  return { valid: true, conflict } as const
}

export function journalFilter(value: unknown): Filter {
  if (value === undefined || value === 'all') return { kind: 'all' }
  const year = typeof value === 'string' ? id(value) : null
  return year ? { kind: 'year', value: year } : { kind: 'invalid' }
}

function art(owner: number, media: Row | undefined): PublicJournalIssue['cover'] {
  const filename = text(media?.filename)
  const alt = text(media?.alt)
  // Same-site display media only. Never expose private storage paths or
  // a remote location taken from a record's populated URL.
  if (!media || relation(media.site) !== owner || media.visibility !== 'public' ||
      media.purpose !== 'editorial' || !alt ||
      !['image/jpeg','image/png','image/webp'].includes(String(media.mimeType)) ||
      !/^[\p{L}\p{N}_. -]+\.(?:jpe?g|png|webp)$/iu.test(filename) || filename.startsWith('.')) return null
  return { src: '/api/media/file/' + encodeURIComponent(filename), alt }
}

function original(doc: Row, owner: number, site: string, locale: Locale): PublicJournalIssue['originals'][number] | null {
  const documentId = id(doc.id)
  const title = text(doc.title)
  const a = object(doc.originalApproval)
  if (!documentId || !title || doc.category !== 'journal' || relation(doc.site) !== owner ||
      (doc.languageTag !== locale && doc.languageTag !== 'zh-en') ||
      (Object.hasOwn(doc, '_status') && doc._status !== 'published') ||
      !a || typeof a.mediaId !== 'number' || typeof a.revision !== 'string' || typeof a.issuedAt !== 'string' ||
      typeof a.sha256 !== 'string' || !hasOriginal({ mediaId: a.mediaId, revision: a.revision,
        issuedAt: a.issuedAt, sha256: a.sha256 }) || relation(doc.file) !== a.mediaId) return null
  // Existing endpoint rechecks current owner, visibility, approval and PDF bytes
  // at click time. An attested listing never promises that request will succeed.
  return { title, href: documentLink(site,documentId,a.revision,locale) }
}

function byId(rows: readonly Row[]) {
  const index = new Map<number, Row>()
  const duplicate = new Set<number>()
  for (const row of rows) {
    const key = id(row.id)
    if (!key || duplicate.has(key)) continue
    if (index.has(key)) { duplicate.add(key); index.delete(key) }
    else index.set(key, row)
  }
  return index
}

/**
 * Only from fresh, anonymous scoped queries (locale, fallbackLocale:false, site,
 * active/published; load media and Docs by requested relation IDs rather than
 * enumerating tenants). Never pass admin versions or treat this as a data query.
 */
export function projectJournal(site: PublicJournalSite, locale: Locale, input: {
  pages: readonly Row[]
  documents?: readonly Row[]
  media?: readonly Row[]
  year?: unknown
}) {
  const owner = id(site.id)
  const filter = journalFilter(input.year)
  const empty = { filter, years: [] as number[], entries: [] as PublicJournalIssue[] }
  if (!owner || !slug(site.slug) || site.siteStatus !== 'active' || site._status !== 'published' ||
      (locale !== 'zh' && (locale !== 'en' || site.bilingual !== true))) return empty
  const documents = byId(input.documents ?? [])
  const media = byId(input.media ?? [])
  const issues: { path: string; year: number; number: number; page: Row }[] = []
  const paths = new Map<string, number>()
  const dates = new Map<string, number>()
  for (const page of byId(input.pages).values()) {
    const path = issuePath(page.slug)
    const year = positive(page.issueYear)
    const number = positive(page.issueNumber)
    if (page.featureKind !== 'journalIssue' || relation(page.site) !== owner || page._status !== 'published' ||
        !path || !year || !number) continue
    issues.push({ page, path, year, number })
    paths.set(path, (paths.get(path) ?? 0) + 1)
    const group = year + '/' + number
    dates.set(group, (dates.get(group) ?? 0) + 1)
  }
  const eligible = issues.filter(({ path, year, number, page }) =>
    paths.get(path) === 1 && dates.get(year + '/' + number) === 1 && text(page.title))
  const years = [...new Set(eligible.map(issue => issue.year))].sort((a,b) => b-a)
  const entries = eligible.filter(row => filter.kind === 'all' || (filter.kind === 'year' && row.year === filter.value))
    .sort((a,b) => b.year - a.year || b.number - a.number).map(({ path, year, number, page }) => {
      const docIds = Array.isArray(page.relatedDocuments) ? [...new Set(page.relatedDocuments.map(relation))] : []
      const cover = relation(page.coverMedia)
      return {
        year, number, title: text(page.title), summary: text(page.summary),
        href: '/sites/' + site.slug + '/' + path + (locale === 'en' ? '?lang=en' : ''),
        cover: cover ? art(owner, media.get(cover)) : null,
        originals: site.downloads === true ? docIds.flatMap(key => {
          const doc = key ? documents.get(key) : undefined
          const entry = doc ? original(doc, owner, site.slug, locale) : null
          return entry ? [entry] : []
        }) : [],
      }
    })
  return { filter, years, entries }
}
