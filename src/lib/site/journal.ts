import { hasOriginal } from '../trust/records'
import { documentLink } from '../trust/document-policy'
import { encodeRouteSlug, readableSegment } from './routes'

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
  year: number | null
  number: number | null
  total?: number | null
  journal?: string
  issueDate?: string
  contents?: string[]
  reports?: { title:string; href:string; date:string }[]
  title: string
  summary: string
  href: string
  cover: { src: string; alt: string } | null
  originals: { title: string; href: string; language?:Locale | 'zh-en' }[]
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

// Historical year/number pairs share the original default publication. An
// unknown year and the date of a linked article never produce an annual key.
export function issueIdentity(page: Row) {
  const journal = page.journalKey ?? 'main'
  const total = positive(page.issueTotal)
  const year = positive(page.issueYear)
  const number = positive(page.issueNumber)
  if (!slug(journal) || page.issueTotal != null && !total || page.issueYear != null && !year ||
      page.issueNumber != null && !number || !total && !(year && number)) return null
  const keys:string[] = []
  const prefix = journal === 'main' ? '' : journal + ':'
  if (total) keys.push(prefix + 'total:' + total)
  if (year && number) keys.push(prefix + year + ':' + number)
  return {journal,total,year:year && number ? year : null,number:year && number ? number : null,keys}
}

export function findIssueConflict(proposed: {
  siteId: number | string
  year?: unknown
  number?: unknown
  total?: unknown
  journalKey?: unknown
  currentPageId?: number | string
}, candidates: readonly Row[]) {
  const { siteId, year, number, currentPageId } = proposed
  const owner = id(siteId)
  const self = id(currentPageId)
  const identity = issueIdentity({issueYear:year,issueNumber:number,issueTotal:proposed.total,journalKey:proposed.journalKey})
  if (!owner || !identity || (currentPageId !== undefined && !self)) {
    return { valid: false, conflict: false } as const
  }
  const conflict = candidates.some(row => row.featureKind === 'journalIssue' && relation(row.site) === owner &&
    (!self || id(row.id) !== self) && issueIdentity(row)?.keys.some(k => identity.keys.includes(k)))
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
  return { title, href: documentLink(site,documentId,a.revision,locale),
    language:doc.languageTag === 'zh-en' ? 'zh-en' : locale }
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
  photos?: ReadonlyMap<number,{src:string;alt?:string;revision:number}>
  reports?: readonly Row[]
  year?: unknown
  total?: unknown
}): {filter:Filter;years:number[];entries:PublicJournalIssue[];selectedTotal?:number|null;archiveAvailable?:boolean} {
  const owner = id(site.id)
  const filter = journalFilter(input.year)
  const empty = { filter, years: [], entries: [] }
  if (!owner || !slug(site.slug) || site.siteStatus !== 'active' || site._status !== 'published' ||
      (locale !== 'zh' && (locale !== 'en' || site.bilingual !== true))) return empty
  const documents = byId(input.documents ?? [])
  const media = byId(input.media ?? [])
  const reports = byId(input.reports ?? [])
  const issues: (NonNullable<ReturnType<typeof issueIdentity>> & { path:string; page:Row })[] = []
  const paths = new Map<string, number>()
  const dates = new Map<string, number>()
  for (const page of byId(input.pages).values()) {
    const path = issuePath(page.slug)
    const identity = issueIdentity(page)
    if (page.featureKind !== 'journalIssue' || relation(page.site) !== owner || page._status !== 'published' ||
        !path || !identity) continue
    issues.push({ page, path, ...identity })
    paths.set(path, (paths.get(path) ?? 0) + 1)
    for (const key of identity.keys) dates.set(key, (dates.get(key) ?? 0) + 1)
  }
  const eligible = issues.filter(({ path, keys, page }) =>
    paths.get(path) === 1 && keys.every(key => dates.get(key) === 1) && text(page.title))
  const years = [...new Set(eligible.flatMap(issue => issue.year ? [issue.year] : []))].sort((a,b) => b-a)
  const selected = input.total == null || input.total === '' ? undefined : id(input.total)
  const entries = eligible.filter(row => (selected === undefined || !!selected && row.total === selected) &&
    (filter.kind === 'all' || (filter.kind === 'year' && row.year === filter.value)))
    .sort((a,b) => (b.total ?? 0) - (a.total ?? 0) || (b.year ?? 0) - (a.year ?? 0) ||
      (b.number ?? 0) - (a.number ?? 0) || a.path.localeCompare(b.path)).map(({ path, year, number, total, page }) => {
      const docIds = Array.isArray(page.relatedDocuments) ? [...new Set(page.relatedDocuments.map(relation))] : []
      const cover = relation(page.coverMedia)
      const image = cover && input.photos?.get(cover)
      const news = Array.isArray(page.archivePostIds) ? [...new Set(page.archivePostIds.map(id))] : []
      return {
        year, number, total, title: text(page.title), summary: text(page.summary),
        journal:text(page.journalName),issueDate:text(page.issueDate),
        contents:text(page.issueContents).split(/\r?\n/).map(text).filter(Boolean),
        reports:news.flatMap(key => {
          const post = key ? reports.get(key) : null
          if (!post || post._status !== 'published' || !['company_news','industry_news'].includes(String(post.category)) ||
              relation(post.site) !== owner || !readableSegment(post.slug) || !text(post.title)) return []
          return [{title:text(post.title),date:text(post.publishedAt).slice(0,10),
            href:'/sites/'+site.slug+'/news/'+encodeRouteSlug(post.slug)+(locale === 'en' ? '?lang=en' : '')}]
        }),
        href: '/sites/' + site.slug + '/' + path + (locale === 'en' ? '?lang=en' : ''),
        cover: image && image.revision === page.coverRevision
          ? { src:image.src,alt:image.alt || text(page.title) }
          : cover && page.coverRevision == null ? art(owner, media.get(cover)) : null,
        originals: site.downloads === true ? docIds.flatMap(key => {
          const doc = key ? documents.get(key) : undefined
          const entry = doc ? original(doc, owner, site.slug, locale) : null
          return entry ? [entry] : []
        }) : [],
      }
    })
  return { filter, years, entries, selectedTotal:selected }
}
