import type { PayloadRequest } from 'payload'
import { hasPlatform } from '../../access/policy'
import { bindFounder } from '../../access/accounts'
import { parseSitePlan } from './site-plan-contract'
import { compileSite, compilePage, compileLayout, compileNavigation } from './compile'
import { CommandError, fail, positive, record, save, scoped, type Obj } from './command-utils'
import { appendEvent, getRevision } from './store'
import { editorialImage } from './editorial-image'

export async function preflight(req: PayloadRequest, input: unknown, siteId?: string) {
  const raw = record(input)
  const site = record(raw.site)
  if (!Object.hasOwn(site, 'shortName') && typeof site.name === 'string') {
    raw.site = { ...site, shortName: Array.from(site.name).slice(0, 32).join('') }
  }
  // Resolve only numeric library keys into public, editorial image records. Never
  // import an existing tenant's media into a new site, even as a super admin.
  const media = new Map<string, number>()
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
  return { ...result, media }
}

/** Caller owns the transaction. Never fall back to a series of standalone writes. */
export async function provision(req: PayloadRequest, requestId: string, input: unknown) {
  if (!req.user || !hasPlatform(req.user, 'site.create')) fail('DENIED')
  const { plan, media } = await preflight(req, input)
  // The path namespace is global. A creator needs only the collision result.
  const existing = await req.payload.db.findOne({
    req, collection: 'sites', where: { slug: { equals: plan.site.slug } }, select: { id: true },
  })
  if (existing) fail('PATH_TAKEN', '/site/slug', '站点路径已占用')
  const { id: created } = await req.payload.create({
    ...scoped(req), locale: 'zh', collection: 'sites', draft: true,
    data: compileSite(plan),
  })
  const siteId = String(positive(created))
  await bindFounder(req, created)
  const ids = new Map<string, number>()
  for (const page of plan.pages) {
    const doc = await req.payload.create({
      ...scoped(req), locale: 'zh', collection: 'pages', draft: true, data: compilePage(created, page),
    })
    ids.set(page.key, positive(doc.id))
  }
  for (const page of plan.pages) {
    if (!page.blocks.length) continue
    const layout = compileLayout(page, ids, media)
    await save(req, 'page', String(ids.get(page.key)), 1, { layout })
  }
  if (plan.navigation.length) {
    await save(req, 'site', siteId, 1, { navigation: compileNavigation(plan, ids) })
  }
  const revision = await getRevision(req, 'site', siteId)
  await appendEvent(req, { actorId: req.user.id, siteId, requestId, action: 'create',
    objectKind: 'site', objectId: siteId, fromRev: null, toRev: revision, outcome: 'success' })
  const result: Obj = {
    siteId, state: 'ready', revision, pageIds: Object.fromEntries(Array.from(ids, ([k,v]) => [k,String(v)])),
    editPath: '/admin/collections/sites/' + siteId,
  }
  return { siteId, result }
}
