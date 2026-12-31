import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { effectiveGrants, hasPlatform } from '../../access/policy'
import { assignedBrand, isBrandKey } from '../design/brand-contract'
import { retireDomainClaims } from './domain-store'
import { fail, fields, id, positive, type Obj } from './command-utils'
import { appendEvent, database, expectRevision, firstRow, getRevision, isNewBuilderSite, recordWrite } from './store'

type State = 'active' | 'staging' | 'paused'
type Owner = { enterprise_key: string | null; resume_state: State | null }
type Site = Owner & { site_status: State | null; _status: string | null
  brand_pack: string | null; cover_image_url: string | null; design_version: string | null }
type Enterprise = { id: number; name: string }

export function requireLifecycle(req: PayloadRequest) {
  if (!hasPlatform(req.user, 'site.lifecycle')) fail('DENIED')
}

function companyName(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || Array.from(value.trim()).length > 120 ||
      /[\p{Cc}\p{Cs}]/u.test(value)) fail('FORMAT', '/enterpriseName', '请填写不超过 120 字的企业名称。')
  return value.trim()
}

async function existingCompany(req: PayloadRequest, value: unknown) {
  requireLifecycle(req)
  const enterpriseId = id(value)
  const db = await database(req)
  if (!await firstRow(db, sql`SELECT 1 FROM site_enterprises WHERE id=${+enterpriseId}`)) {
    fail('NOT_FOUND', '/enterpriseId', '企业记录已变化，请重新选择。')
  }
  return enterpriseId
}

// A creator without the platform lifecycle duty can start an independent
// company with their first site. Names are never an ownership lookup.
export async function creationOwner(req: PayloadRequest, input: Obj, siteName: string) {
  const { enterpriseId, enterpriseName } = input
  if (enterpriseId !== undefined || enterpriseName !== undefined) {
    requireLifecycle(req)
    if (enterpriseId !== undefined && enterpriseName !== undefined) fail('FORMAT')
    if (enterpriseId !== undefined) return { id: await existingCompany(req, enterpriseId) }
  }
  return { name: companyName(enterpriseName === undefined ? siteName : enterpriseName) }
}

async function addCompany(req: PayloadRequest, name: string) {
  const db = await database(req)
  const row = await firstRow<Enterprise>(db, sql`INSERT INTO site_enterprises(name) VALUES(${name}) RETURNING id,name`)
  if (!row || row.name !== name) fail('RETRY_LATER')
  return String(positive(row.id))
}

export async function registerEnterprise(req: PayloadRequest, input: Obj, requestId: string) {
  requireLifecycle(req)
  const name = companyName(fields(input, ['requestId','name']).name)
  const enterpriseId = await addCompany(req, name)
  const eventId = await appendEvent(req, { actorId: req.user!.id, requestId, siteId: 'platform',
    objectKind: 'enterprise', objectId: enterpriseId, action: 'register', fromRev: null, toRev: 1, outcome: 'success' })
  return { siteId: 'platform', result: { enterpriseId, name, eventId } }
}

export async function assignNewSite(req: PayloadRequest, siteId: string, owner: Awaited<ReturnType<typeof creationOwner>>) {
  if (!hasPlatform(req.user, 'site.create') || !await isNewBuilderSite(req, +siteId)) fail('DENIED')
  const enterpriseId = owner.id !== undefined ? owner.id : await addCompany(req, owner.name)
  const db = await database(req)
  const row = await firstRow(db, sql`INSERT INTO site_ownerships(site_key,enterprise_key)
    VALUES(${siteId},${enterpriseId}) ON CONFLICT(site_key) DO NOTHING RETURNING id`)
  if (!row) fail('STALE')
  return enterpriseId
}

// Only operational metadata is visible to a platform operator. No grants,
// member lists, editorial content, queues or directory state come from here.
export async function lifecycleInventory(req: PayloadRequest, scope: 'all' | 'delegated' = 'all') {
  if (scope === 'all') requireLifecycle(req)
  // A domain operator needs to find a site before its first publication,
  // but must not receive a site draft, other organizations or a fleet list.
  const delegated = scope === 'delegated' ? [...new Set(effectiveGrants(req.user)
    .flatMap(g => g.duty === 'site_access' && g.site ? [g.site] : []))] : []
  if (scope === 'delegated' && !delegated.length) return []
  const restriction = delegated.length ? sql`WHERE s.id IN (${sql.join(delegated.map(site => sql`${site}`), sql`,`)})` : sql``
  const db = await database(req)
  const sites = await db.all<{ id: number; slug: string | null; name: string | null; revision: number
    site_status: State | null; enterprise_key: string | null; brand_pack: string | null
    cover_image_url: string | null; design_version: string | null; updated_at: string; bilingual: number | null
    short_name: string | null }>(sql`
    SELECT s.id,s.slug,s.site_status,o.enterprise_key,o.brand_pack,s.cover_image_url,s.design_version,COALESCE(r.revision,1) AS revision,
      COALESCE(l.name,l.short_name) AS name,s.updated_at,s.enabled_modules_bilingual AS bilingual,
      CASE WHEN s.site_status='active' AND s._status='published' THEN l.short_name END AS short_name
    FROM sites s LEFT JOIN sites_locales l ON l._parent_id=s.id AND l._locale='zh'
      LEFT JOIN site_ownerships o ON o.site_key=CAST(s.id AS TEXT)
      LEFT JOIN builder_revisions r ON r.object_key='site/'||s.id ${restriction} ORDER BY s.id`)
  return sites.map(row => ({
    id: row.id, name: row.name || row.slug || '站点 ' + row.id, slug: row.slug ?? '',
    enterpriseId: row.enterprise_key, state: row.site_status ?? 'staging', revision: Number(row.revision),
    updatedAt: row.updated_at, shortName: row.short_name,
    bilingual: row.bilingual === 1 || (row.bilingual == null && (row.design_version == null || row.design_version === 'legacy')),
    ...(row.design_version === 'v1' && { brandPack: assignedBrand(row.brand_pack,row.cover_image_url) ?? null }),
  }))
}

export async function platformSites(req: PayloadRequest) {
  const sites = await lifecycleInventory(req)
  const db = await database(req)
  const enterprises = await db.all<Enterprise>(sql`SELECT id,name FROM site_enterprises ORDER BY id`)
  return {
    enterprises: enterprises.map(row => ({ id: String(row.id), name: row.name })),
    managedSites: sites.map(({ id, name, slug, state, revision, enterpriseId, brandPack }) => ({
      id: String(id), name, slug, state, revision, enterpriseId, ...(brandPack !== undefined && { brandPack }),
    })),
  }
}

async function operationalSite(req: PayloadRequest, siteId: string) {
  const db = await database(req)
  const row = await firstRow<Site>(db, sql`SELECT s.site_status,s._status,s.design_version,s.cover_image_url,o.enterprise_key,o.resume_state,o.brand_pack
    FROM sites s LEFT JOIN site_ownerships o ON o.site_key=CAST(s.id AS TEXT) WHERE s.id=${+siteId}`)
  if (!row) fail('NOT_FOUND')
  return row
}

export async function changeLifecycle(req: PayloadRequest, siteId: string, input: Obj, requestId: string) {
  requireLifecycle(req)
  const { action, baseRevision, enterpriseId, brandPack } = fields(input,['requestId','action','baseRevision','enterpriseId','brandPack'])
  if (action !== 'pause' && action !== 'resume' && action !== 'transfer' && action !== 'brand') fail('FORMAT')
  if ((action === 'transfer') !== (enterpriseId !== undefined) || (action === 'brand') !== (brandPack !== undefined)) fail('FORMAT')
  const base = positive(baseRevision)
  const db = await database(req)
  const previous = await operationalSite(req, siteId)
  await expectRevision(req, 'site', siteId, base)
  let state = previous.site_status
  let resume = previous.resume_state
  let owner = previous.enterprise_key
  let pack = previous.brand_pack
  if (action === 'brand') {
    if (previous.design_version !== 'v1' || (brandPack !== null && !isBrandKey(brandPack))) fail('FORMAT')
    if ((assignedBrand(pack, previous.cover_image_url) ?? null) === brandPack) fail('STALE')
    // Grants only determine which master may be selected. No staging or
    // published brand is written by this operational command.
    pack = brandPack ?? 'none'
  } else if (action === 'transfer') {
    pack = 'none'
    owner = await existingCompany(req, enterpriseId)
    if (owner === previous.enterprise_key) fail('STALE', '/enterpriseId', '该网站已归属所选企业。')
    await retireDomainClaims(req,siteId)
  } else {
    if (action === 'pause') {
      if ((state != null && state !== 'active' && state !== 'staging') || resume != null) fail('STALE')
      resume = state ?? 'staging'
      state = 'paused'
    } else {
      if (state !== 'paused') fail('STALE')
      // A legacy pause has no saved prior mode. Never turn a draft public.
      state = resume ?? (previous._status === 'published' ? 'active' : 'staging')
      if (state !== 'active' && state !== 'staging') fail('STALE')
      if (state === 'active' && previous._status !== 'published') state = 'staging'
      resume = null
    }
    // All public readers gate on this row. Do not publish a draft, copy a
    // version over the live row or edit any historical snapshot to pause it.
    const changed = await firstRow(db, sql`UPDATE sites SET site_status=${state}
      WHERE id=${+siteId} AND site_status IS ${previous.site_status} RETURNING id`)
    if (!changed) fail('STALE')
  }
  await db.run(sql`INSERT INTO site_ownerships(site_key,enterprise_key,resume_state,brand_pack)
    VALUES(${siteId},${owner},${resume},${pack}) ON CONFLICT(site_key) DO UPDATE SET
    enterprise_key=excluded.enterprise_key,resume_state=excluded.resume_state,brand_pack=excluded.brand_pack`)
  await recordWrite(req, 'site', siteId, false, true)
  const revision = await getRevision(req, 'site', siteId)
  const current = await operationalSite(req, siteId)
  if (revision !== base + 1 || current.site_status !== state || current.enterprise_key !== owner ||
      current.resume_state !== resume || current._status !== previous._status || current.brand_pack !== pack) fail('RETRY_LATER')
  const details = JSON.stringify({ from: previous.site_status, to: state, fromEnterprise: previous.enterprise_key, toEnterprise: owner,
    ...(action === 'brand' && { fromBrand: previous.brand_pack, toBrand: pack }) })
  const eventId = await appendEvent(req, { actorId: req.user!.id, siteId, requestId, details,
    action, objectKind: 'site', objectId: siteId, fromRev: base, toRev: revision, outcome: 'success' })
  return { siteId, result: { siteId, revision, state: state ?? 'staging', enterpriseId: owner, eventId } }
}
