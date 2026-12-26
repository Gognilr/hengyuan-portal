import { sql } from '@payloadcms/db-sqlite'
import { APIError, type CollectionAfterChangeHook, type CollectionAfterDeleteHook,
  type CollectionBeforeChangeHook, type PayloadRequest } from 'payload'
import { currentAccount } from '../../access/current'
import { hasPlatform, positiveId } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { database, firstRow } from '../builder/store'
import { relId } from '../trust/records'
import { productPath } from './product-routes'
import { decodeRoutePath, readableSegment, routeCollisionKey, validSlug } from './routes'

type Db = Awaited<ReturnType<typeof database>>
type Address = { id: number; slug: string | null; source: 'published' | 'draft'; version: number | null }

function conflict(): never {
  throw new APIError('本站已有相同或等价的产品地址，请核对原标识。',409)
}

// A renamed draft may leave an obsolete draft in the base table. Keep the
// live row and the latest version, falling back to a versionless base draft.
async function addresses(db: Db, site: number) {
  const rows = await db.all<Address>(sql`
    SELECT p.id,p.slug,CASE WHEN p._status='published' THEN 'published' ELSE 'draft' END AS source,
      NULL AS version FROM products p WHERE p.site_id=${site} AND (p._status='published' OR
        NOT EXISTS (SELECT 1 FROM _products_v v WHERE v.parent_id=p.id AND v.version_site_id=p.site_id AND v.latest=1))
    UNION ALL
    SELECT p.id,v.version_slug,'draft',v.id FROM _products_v v
      JOIN products p ON p.id=v.parent_id AND p.site_id=v.version_site_id
    WHERE v.version_site_id=${site} AND v.latest=1 AND (p._status IS NOT 'published'
      OR v.version__status IS NOT 'published' OR v.version_slug IS NOT p.slug)`)
  return rows.map(row => {
    const path = productPath(row.slug)
    return { ...row, path, key: path ? routeCollisionKey(path) : null }
  })
}

export const guardProductAddress: CollectionBeforeChangeHook = async ({req,operation,data,originalDoc}) => {
  const product = { ...originalDoc, ...data }
  const site = Number(relId(product.site))
  const create = operation === 'create'
  const id = create ? null : Number(originalDoc?.id)
  if (!positiveId(site) || (!create && (!positiveId(id) || Number(relId(originalDoc.site)) !== site))) {
    throw new APIError('请核对产品所属站点。',422)
  }
  const changed = create || product.slug !== originalDoc.slug
  if (!changed && !req.context.isRestoringVersion) {
    if (product._status !== 'published') return data
    // The incoming form may already report "published" on a draft release.
    // Only the actual live row proves this is an unchanged public address.
    if (await firstRow(await database(req),sql`SELECT 1 FROM products WHERE site_id=${site}
      AND id=${id} AND _status='published' AND slug IS ${product.slug ?? null}`)) return data
  }
  const path = productPath(product.slug)
  if (!path || (changed && !validSlug(product.slug))) {
    throw new APIError('新产品地址限 1 至 48 位小写字母、数字和单个连接短横线。',422)
  }
  const db = await database(req)
  const current = await addresses(db,site)
  const key = routeCollisionKey(path)
  if (!key || current.some(row => row.key === key && (row.id !== id || row.slug !== product.slug))) conflict()
  if (id !== null) {
    const own = current.filter(row => row.id === id)
    // A native save has no reversible URL migration or reference rewrite.
    // Never release a published URL by saving/restoring a different slug.
    if (own.some(row => row.source === 'published' && row.slug !== product.slug) ||
        (changed && (await firstRow(db,sql`SELECT 1 FROM _products_v WHERE parent_id=${id}
          AND version_site_id=${site} AND version__status='published' AND version_slug IS NOT ${product.slug} LIMIT 1`) ||
          (await referenceIndex(db,site))(id,originalDoc.slug).length))) {
      throw new APIError('产品旧址曾发布或仍有引用，请先核对地址对照和回退方案。',409)
    }
  }
  return data
}

// Run inside Payload's transaction, after the server assigns the product ID.
// Link claims are auxiliary. Existing unindexed records still participate in
// the check above and are never rewritten to populate this index.
export const indexProductAddress: CollectionAfterChangeHook = async ({req,operation,previousDoc,data,doc}) => {
  const product = { ...previousDoc, ...data, ...doc }
  // Do not grant the first edited legacy spelling ownership of a whole
  // group of equivalent old addresses, even on a publication status change.
  if (operation !== 'create' && product.slug === previousDoc?.slug) return doc
  const db = await database(req)
  const site = Number(relId(product.site))
  const path = productPath(product.slug)
  if (!positiveId(site) || !positiveId(doc.id) || !path) conflict()
  const owner = 'product/' + doc.id
  const key = site + ':' + routeCollisionKey(path)
  const row = await firstRow(db,sql`INSERT INTO route_claims(site_id,path,kind,owner_key,normalized_key)
    VALUES(${String(site)},${path},'product',${owner},${key})
    ON CONFLICT(normalized_key) DO UPDATE SET path=excluded.path
    WHERE site_id=excluded.site_id AND kind='product' AND owner_key=excluded.owner_key
      AND path=excluded.path RETURNING id`)
  if (!row) conflict()
  const live = await firstRow<{slug:string}>(db,sql`SELECT slug FROM products
    WHERE site_id=${site} AND id=${doc.id} AND _status='published'`)
  await db.run(sql`DELETE FROM route_claims WHERE site_id=${String(site)} AND kind='product'
    AND owner_key=${owner} AND normalized_key<>${key} AND path<>${productPath(live?.slug) ?? path}`)
  return doc
}

export const releaseProductAddress: CollectionAfterDeleteHook = async ({req,id,doc}) => {
  const db = await database(req)
  await db.run(sql`DELETE FROM route_claims WHERE kind='product' AND owner_key=${'product/' + id}`)
  return doc
}

type Reference = { location:string; id:string | number }
type Source = Reference & { product:number | null; href:string | null }

// Legacy page buttons store local hrefs in addition to typed relationships.
// Only fixed schema identifiers are used in these projections.
function buttonReferences(site:number) {
  const links: [string,string,string?][] = [
    ['hero_slider_slides','primary_cta_href','hero_slider'],
    ['hero_slider_slides','secondary_cta_href','hero_slider'],
    ['industry_accordion_items','link_href','industry_accordion'],
    ['featured_products','cta_href'], ['editorial_split','cta_href'],
    ['cta_banner','primary_href'], ['cta_banner','secondary_href'],
  ]
  return sql.join(['pages','_pages_v'].flatMap(table => {
    const draft = table === '_pages_v'
    const block = (name:string) => sql.identifier(table + '_blocks_' + name)
    return links.map(([name,field,parent]) => sql`
      SELECT ${(draft ? 'draft.' : '') + name + '.' + field},r.id,NULL,r.${sql.identifier(field)}
      FROM ${block(name)} r
      ${parent ? sql`JOIN ${block(parent)} b ON b.id=r._parent_id` : sql``}
      JOIN ${sql.identifier(table)} p ON p.id=${parent ? sql`b._parent_id` : sql`r._parent_id`}
      WHERE ${draft ? sql`p.version_site_id=${site} AND p.latest=1` : sql`p.site_id=${site} AND p._status='published'`}
        AND r.${sql.identifier(field)} IS NOT NULL`)
  }),sql` UNION ALL `)
}

// Project only local reference identifiers. Never send saved URLs, page
// content or pricing data to the inventory caller.
async function referenceIndex(db: Db, site: number) {
  const rows = await db.all<Source>(sql`
    SELECT 'prices' AS location,id,product_id AS product,NULL AS href FROM prices WHERE site_id=${site}
    UNION ALL SELECT 'page',p.id,r.products_id,NULL FROM pages_rels r JOIN pages p ON p.id=r.parent_id
      WHERE p.site_id=${site} AND p._status='published'
    UNION ALL SELECT 'draft.page',p.parent_id,r.products_id,NULL FROM _pages_v_rels r
      JOIN _pages_v p ON p.id=r.parent_id WHERE p.version_site_id=${site} AND p.latest=1
    UNION ALL SELECT 'redirect',id,NULL,"to" FROM redirects WHERE site_id=${site} AND active=1
    UNION ALL SELECT 'navigation',id,NULL,href FROM sites_navigation WHERE _parent_id=${site}
    UNION ALL SELECT 'navigation.children',c.id,NULL,c.href FROM sites_navigation_children c
      JOIN sites_navigation n ON n.id=c._parent_id WHERE n._parent_id=${site}
    UNION ALL SELECT 'draft.navigation',n.id,NULL,n.href FROM _sites_v_version_navigation n
      JOIN _sites_v s ON s.id=n._parent_id WHERE s.parent_id=${site} AND s.latest=1
    UNION ALL SELECT 'draft.navigation.children',c.id,NULL,c.href FROM _sites_v_version_navigation_children c
      JOIN _sites_v_version_navigation n ON n.id=c._parent_id
      JOIN _sites_v s ON s.id=n._parent_id WHERE s.parent_id=${site} AND s.latest=1
    UNION ALL ${buttonReferences(site)}`)
  const siteRow = await firstRow<{slug:string}>(db,sql`SELECT slug FROM sites WHERE id=${site}`)
  const root = siteRow && readableSegment(siteRow.slug) ? '/sites/' + siteRow.slug + '/' : null
  const entries = new Map<string,Reference[]>()
  for (const {location,id,product,href} of rows) {
    const raw = href?.split(/[?#]/)[0]
    const path = raw && decodeRoutePath(raw.startsWith('/') ? raw : '/' + raw)
    const key = product ? 'product/' + product : path && root && path.startsWith(root) ? path.slice(root.length-1) : path
    if (!key) continue
    const list = entries.get(key) ?? []
    list.push({location,id})
    entries.set(key,list)
  }
  return (id:number, slug:unknown) => [
    ...(entries.get('product/' + id) ?? []),
    ...(readableSegment(slug) ? entries.get('/products/' + slug) ?? [] : []),
  ]
}

/** Read-only counterpart to legacyRouteInventory. A fallback identifies the
 * same product's unambiguous live path, never a proposed redirect. */
export async function legacyProductInventory(req: PayloadRequest, site: number) {
  if (!positiveId(site) || !hasPlatform(await currentAccount(req),'site.lifecycle')) {
    throw new APIError('无权查看产品地址对照。',403)
  }
  const db = await database(req,true)
  const record = await firstRow<{slug:string; designVersion:string | null; bilingual:number | null}>(db,
    sql`SELECT slug, design_version AS designVersion, enabled_modules_bilingual AS bilingual FROM sites WHERE id=${site}`)
  if (!record) return []
  const root = readableSegment(record.slug) ? '/sites/' + encodeURIComponent(record.slug) : null
  const locales = moduleEnabled({ designVersion:record.designVersion, enabledModules:{
    bilingual: record.bilingual == null ? null : record.bilingual === 1,
  } },'bilingual') ? ['zh','en'] : ['zh']
  const rows = await addresses(db,site)
  const references = await referenceIndex(db,site)
  const owners = new Map<string,Set<number>>()
  const published = new Map<number,string>()
  const ambiguous = new Set<string>()
  const used = new Set<string>()
  for (const row of rows) {
    if (!row.key || !row.path) continue
    const group = owners.get(row.key) ?? new Set<number>()
    group.add(row.id)
    owners.set(row.key,group)
    if (row.source === 'published') {
      if (used.has(row.path)) ambiguous.add(row.path)
      used.add(row.path)
      published.set(row.id,row.path)
    }
  }
  return rows.map(row => {
    const originalURL = root && row.path ? root + row.path : null
    const fallback = published.get(row.id)
    return {
      siteId:String(site), id:row.id, source:row.source, version:row.version, kind:'product' as const,
      originalSlug:row.slug, originalPath:row.path ?? null, originalURL, collisionKey:row.key,
      conflicts:row.key ? [...(owners.get(row.key) ?? [])].filter(id => id !== row.id) : [],
      languages:locales.map(locale => ({locale,url:originalURL && originalURL + (locale === 'en' ? '?lang=en' : '')})),
      references:references(row.id,row.slug),
      fallbackPath:fallback && !ambiguous.has(fallback) ? fallback : null,
    }
  })
}
