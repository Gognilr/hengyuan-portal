import { dedicated, listHref, readableSegment } from './routes'
import { productPath } from './product-routes'
import type { Locale } from '../design/public-model'

type DedicatedModule = keyof typeof dedicated
export type PublicModulePath =
  | { kind: 'index'; module: DedicatedModule; path: string }
  | { kind: 'detail'; module: 'products' | 'news'; path: string; slug: string }

/** Product and post slugs are not Page.slug. Keep Unicode identifiers, never a path. */
export function detailPath(path: string, slug: unknown) {
  if (path.endsWith('/products')) {
    const detail = productPath(slug)
    return detail ? path.slice(0, -'/products'.length) + detail : undefined
  }
  return readableSegment(slug) ? path + '/' + encodeURIComponent(slug) : undefined
}

/** These are existing dedicated public routes, never arbitrary CMS paths. */
export function publicModulePath(path: string): PublicModulePath | null {
  if (!path.startsWith('/')) return null
  const parts = path.slice(1).split('/')
  const [root, slug] = parts
  if (!Object.hasOwn(dedicated, root)) return null
  if (parts.length === 1) return { kind: 'index', module: root as DedicatedModule, path }
  if (parts.length !== 2 || typeof slug !== 'string' || (root !== 'products' && root !== 'news')) return null
  const encoded = detailPath('/' + root, slug)
  if (!encoded) return null
  return { kind: 'detail', module: root, path: encoded, slug }
}

/** Keep the existing list-return allowlist and the resolved detail address. */
export function publicModuleDetailHref(site: string, route: Extract<PublicModulePath, {kind:'detail'}>,
  lang: Locale, filters: Record<string, unknown> = {}) {
  const query = listHref(site, route.module, lang, filters).split('?')[1]
  return '/sites/' + encodeURIComponent(site) + route.path + (query ? '?' + query : '')
}
