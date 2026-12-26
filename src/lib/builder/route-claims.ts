import { sql } from '@payloadcms/db-sqlite'
import {
  decodeRoutePath, encodeRouteSlug, isDedicated, readableAliasSlug, readablePageSlug,
  readableSegment, routeCollisionKey, validOrdinarySlug,
} from '../site/routes'
import type { database } from './store'

type Db = Awaited<ReturnType<typeof database>>
type Id = string | number
type Entry = {
  source: 'published' | 'draft' | 'redirect' | 'claim'
  id: number
  owner: string
  path: string
  original: string | null
  target: string | null
  version: number | null
  statusCode: string | null
  updatedAt: string | null
}
type Route = Entry & { key: string }

/** Only live and latest paths occupy the namespace. In particular, a base
 * draft left by Payload after a rename is not a second current document. */
export async function siteRoutes(db: Db, site: Id): Promise<Route[]> {
  const rows = await db.all<Entry>(sql`
    SELECT CASE WHEN p._status='published' THEN 'published' ELSE 'draft' END AS source,
      p.id, 'page/'||p.id AS owner,
      CASE WHEN p.is_home=1 OR p.slug='home' THEN '/' ELSE '/'||p.slug END AS path,
      p.slug AS original, NULL AS target, NULL AS version, NULL AS statusCode, NULL AS updatedAt
    FROM pages p WHERE p.site_id=${site} AND
      (p._status='published' OR NOT EXISTS (
        SELECT 1 FROM _pages_v v WHERE v.parent_id=p.id AND v.version_site_id=p.site_id AND v.latest=1))
    UNION ALL
    SELECT 'draft', p.id, 'page/'||p.id,
      CASE WHEN v.version_is_home=1 OR v.version_slug='home' THEN '/' ELSE '/'||v.version_slug END,
      v.version_slug, NULL, v.id, NULL, NULL
    FROM _pages_v v JOIN pages p ON p.id=v.parent_id AND p.site_id=v.version_site_id
    WHERE v.version_site_id=${site} AND v.latest=1 AND
      (p._status IS NOT 'published' OR v.version__status IS NOT 'published'
        OR v.version_slug IS NOT p.slug OR v.version_is_home IS NOT p.is_home)
    UNION ALL
    SELECT 'redirect', id, 'redirect/'||id, "from", "from", "to", NULL, status_code, updated_at
    FROM redirects WHERE site_id=${site} AND active=1
    UNION ALL
    SELECT 'claim', id, owner_key, path, NULL, NULL, NULL, NULL, NULL FROM route_claims
    WHERE site_id=${String(site)} AND kind IN ('page','redirect')`)
  return rows.filter(row => row.path).map(row => ({ ...row, key: routeCollisionKey(row.path) }))
}

export function available(routes: Route[], owner: string, path: string) {
  const key = routeCollisionKey(path)
  return !!key && !routes.some(row => row.key === key && (row.owner !== owner || row.path !== path))
}

// Same relative path and legacy fragment handling as the anonymous resolver.
function destination(row: Route) {
  if (!row.target || row.target.includes('?')) return null
  const path = row.target.split('#')[0]
  return path ? decodeRoutePath(path.startsWith('/') ? path : '/' + path) : null
}

export function hasIncomingAlias(routes: Route[], path: string, except?: string) {
  return routes.some(r => r.source === 'redirect' && r.owner !== except && destination(r) === path)
}

/** Closest first. A withdrawal retires these in reverse order to avoid
 * orphaning another rule, including when several aliases share one target. */
export function aliasIndex(routes: Route[]) {
  const parents = new Map<string,Route[]>()
  for (const row of routes) {
    if (row.source !== 'redirect') continue
    const to = destination(row)
    if (to) {
      const group = parents.get(to) ?? []
      group.push(row)
      parents.set(to,group)
    }
  }
  return (path: string) => {
    const rows: Route[] = []
    const queue = new Set([path])
    for (const child of queue) {
      for (const row of parents.get(child) ?? []) {
        rows.push(row)
        const from = decodeRoutePath(row.path)
        if (from) queue.add(from)
      }
    }
    return rows
  }
}

/** Validate the changed chain in both directions. A previously valid long
 * chain must still fit the visitor's hop budget when its last rule changes. */
export function redirectDestination(routes: Route[], owner: string, from: string, to: string) {
  const aliases = routes.filter(r => r.source === 'redirect' && r.owner !== owner)
  let frontier = new Set([from])
  let hops = 1
  while (frontier.size) {
    const parents = aliases.filter(r => frontier.has(destination(r) ?? ''))
    if (!parents.length) break
    if (++hops >= 12) return null
    frontier = new Set(parents.map(row => decodeRoutePath(row.path) ?? ''))
  }
  const seen = new Set([routeCollisionKey(from)])
  let path = decodeRoutePath(to)
  while (path) {
    const key = routeCollisionKey(path)
    if (!key || seen.has(key)) return null
    seen.add(key)
    if (path === '/' || isDedicated(path.slice(1))) return path
    if (!readablePageSlug(path.slice(1),false)) return null
    const candidates = routes.filter(r => r.source !== 'claim' && r.key === key && r.owner !== owner)
    if (candidates.some(r => r.path !== path) || new Set(candidates.map(r => r.owner)).size > 1) return null
    const next = candidates.find(r => r.source === 'redirect')
    if (!next) return path
    if (++hops >= 12 || !readableAliasSlug(path.slice(1)) || !next.target) return null
    path = decodeRoutePath(next.target)
  }
  return null
}

type Reference = { location: string; id: Id; page: number | null; href: string | null }

// Never expose document content or a stored external URL in the lifecycle view.
async function routeReferences(db: Db, site: Id) {
  return db.all<Reference>(sql`
    SELECT 'navigation' AS location,id,page_id AS page,href FROM sites_navigation WHERE _parent_id=${site}
    UNION ALL SELECT 'navigation.children',c.id,c.page_id,c.href FROM sites_navigation_children c
      JOIN sites_navigation n ON n.id=c._parent_id WHERE n._parent_id=${site}
    UNION ALL SELECT 'draft.navigation',n.id,n.page_id,n.href FROM _sites_v_version_navigation n
      JOIN _sites_v s ON s.id=n._parent_id WHERE s.parent_id=${site} AND s.latest=1
    UNION ALL SELECT 'draft.navigation.children',c.id,c.page_id,c.href FROM _sites_v_version_navigation_children c
      JOIN _sites_v_version_navigation n ON n.id=c._parent_id
      JOIN _sites_v s ON s.id=n._parent_id WHERE s.parent_id=${site} AND s.latest=1
    UNION ALL SELECT 'intro',b.id,b.target_page_id_id,NULL FROM pages_blocks_intro b
      JOIN pages p ON p.id=b._parent_id WHERE p.site_id=${site} AND p._status='published'
    UNION ALL SELECT 'contentList',i.id,i.page_id_id,NULL FROM pages_blocks_content_list_items i
      JOIN pages_blocks_content_list b ON b.id=i._parent_id
      JOIN pages p ON p.id=b._parent_id WHERE p.site_id=${site} AND p._status='published'
    UNION ALL SELECT 'draft.intro',b.id,b.target_page_id_id,NULL FROM _pages_v_blocks_intro b
      JOIN _pages_v p ON p.id=b._parent_id WHERE p.version_site_id=${site} AND p.latest=1
    UNION ALL SELECT 'draft.contentList',i.id,i.page_id_id,NULL FROM _pages_v_blocks_content_list_items i
      JOIN _pages_v_blocks_content_list b ON b.id=i._parent_id
      JOIN _pages_v p ON p.id=b._parent_id WHERE p.version_site_id=${site} AND p.latest=1`)
}

export async function routeInventory(db: Db, site: Id) {
  const [record] = await db.all<{slug:string; bilingual:number}>(sql`
    SELECT slug,enabled_modules_bilingual AS bilingual FROM sites WHERE id=${site}`)
  if (!record) return []
  const root = readableSegment(record.slug) ? '/sites/' + encodeURIComponent(record.slug) : null
  const routes = (await siteRoutes(db,site)).filter(row => row.source !== 'claim')
  const references = await routeReferences(db,site)
  const owners = new Map<string,Set<string>>()
  const published = new Map<string,string>()
  for (const r of routes) {
    if (r.key) {
      const group = owners.get(r.key) ?? new Set<string>()
      group.add(r.owner)
      owners.set(r.key,group)
    }
    if (r.source === 'published') published.set(r.owner,r.path)
    if (r.source === 'redirect') references.push({location:'redirect',id:r.id,page:null,href:r.target})
  }
  const locations = new Map<string,Pick<Reference,'location'|'id'>[]>()
  for (const { location,id,page,href } of references) {
    const key = page != null ? 'page/' + page : href && decodeRoutePath(href.split(/[?#]/)[0])
    if (!key) continue
    const refs = locations.get(key) ?? []
    refs.push({ location,id })
    locations.set(key,refs)
  }
  const locales = record.bilingual ? ['zh','en'] : ['zh']
  return routes.map(row => {
    const decoded = decodeRoutePath(row.path)
    const originalURL = root && decoded ? root + (decoded === '/' ? '' : '/' + encodeRouteSlug(decoded.slice(1))) : null
    const conflicts = [...(owners.get(row.key) ?? [])].filter(owner => owner !== row.owner)
    const fallback = row.source === 'redirect' ? row.target : published.get(row.owner)
    const raw = row.source === 'redirect' ? row.original : '/' + (row.original ?? '')
    const keys = [row.owner,decoded,originalURL && decodeRoutePath(originalURL)]
    return {
      siteId: String(site), id: row.id, source: row.source, version: row.version,
      originalSlug: raw && decodeRoutePath(raw) ? row.original : null,
      originalPath: decoded ? row.path : null, originalURL, collisionKey: row.key || null, conflicts,
      ordinary: !!decoded && validOrdinarySlug(decoded.slice(1)),
      languages: locales.map(locale => ({ locale, url: !originalURL ? null :
        originalURL + (locale === 'en' ? '?lang=en' : '') })),
      references: keys.flatMap(key => key ? locations.get(key) ?? [] : []),
      fallbackPath: fallback ? decodeRoutePath(fallback) : null,
    }
  })
}
