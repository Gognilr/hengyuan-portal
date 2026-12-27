import { hasAsciiControl } from '../ascii-controls'
import { decodeRoutePath, isDedicated, readableAliasSlug, readablePageSlug } from '../site/routes'

// Rules are relative to the current tenant. Language is chosen at request
// time. No rule can carry a query, an intake anchor or a second site root.
export function redirectPath(value: unknown, source: boolean): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || hasAsciiControl(value)) return null
  const decoded = decodeRoutePath(value)
  if (!decoded || decoded === '/') return null
  const slug = decoded.slice(1)
  if (slug.split('/').some(part => /^(?:complaint|report|protected)$/i.test(part.normalize('NFKC')))) return null
  const valid = source ? readableAliasSlug(slug) : isDedicated(slug) || readablePageSlug(slug,false)
  return valid ? decoded : null
}
