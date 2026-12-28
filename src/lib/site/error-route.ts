import { hasAsciiControl } from '../ascii-controls'
import { decodeRoutePath, encodeRouteSlug, pageNumber, readablePageSlug, validSlug } from './routes'

// A Next not-found segment receives neither params nor searchParams. Keep only
// the local directory and bounded list state. Never carry the failed slug,
// the referrer, a caller-supplied return URL or a preview capability.
export const errorRouteHeader = 'x-hy-site-directory'
export const missingPageHeader = 'x-hy-site-missing'

export function errorRoute(pathname:string, query:URLSearchParams) {
  if (!pathname.startsWith('/sites/') || query.has('preview')) return
  const [, ,slug, ...segments] = pathname.split('/')
  if (!validSlug(slug)) return
  const root = '/sites/' + slug
  const section = segments[0]
  const filters = new URLSearchParams()
  function keep(key:string) {
    const values = query.getAll(key)
    if (key !== 'grade' && values.length !== 1) return
    for (const value of new Set(values)) {
      if (!value.trim() || value.length > 128 || hasAsciiControl(value)) continue
      filters.append(key,value)
      if (filters.getAll(key).length === 2) break
    }
  }
  let directory = ''
  if (section === 'products' || section === 'news') {
    directory = section
    for (const key of section === 'news' ? ['tab','year','q','kind'] :
      ['tab','q','category','use','app','grade','kind','order','process','size']) keep(key)
    const page = pageNumber(query.getAll('page').length === 1 ? query.get('page') : null)
    if (page > 1) filters.set('page',String(page))
  } else if (segments.length > 1 && segments.length <= 5) {
    const parent = decodeRoutePath('/' + segments.slice(0,-1).join('/'))?.slice(1)
    if (readablePageSlug(parent,false) && parent.length <= 256) directory = encodeRouteSlug(parent)
    if (directory === 'journal') {
      keep('year')
      keep('total')
    }
  }
  return root + (directory ? '/' + directory : '') + (filters.size ? '?' + filters : '')
}
