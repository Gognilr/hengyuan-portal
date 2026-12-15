import type { LocaleCode } from '../../format'

type Relation = string | number | { id: string | number } | null | undefined
export type NoticeRead = {
  id: string | number
  site: Relation
  category?: unknown
  _status?: unknown
  slug?: unknown
  title?: unknown
  noticeCode?: unknown
  deadline?: unknown
  procurementStage?: unknown
  relatedPost?: Relation
}
type Scope = { siteId: string | number; siteSlug: string; procurementEnabled: boolean; locale: LocaleCode }
type Stage = 'bidding' | 'awarded' | 'compliance' | 'closed'
const safely = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && v.length <= 120
const stage = (v: unknown): Stage | null =>
  v === 'bidding' || v === 'awarded' || v === 'compliance' || v === 'closed' ? v : null
const pair = (a: Stage | null, b: Stage | null) =>
  (a === 'awarded' && (b === 'bidding' || b === 'closed')) ||
  (b === 'awarded' && (a === 'bidding' || a === 'closed'))

function key(ref: Relation) {
  const id = ref && typeof ref === 'object' ? ref.id : ref
  if (typeof id === 'string' && id !== '' && id.trim() === id) return id
  if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) return String(id)
  return
}
const display = (value: unknown) => typeof value === 'string' && value.trim() ? value : null

function deadline(value: unknown) {
  if (value == null || value === '') return { state: 'not-provided' as const }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) {
    return { state: 'unknown' as const }
  }
  const day = value.slice(0, 10)
  const check = new Date(day + 'T00:00:00.000Z')
  if (!Number.isFinite(Date.parse(value)) || !Number.isFinite(check.getTime()) ||
      check.toISOString().slice(0, 10) !== day) return { state: 'unknown' as const }
  return { state: 'provided' as const, value }
}

function visible(scope: Scope, n: NoticeRead | null | undefined): n is NoticeRead & { slug: string; title: string } {
  return !!n && scope.procurementEnabled === true && safely(scope.siteSlug) &&
    !!key(scope.siteId) && key(n.site) === key(scope.siteId) && !!key(n.id) &&
    n._status === 'published' && (n.category === 'procurement' || n.category === 'disclosure') &&
    safely(n.slug) && typeof n.title === 'string' && !!n.title.trim()
}

function detail(scope: Scope, post: {slug: string; title: string}) {
  return {
    title: post.title,
    href: '/sites/' + scope.siteSlug + '/news/' + post.slug + (scope.locale === 'en' ? '?lang=en' : ''),
  }
}

/**
 * Accept only already tenant-scoped, current published DTOs from the public
 * loader; related must be resolved independently on each read, never just
 * the populated relationship object or historical/preview results.
 * This projection emits no attachment URLs or evidence of hidden rows.
 */
export function projectNotice(scope: Scope, post: NoticeRead | null | undefined, related?: NoticeRead | null) {
  if (!visible(scope, post)) return { state: 'unavailable' as const }
  const kind = post.category === 'disclosure' ? 'disclosure' as const : 'procurement' as const
  const currentStage = stage(post.procurementStage)
  const relatedLink = kind === 'procurement' && visible(scope, related) && related.category === 'procurement' &&
    key(post.id) !== key(related.id) && post.slug !== related.slug &&
    key(post.relatedPost) === key(related.id) && key(related.relatedPost) === key(post.id) &&
    pair(currentStage, stage(related.procurementStage))
    ? { ...detail(scope, related), kind: related.procurementStage === 'awarded' ? 'result' as const : 'origin' as const }
    : undefined
  return {
    state: 'available' as const, kind, ...detail(scope, post),
    noticeCode: display(post.noticeCode), deadline: deadline(post.deadline),
    stage: currentStage,
    indexHref: '/sites/' + scope.siteSlug + '/news?tab=' + kind + (scope.locale === 'en' ? '&lang=en' : ''),
    ...(relatedLink ? { related: relatedLink } : {}),
  }
}
