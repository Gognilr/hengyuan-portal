import type { LocaleCode } from '../../format'
import { bulletinPolicy, bulletinWindow, corrections, linkedResult } from '../bulletins'
import { readableSegment } from '../routes'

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
  bulletin?: unknown
  publishedAt?: unknown
}
type Scope = { siteId: string | number; siteSlug: string; procurementEnabled: boolean; locale: LocaleCode }
type Stage = 'bidding' | 'awarded' | 'compliance' | 'closed'
const safely = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && v.length <= 120
const stage = (v: unknown): Stage | null =>
  v === 'bidding' || v === 'awarded' || v === 'compliance' || v === 'closed' ? v : null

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
    (n.bulletin != null ? readableSegment(n.slug) : safely(n.slug)) &&
    typeof n.title === 'string' && !!n.title.trim() && !!bulletinWindow(n,scope.locale)
}

function detail(scope: Scope, post: {slug: string; title: string}) {
  return {
    title: post.title,
    href: '/sites/' + scope.siteSlug + '/news/' + encodeURIComponent(post.slug) + (scope.locale === 'en' ? '?lang=en' : ''),
  }
}

/**
 * Accept only already tenant-scoped, current published DTOs from the public
 * loader; related must be resolved independently on each read, never just
 * the populated relationship object or historical/preview results.
 * This projection emits no attachment URLs or evidence of hidden rows.
 */
export function projectNotice(scope: Scope, post: NoticeRead | null | undefined, related?: NoticeRead | NoticeRead[] | null) {
  if (!visible(scope, post)) return { state: 'unavailable' as const }
  const kind = post.category === 'disclosure' ? 'disclosure' as const : 'procurement' as const
  const currentStage = stage(post.procurementStage)
  const archive = bulletinWindow(post,scope.locale)?.archived
  const others = (Array.isArray(related) ? related : [related]).flatMap(row =>
    visible(scope,row) && row.category === post.category && key(row.id) !== key(post.id) && row.slug !== post.slug ? [row] : [])
  const links = kind === 'procurement' && !archive ? others.filter(row => !bulletinWindow(row,scope.locale)?.archived &&
    (currentStage === 'awarded' ? linkedResult(row,post) : linkedResult(post,row))).map(row => ({
      ...detail(scope,row),kind:row.procurementStage === 'awarded' ? 'result' as const : 'origin' as const,
    })) : []
  if (post.bulletin != null && currentStage === 'awarded' && !archive && !links.length) return {state:'unavailable' as const}
  const policy = bulletinPolicy(post.bulletin)
  const {original,updates} = corrections(post,others)
  const changes = [
    ...(original ? [{...detail(scope,original),original:true}] : []),
    ...updates.map(row => ({...detail(scope,row),original:false})),
  ]
  return {
    state: 'available' as const, kind, ...detail(scope, post),
    noticeCode: display(post.noticeCode), deadline: deadline(archive ? null : post.deadline),
    stage: archive ? null : currentStage,
    indexHref: '/sites/' + scope.siteSlug + '/news?tab=' + kind + (scope.locale === 'en' ? '&lang=en' : ''),
    ...(archive ? {archived:true} : {}),
    ...(links.length ? {related:links[0]} : {}),
    ...(links.length > 1 ? {moreResults:links.slice(1)} : {}),
    ...(changes.length ? {changes} : {}),
    ...(!archive && policy?.correction ? {correction:policy.correction} : {}),
  }
}
