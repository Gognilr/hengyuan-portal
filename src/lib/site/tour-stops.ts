import { e9Id, e9Scope, e9Slug, e9Text, type E9Locale, type E9Site } from './applications'

type TourPage = Readonly<{ id: unknown; site: unknown; slug: unknown; _status?: unknown }>
type PointInput = Readonly<{ key?: unknown; order?: unknown; title?: unknown; body?: unknown }>
type PointLink = Readonly<{ title: string; href: string }>
export type TourPoint = Readonly<{
  key: string
  anchor: string
  title: string
  body: string
  previous: PointLink | null
  next: PointLink | null
  back: PointLink
  /** An unavailable assignment must not silently revert to a package still. */
  assignedImage?: boolean
  image?: {src:string;alt:string}
  reading?: PointLink
}>

/** E9.2 static navigation. The caller reads points from the same published
 * tour page in the selected locale. No URL, image or player configuration can
 * reach this text-only output. Missing/failed resources never alter the route. */
export function projectTourStops(input: {
  site: E9Site
  page: TourPage
  locale: E9Locale
  stops: readonly PointInput[]
}) {
  const scope = e9Scope(input.site, input.locale)
  if (!scope || input.page._status !== 'published' || input.page.slug !== 'tour' ||
      !e9Id(input.page.id) || e9Id(input.page.site) !== scope.siteId) return null

  const keys = new Map<string, number>()
  const candidates: { key: string; order: number; title: string; body: string }[] = []
  for (const row of input.stops) {
    if (!row || !e9Slug(row.key)) continue
    keys.set(row.key, (keys.get(row.key) ?? 0) + 1)
    const title = e9Text(row.title, 120)
    const body = e9Text(row.body, 5000)
    if (typeof row.order !== 'number' || !Number.isSafeInteger(row.order) || row.order < 0 || !title || !body) continue
    candidates.push({ key: row.key, order: row.order, title, body })
  }
  const sorted = candidates.filter(r => keys.get(r.key) === 1)
    .sort((a,b) => a.order - b.order || (a.key === b.key ? 0 : a.key < b.key ? -1 : 1))
  if (!sorted.length) return null

  const href = scope.href('/tour')
  const indexAnchor = 'tour-index'
  const pointAnchor = (key: string) => 'tour-stop-' + key
  const link = (p: typeof sorted[number] | undefined): PointLink | null =>
    p ? { title: p.title, href: '#' + pointAnchor(p.key) } : null
  const back = { title: input.locale === 'en' ? 'Back to tour index' : '返回导览目录', href: '#' + indexAnchor }
  const points: TourPoint[] = sorted.map(({ key,title,body },i) => ({
    key, anchor: pointAnchor(key), title, body, previous: link(sorted[i-1]), next: link(sorted[i+1]), back,
  }))
  return {
    href, indexAnchor, points,
    index: sorted.map(p => ({ title: p.title, href: '#' + pointAnchor(p.key) })),
    exit: { title: input.locale === 'en' ? 'Back to site home' : '返回本站首页', href: scope.href('') },
  }
}
