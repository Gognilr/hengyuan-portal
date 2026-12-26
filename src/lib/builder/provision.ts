import type { PayloadRequest } from 'payload'
import { hasPlatform } from '../../access/policy'
import { bindFounder } from '../../access/accounts'
import { parseSitePlan } from './site-plan-contract'
import { compileSite, compilePage, compileLayout, compileNavigation } from './compile'
import { CommandError, documentById, fail, positive, record, requireGrant, save, scoped, type Obj } from './command-utils'
import { appendEvent, getRevision } from './store'
import { editorialImage } from './editorial-image'
import { assignNewSite, creationOwner } from './site-lifecycle'
import { canCopyStructure, emptyLayout, resolveStructure } from './site-structure'

export async function preflight(req: PayloadRequest, input: unknown, siteId?: string, copyFrom?: unknown) {
  const raw = { ...record(input) }
  const site = record(raw.site)
  if (!Object.hasOwn(site, 'shortName') && typeof site.name === 'string') {
    raw.site = { ...site, shortName: Array.from(site.name).slice(0, 32).join('') }
  }
  // Resolve only numeric library keys into public, editorial image records. Never
  // import an existing tenant's media into a new site, even as a super admin.
  const media = new Map<string, number>()
  if (copyFrom !== undefined) {
    if (siteId) fail('FORMAT')
    const result = parseSitePlan(JSON.stringify(raw))
    if (!result.ok) throw new CommandError('INVALID_PLAN', result.issues)
    const structure = await resolveStructure(req, copyFrom, result.plan)
    return { ...result, media, structure }
  }
  const keys = new Set<string>()
  if (Array.isArray(raw.pages)) for (const page of raw.pages) {
    if (Array.isArray(page?.blocks)) for (const block of page.blocks) {
      const k = block?.mediaKey
      if (typeof k === 'string' && /^[1-9]\d{0,15}$/.test(k) && Number.isSafeInteger(+k)) keys.add(k)
    }
  }
  if (keys.size > 576) fail('FORMAT')
  if (keys.size) {
    const rows = await req.payload.find({ ...scoped(req), collection: 'media',
      where: { id: { in: Array.from(keys, Number) } }, limit: keys.size,
    })
    for (const file of rows.docs) {
      if (keys.has(String(file.id)) && editorialImage(file, siteId)) {
        media.set(String(file.id), positive(file.id))
      }
    }
  }
  const result = parseSitePlan(JSON.stringify(raw), new Set(media.keys()))
  if (!result.ok) throw new CommandError('INVALID_PLAN', result.issues)
  return { ...result, media, structure: undefined }
}

/** Caller owns the transaction. Never fall back to a series of standalone writes. */
export async function provision(req: PayloadRequest, requestId: string, input: unknown, ownership: Obj = {}) {
  if (!req.user || !hasPlatform(req.user, 'site.create')) fail('DENIED')
  const { plan, media, structure } = await preflight(req, input, undefined, ownership.copyFrom)
  const owner = await creationOwner(req, ownership, plan.site.name)
  // guardSite checks the global slug in this transaction, before the insert.
  const { id: created } = await req.payload.create({
    ...scoped(req), locale: 'zh', collection: 'sites', draft: true,
    data: compileSite(plan),
  })
  const siteId = String(positive(created))
  await bindFounder(req, created)
  const enterpriseId = await assignNewSite(req, siteId, owner)
  const ids = new Map<string, number>()
  for (const page of plan.pages) {
    const doc = await req.payload.create({
      ...scoped(req), locale: 'zh', collection: 'pages', draft: true, data: compilePage(created, page),
    })
    ids.set(page.key, positive(doc.id))
  }
  for (const page of plan.pages) {
    const layout = structure ? emptyLayout(structure, page.key, ids) : compileLayout(page, ids, media)
    if (!layout.length) continue
    await save(req, 'page', String(ids.get(page.key)), 1, { layout })
  }
  if (plan.navigation.length) {
    await save(req, 'site', siteId, 1, { navigation: compileNavigation(plan, ids) })
  }
  const revision = await getRevision(req, 'site', siteId)
  requireGrant(req, siteId, 'site')
  requireGrant(req, siteId, 'page')
  const saved = await documentById(req, 'site', siteId)
  const live = await documentById(req, 'site', siteId, 'zh', false)
  if (revision !== 1 || saved.slug !== plan.site.slug || saved.siteStatus !== 'staging' ||
      saved._status !== 'draft' || saved.listed !== false || live._status === 'published' ||
      live.siteStatus !== 'staging' || live.listed !== false ||
      (Array.isArray(saved.navigation) ? saved.navigation.length : 0) !== plan.navigation.length) fail('RETRY_LATER')
  const pages = await req.payload.find({ ...scoped(req), collection: 'pages', draft: true, limit: 0, pagination: false,
    where: { site: { equals: created } }, select: { site: true, slug: true, isHome: true, pageRole: true, _status: true } })
  const byId = new Map(pages.docs.map(page => [page.id, page]))
  if (byId.size !== ids.size || pages.totalDocs !== ids.size || plan.pages.some(page => {
    const row = byId.get(ids.get(page.key)!)
    return !row || row.site !== created || row.slug !== page.slug || row._status !== 'draft' ||
      row.pageRole !== page.role || Boolean(row.isHome) !== (page.role === 'home')
  })) fail('RETRY_LATER')
  if (structure) {
    if (!canCopyStructure(req.user, structure.copyFrom.siteId)) fail('DENIED')
    if (structure.copyFrom.expiresAt <= Date.now()) fail('STALE', '/copyFrom', '来源版本已过期，请重新核对。')
  }
  const eventId = await appendEvent(req, { actorId: req.user.id, siteId, requestId, action: 'create',
    details: JSON.stringify({ enterpriseId, newEnterprise: !owner.id }),
    objectKind: 'site', objectId: siteId, fromRev: null, toRev: revision, outcome: 'success' })
  const result: Obj = {
    siteId, enterpriseId, eventId, state: 'ready', revision, pageIds: Object.fromEntries(Array.from(ids, ([k,v]) => [k,String(v)])),
    editPath: '/admin/collections/sites/' + siteId,
  }
  return { siteId, result }
}
