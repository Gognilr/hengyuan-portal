import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkTarget, snapshot, sqliteFixture, trace } from './sqlite-fixture'
import { industryPlans, originalIndustryPlans, originalPrecisionProducts, originalShoreFigure, originalShoreImage } from './industry/plans'
import type { GrantInput } from '../../src/access/account-contract'
import type { SitePlanV1 } from '../../src/lib/builder/site-plan-contract'
import { parseSitePlan } from '../../src/lib/builder/site-plan-contract'
import { gradeChoices } from '../../src/components/pilot/materials'
import { materialGradeTable } from '../../src/lib/site/materials/grade-matrix'
import { sameDirectory, usesComparison } from '../../src/lib/builder/legacy'
import { moduleKeys } from '../../src/lib/site/module-catalog'
import { productPage } from '../../src/lib/site/operation-lists'

function nativeFixtureEnvironment() {
  const root = process.env.E12_NATIVE_SQLITE_ROOT
  if (root === undefined) return
  assert.ok(/^\/tmp\/hy-e12-sqlite-[a-z0-9_-]{8}$/.test(root), 'unexpected native fixture root')
  assert.equal(root, process.env.TMPDIR)
  assert.equal(root, tmpdir())
  assert.equal(realpathSync(root), root)
  const info = lstatSync(root)
  assert.ok(info.isDirectory() && (info.mode & 0o777) === 0o700)
  assert.equal(info.uid, process.getuid?.())
  return { PORTAL_SQLITE_TRANSPORT: 'node', PORTAL_NODE_SQLITE_ROOT: root } as const
}

type Target = { kind: 'site' | 'page'; id: string }
type SiteReceipt = { siteId: string; enterpriseId: string; pageIds: Record<string, string>; revision: number; state: string }
type StudioPage = { revision: number; imageBasis: string; fields: { title: string; slug: string; layout: Record<string, unknown>[] } }
const forbidden = /恒源|瑞来|hyshjt|hytcl|sdrlxc/i

await sqliteFixture(import.meta.url, 'e05', async (temp, attach) => {
  assert.ok(!Object.keys(process.env).some(k => k.startsWith('PORTAL_') || k.startsWith('PAYLOAD_') ||
    k.startsWith('NEXT_PUBLIC_') || ['DATABASE_URI','NODE_OPTIONS','NODE_ENV'].includes(k)))
  assert.ok(!readdirSync('.').some(name => name.startsWith('.env') && name !== '.env.example'))
  const nativeDriver = nativeFixtureEnvironment()
  // The real production-profile origin guard requires HTTPS. This reserved
  // domain is used only in in-process Request objects; no external call occurs.
  const origin = 'https://e05.example.invalid'
  const environment = {
    NODE_ENV: 'production', PORTAL_PROFILE: 'production', PORTAL_BUILDER_V1: '1',
    NEXT_PUBLIC_APP_URL: origin, NEXT_TELEMETRY_DISABLED: '1',
    PAYLOAD_SECRET: randomBytes(32).toString('hex'),
    DATABASE_URI: 'file:' + join(temp, 'e05.sqlite'), PORTAL_MEDIA_DIR: join(temp, 'media'),
    ...nativeDriver,
  }
  Object.assign(process.env, environment)
  checkTarget(temp, 'e05.sqlite', 'media')
  const initialized = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/init-production.ts'],
    { env: process.env, encoding: 'utf8', timeout: 120_000 })
  trace('init-exit', { code: initialized.status, signal: initialized.signal })
  assert.equal(initialized.status, 0, 'isolated migrated database did not initialize')
  assert.match(initialized.stdout, /PORTAL_INIT_COMPLETE/)
  if (nativeDriver && /PORTAL_SQLITE_TRANSPORT_READY/.test(initialized.stdout + initialized.stderr)) {
    console.log('E12_NATIVE_E05_INIT_DRIVER_READY')
  }

  const { createLocalReq, getPayload } = await import('payload')
  const { default: config } = await import('../../src/payload.config')
  const { initializeFirstAdmin } = await import('../../src/lib/builder/first-user')
  const { accountView, changeAccount } = await import('../../src/access/accounts')
  const { resolvePublicSite } = await import('../../src/access/publicSite')
  const http = await import('../../src/app/(frontend)/api/builder/v1/[...segments]/route')
  const db = await getPayload({ config })
  attach(db)
  const serial = process.env.QY_SQLITE_SERIES === '1'
  const counts = serial
    ? [await db.count({ collection: 'users' }), await db.count({ collection: 'sites' }),
      await db.count({ collection: 'pages' }), await db.count({ collection: 'media' })]
    : await Promise.all([db.count({ collection: 'users' }), db.count({ collection: 'sites' }),
      db.count({ collection: 'pages' }), db.count({ collection: 'media' })])
  trace('empty-counts', { serial, counts: counts.map(c => c.totalDocs) })
  assert.deepEqual(counts.map(c => c.totalDocs), [0, 0, 0, 0])
  const password = randomBytes(24).toString('hex')
  await initializeFirstAdmin(db, { email: 'founder@example.invalid', password, displayName: '隔离测试管理员' })

  function browser(token: string, scope?: string) {
    return async (method: 'GET' | 'POST' | 'PATCH', path: string, body?: object) => {
      if (method === 'GET' && body !== undefined) throw new TypeError('GET requests cannot have a body')
      const response = await http[method](new Request(origin + '/api/builder/v1/' + path, {
        method, headers: { authorization: 'JWT ' + token, origin,
          ...(scope ? { 'x-builder-session': scope } : {}),
          ...(method !== 'GET' ? { 'x-portal-action': 'builder', 'content-type': 'application/json' } : {}) },
        ...(method !== 'GET' && body ? { body: JSON.stringify(body) } : {}),
      }), { params: Promise.resolve({ segments: path.split('/') }) })
      assert.match(response.headers.get('cache-control') ?? '', /no-store/)
      return { status: response.status, body: await response.json() }
    }
  }

  async function login(email: string) {
    const { token, user: signedIn } = await db.login({ collection: 'users', data: { email, password } })
    assert.ok(token)
    assert.ok(signedIn, 'isolated login must return the authenticated user')
    const { user } = await db.auth({ headers: new Headers({ authorization: 'JWT ' + token }) })
    assert.ok(user && user.collection === 'users' && '_sid' in user && user._sid)
    assert.equal(user.id, signedIn.id)
    const refresh = async () => {
      const begin = await browser(token)('GET', 'sites')
      assert.equal(begin.status, 200)
      assert.equal(begin.body.actorId, String(signedIn.id))
      assert.equal(begin.body.role, signedIn.role)
      assert.match(begin.body.sessionScope, /^[A-Za-z0-9_-]{43}$/)
      return { send: browser(token, begin.body.sessionScope), sessionScope: begin.body.sessionScope,
        sites: begin.body.sites, managedSites: begin.body.managedSites }
    }
    return { ...await refresh(), refresh, token, user }
  }

  const platform = await login('founder@example.invalid')
  assert.deepEqual(platform.sites, [])
  async function inviteEditor(email: string, displayName: string, siteId: string, layoutPageId?: string) {
    const invited = await db.create({ collection: 'users', user: platform.user, overrideAccess: false,
      data: { email, password, displayName, role: 'site_editor' } })
    const local = () => createLocalReq({ user: platform.user, fallbackLocale: false }, db)
    const target = async () => {
      const view = await accountView(await local())
      const account = view.accounts.find(row => row.id === invited.id)
      assert.ok(view.manage && account && !account.frozen)
      return { account, sessionScope: view.sessionScope }
    }
    const pages = { site: Number(siteId), resource: 'pages' as const }
    const grants: GrantInput[] = [{ ...pages, duty: 'site_editor', actions: ['read','edit'] }]
    if (layoutPageId) grants.push({ ...pages, duty: 'designer', actions: ['arrange'], objectId: Number(layoutPageId) })
    let current = await target()
    assert.deepEqual(current.account.grants, [])
    for (const grant of grants) {
      const result = await changeAccount(await local(), { action: 'bind', sessionScope: current.sessionScope,
        target: invited.id, version: current.account.version, requestId: 'editor-' + invited.id + '-' + grant.duty,
        reason: '隔离用例仅授权本站页面操作', grant })
      assert.equal(result.ok, true)
      current = await target()
    }
    assert.deepEqual(current.account.grants.map(({ id: _id, ...grant }) => grant), grants)
    return login(email)
  }

  async function create(plan: SitePlanV1, pageCount: 3 | 4 = 3): Promise<SiteReceipt> {
    const result = await platform.send('POST', 'sites', { requestId: 'create-' + plan.site.slug, plan })
    assert.equal(result.status, 201, JSON.stringify(result.body?.issues))
    assert.equal(result.body.state, 'ready')
    assert.equal(Object.keys(result.body.pageIds).length, pageCount)
    assert.deepEqual(Object.keys(result.body.pageIds).sort(), plan.pages.map(page => page.key).sort())
    assert.match(result.body.enterpriseId, /^[1-9]\d*$/)
    // Founder grants change the session binding. A tab with the previous
    // binding cannot continue using it for this site or the next creation.
    assert.equal((await platform.send('GET', 'sites/' + result.body.siteId + '/pages/zh')).status, 403)
    const next = await platform.refresh()
    assert.notEqual(next.sessionScope, platform.sessionScope)
    const owned = next.managedSites.find((row: { id: string }) => row.id === result.body.siteId)
    assert.equal(owned?.enterpriseId, result.body.enterpriseId)
    const created = next.sites.find((row: { id: string }) => row.id === result.body.siteId)
    assert.ok(created?.permissions.configure && created.permissions.edit && created.permissions.first)
    Object.assign(platform, next)
    assert.equal(await resolvePublicSite(db, { siteSlug: plan.site.slug }), null)
    return result.body as SiteReceipt
  }
  async function publish(plan: SitePlanV1, site: SiteReceipt) {
    const targets: Target[] = [{ kind: 'site', id: site.siteId },
      ...Object.values(site.pageIds).map(id => ({ kind: 'page' as const, id }))]
    const scope = { scope: 'first', targets, locales: plan.site.locales }
    const check = await platform.send('POST', 'sites/' + site.siteId + '/check', scope)
    assert.equal(check.status, 200, JSON.stringify(check.body?.issues))
    assert.equal(check.body.canPublish, true, JSON.stringify(check.body.issues))
    const live = await platform.send('POST', 'sites/' + site.siteId + '/publish', {
      ...scope, requestId: 'publish-' + plan.site.slug, revisionSet: check.body.revisionSet,
    })
    assert.equal(live.status, 200, JSON.stringify(live.body?.issues))
    assert.equal(live.body.visitorPath, '/sites/' + plan.site.slug)
    const publicSite = await resolvePublicSite(db, { siteSlug: plan.site.slug })
    assert.equal(String(publicSite?.id), site.siteId)
    const publicPages = await db.find({ collection: 'pages', draft: false, depth: 0, overrideAccess: false,
      where: { site: { equals: Number(site.siteId) } }, sort: 'slug', user: null })
    assert.deepEqual(publicPages.docs.map(page => page.slug), plan.pages.map(page => page.slug).sort())
    assert.doesNotMatch(JSON.stringify([publicSite, publicPages.docs]), forbidden)
    assert.doesNotMatch(JSON.stringify(publicPages.docs), /"intakePlacement":"contact"/)
    return publicSite
  }

  const plans = industryPlans()
  const siteA = await create(plans.architecture)
  const siteB = await create(plans.precision)
  const siteC = await create(plans.consumer)
  assert.equal(new Set([siteA.enterpriseId,siteB.enterpriseId,siteC.enterpriseId]).size, 3)
  const publicA = await publish(plans.architecture, siteA)
  assert.ok(publicA)
  assert.equal(await resolvePublicSite(db, { siteSlug: plans.precision.site.slug }, 'products'), null)

  const publicB = await publish(plans.precision, siteB)
  assert.ok(publicB && usesComparison(publicB))
  assert.equal((await resolvePublicSite(db, { siteSlug: plans.precision.site.slug }, 'products'))?.id, Number(siteB.siteId))
  assert.equal(await resolvePublicSite(db, { siteSlug: plans.precision.site.slug }, 'prices'), null)
  const sample = await db.create({ collection: 'products', user: platform.user, overrideAccess: false, depth: 0,
    data: { site: Number(siteB.siteId), _status: 'published', seriesCode: 'SYN', name: '合成设备', slug: 'synthetic',
      summary: '隔离验收合成设备，无实际技术规格或商业含义。',
      grades: [{ gradeCode: 'A' }, { gradeCode: 'B' }],
      specMatrix: [{ indicator: '测试', unit: 'U', method: 'M', valueMode: 'gradeEntries',
        gradeEntries: [{ gradeCode: 'B', value: '1–3' }, { gradeCode: 'A', value: '0' }] }] } })
  const own = await db.find({ collection: 'products', depth: 0, overrideAccess: false, user: null,
    context: { publicSiteScope: Number(siteB.siteId) }, where: { id: { equals: sample.id } } })
  assert.equal(own.docs.length, 1)
  const publishedSample = own.docs[0]
  assert.deepEqual(gradeChoices(publishedSample, ['A','A','Z','B']), ['A','B'])
  assert.ok(publishedSample.specMatrix?.[0])
  const gradeTable = materialGradeTable({ productId: publishedSample.id, revision: publishedSample.updatedAt,
    grades: publishedSample.grades, specMatrix: publishedSample.specMatrix }, ['A','A','Z','B'])
  assert.ok(gradeTable.state === 'ready', 'the published keyed matrix must be available')
  assert.deepEqual(gradeTable.rows.map(row => ({ unit: row.unit, method: row.method, cells: row.cells })), [
    { unit: 'U', method: 'M', cells: [
      { gradeCode: 'A', state: 'provided', value: '0' },
      { gradeCode: 'B', state: 'provided', value: '1–3' },
    ] },
  ])
  const rows = await db.find({ collection: 'products', depth: 0, overrideAccess: false,
    context: { publicSiteScope: Number(siteA.siteId) }, user: null, where: { id: { equals: sample.id } } })
  assert.equal(rows.docs.length, 0)

  const editor = await inviteEditor('editor@example.invalid', '第二位合成编辑', siteC.siteId, siteC.pageIds.story)
  assert.deepEqual(editor.sites.map((row: { id: string }) => row.id), [siteC.siteId])
  assert.equal(editor.sites[0].permissions.configure, false)
  assert.equal(editor.sites[0].permissions.upload, false)
  assert.equal(editor.sites[0].permissions.publish, false)
  assert.equal((await editor.send('GET', 'sites/' + siteA.siteId + '/pages/zh')).status, 404)
  const path = 'sites/' + siteC.siteId + '/pages/' + siteC.pageIds.story + '/zh'
  const before = await editor.send('GET', path)
  assert.equal(before.status, 200)
  assert.equal(before.body.canArrange, true)
  const story = before.body as StudioPage

  const { default: sharp } = await import('sharp')
  const images = await import('../../src/app/(frontend)/api/builder/v1/sites/[siteId]/images/route')
  async function uploadImage(siteId: string, bytes: Buffer, ordinal: number | 'shore', alt: string) {
    const form = new FormData()
    form.set('file', new Blob([Uint8Array.from(bytes)], { type: 'image/png' }), 'synthetic-' + ordinal + '.png')
    form.set('requestId', 'upload-synthetic-' + ordinal)
    form.set('locale', 'zh')
    form.set('alt', alt)
    form.set('source', '本次隔离测试生成的纯色图')
    form.set('license', '仅供本隔离站点的页面测试使用')
    form.set('expiresAt', '')
    const uploaded = await images.POST(new Request(origin + '/api/builder/v1/sites/' + siteId + '/images', {
      method: 'POST', body: form, headers: { origin, authorization: 'JWT ' + platform.token,
        'x-portal-action': 'builder', 'x-builder-session': platform.sessionScope },
    }), { params: Promise.resolve({ siteId }) })
    const receipt = await uploaded.json()
    assert.equal(uploaded.status, 201, JSON.stringify(receipt.issues))
    assert.equal(receipt.siteId, siteId)
    assert.ok(Number.isSafeInteger(receipt.mediaId) && receipt.mediaId > 0)
    assert.equal(receipt.revision, 1)
    return receipt as { mediaId: number; revision: number }
  }
  const media: { mediaId: number; revision: number }[] = []
  for (const ordinal of [1, 2]) {
    const bytes = await sharp({ create: { width: 2, height: 2, channels: 3,
      background: ordinal === 1 ? '#354565' : '#654535' } }).png().toBuffer()
    media.push(await uploadImage(siteC.siteId, bytes, ordinal, '合成测试小图 ' + ordinal))
  }
  assert.notEqual(media[0].mediaId, media[1].mediaId)
  let rev = story.revision
  let imageBasis = story.imageBasis
  for (const [i, image] of [...media, null].entries()) {
    assert.match(imageBasis, /^[a-f0-9]{64}$/)
    const saved = await editor.send('PATCH', 'pages/' + siteC.pageIds.story + '/draft', {
      requestId: 'test-media-' + i, locale: 'zh', baseRevision: rev, imageBasis,
      changes: { layout: [...story.fields.layout, ...(image ? [{ blockKey: 'photo', blockType: 'mediaFigure',
        version: 1, variant: 'wide', hidden: false, alt: '合成测试小图',
        imageSlots: [{ slot: 'media', scope: 'shared', device: 'common', media: image.mediaId, mediaVersion: image.revision }],
      }] : [])] },
    })
    assert.equal(saved.status, 200, JSON.stringify(saved.body.issues))
    assert.equal(saved.body.revision, rev + 1)
    rev = saved.body.revision
    const savedPage = await editor.send('GET', path)
    assert.equal(savedPage.status, 200)
    assert.equal(savedPage.body.revision, rev)
    assert.equal(savedPage.body.imageBasis, saved.body.imageBasis)
    imageBasis = savedPage.body.imageBasis
    assert.equal(savedPage.body.fields.title, story.fields.title)
    assert.equal(savedPage.body.fields.layout.some((b: { blockKey: string }) => b.blockKey === 'photo'), !!image)
    assert.deepEqual(savedPage.body.images.map((row: { id: number }) => row.id), image ? [image.mediaId] : [])
  }
  assert.equal((await platform.send('PATCH', 'sites/' + siteC.siteId + '/draft', {
    requestId: 'test-theme-swap', baseRevision: siteC.revision,
    changes: { theme: 'modern-chemical', themeVersion: 1, colorMode: 'inherit' },
  })).status, 200)
  const publicC = await publish(plans.consumer, siteC)
  assert.equal(publicC?.theme, 'modern-chemical')
  assert.equal(publicC?.name, plans.consumer.site.name)
  const visitorDirectory = await db.find({ collection: 'sites', overrideAccess: false, user: null, depth: 0 })
  assert.deepEqual(new Set(visitorDirectory.docs.map(site => site.slug)),
    new Set(Object.values(plans).map(plan => plan.site.slug)))
  assert.ok(visitorDirectory.docs.every(site => site.listed === false))

  // T02-5/E11 draft side alone: the original direct URL, listing and
  // group must not change. A separate operation below proves publication.
  const directoryPath = 'sites/' + siteC.siteId + '/directory'
  const publishedC = await platform.send('GET', 'sites')
  assert.equal(publishedC.status, 200)
  const siteCState = publishedC.body.sites.find((row: { id: string }) => row.id === siteC.siteId)
  assert.ok(siteCState)
  const cmd = { requestId: 'dir-customer-001', baseRevision: siteCState.revision,
    changes: { listed: true, directoryGroup: 'new-fixture-group' } }
  assert.equal((await editor.send('PATCH', directoryPath, cmd)).status, 403)
  const dir = await platform.send('PATCH', directoryPath, cmd)
  assert.equal(dir.status, 200, JSON.stringify(dir.body.issues))
  assert.equal(dir.body.revision, cmd.baseRevision + 1)
  assert.ok(dir.body.eventId)
  const countsForReplay = () => snapshot(join(temp, 'e05.sqlite'), cmd.requestId, 'site/' + siteC.siteId)
  const committed = countsForReplay()
  assert.equal(committed.matching, 1)
  assert.equal(committed.results, 1)
  assert.equal(committed.matchingEvents, 1)
  assert.equal(committed.revision, dir.body.revision)
  const replay = await platform.send('PATCH', directoryPath, cmd)
  assert.equal(replay.status, 200)
  assert.equal(replay.body.revision, dir.body.revision)
  assert.equal(replay.body.eventId, dir.body.eventId)
  const receiptPath = 'requests/' + cmd.requestId
  const receipt = await platform.send('GET', receiptPath)
  assert.equal(receipt.status, 200)
  assert.equal(receipt.body.state, 'ready')
  assert.equal(receipt.body.revision, dir.body.revision)
  assert.equal(receipt.body.eventId, dir.body.eventId)
  assert.equal((await editor.send('GET', receiptPath)).status, 404)
  assert.equal((await editor.send('PATCH', directoryPath, cmd)).status, 403)
  trace('same-key', { request: cmd.requestId, status: [dir.status, replay.status],
    revision: replay.body.revision, eventId: replay.body.eventId })
  assert.deepEqual(countsForReplay(), committed)
  assert.equal((await platform.send('PATCH', directoryPath, {
    ...cmd, requestId: 'dir-customer-stale',
  })).status, 409)
  const privateCopy = await db.findByID({ collection: 'sites', id: Number(siteC.siteId), draft: true,
    user: platform.user, overrideAccess: false })
  assert.equal(privateCopy.listed, true)
  assert.equal(privateCopy.directoryGroup, 'new-fixture-group')
  const visibleCopy = await resolvePublicSite(db, { siteSlug: plans.consumer.site.slug })
  assert.equal(visibleCopy?.id, Number(siteC.siteId))
  assert.equal(visibleCopy?.listed, false)
  assert.equal(visibleCopy?.directoryGroup ?? null, null)

  // Additional lifecycle proofs run after the original three-site assertions.
  // Search is enabled only for this new disposable fixture.
  const lifecyclePlan: SitePlanV1 = {
    ...plans.consumer,
    site: { ...plans.consumer.site, slug:'test-ordinary-search', name:'隔离普通页验收',
      shortName:'普通页验收', modules:['search'] },
  }
  const lifecycle = await create(lifecyclePlan)
  const lifecyclePublic = await publish(lifecyclePlan, lifecycle)
  assert.ok(lifecyclePublic)
  const lifecycleEditor = await inviteEditor('ordinary-editor@example.invalid', '合成普通页编辑', lifecycle.siteId)
  assert.deepEqual(lifecycleEditor.sites.map((row: { id: string }) => row.id), [lifecycle.siteId])
  const { getPublicSitePage, getPublicSiteShell } = await import('../../src/lib/site/queries')
  const { getAllSites, getSiteRedirect, siteSwitches, getProductBySlug, getSiteProducts, getSiteFaqs } =
    await import('../../src/lib/portal-data')
  const { GET: search } = await import('../../src/app/(frontend)/api/search/route')
  const { default:sitemap } = await import('../../src/app/sitemap')
  const { ordinaryPageCases } = await import('./ordinary-page-cases')
  await ordinaryPageCases({
    send:platform.send, editor:lifecycleEditor.send, siteId:lifecycle.siteId,
    sourceId:lifecycle.pageIds.story, otherId:siteA.pageIds.work,
    publicIds:async () => (await db.find({
      collection:'pages', where:{ site:{ equals:Number(lifecycle.siteId) } },
      user:null, draft:false, overrideAccess:false, depth:0, pagination:false, limit:0,
    })).docs.map(row=>String(row.id)),
    publicSurfaces:async (pagePath, title) => {
      const slug = lifecyclePlan.site.slug
      const href = '/sites/' + slug + '/' + pagePath
      const direct = await getPublicSitePage(slug, pagePath, 'zh')
      const params = new URLSearchParams({ site:slug, q:title, lang:'zh' })
      const response = await search(new Request(origin + '/api/search?' + params.toString()))
      assert.equal(response.status, 200)
      const data = await response.json() as { results?: Array<{ href: string; type: string; title: string }> }
      assert.ok(Array.isArray(data.results))
      const matches = data.results.filter(row=>row.href === href)
      assert.ok(matches.length <= 1 && matches.every(row=>row.type === 'page' && row.title === title))
      const map = (await sitemap()).filter(row=>row.url === origin + href)
      assert.ok(map.length <= 1)
      return { direct:direct?.page.title ?? null, search:matches.length === 1, sitemap:map.length === 1,
        redirect:Boolean(await getSiteRedirect(lifecycle.siteId, pagePath, lifecyclePublic)) }
    },
  })

  // Reuse the separate synthetic site's real listing as the positive peer.
  // The original site's unchanged revision still guards directory release.
  const peerPath = 'sites/' + lifecycle.siteId + '/directory'
  const peerBefore = await platform.send('GET', peerPath)
  assert.equal(peerBefore.status, 200)
  const peerCurrent = { listed:false, directoryGroup:null }
  const peerDraft = { listed:true, directoryGroup:cmd.changes.directoryGroup }
  assert.deepEqual(peerBefore.body.current, peerCurrent)
  const peerSaved = await platform.send('PATCH', peerPath, { requestId:'dir-real-peer-draft',
    baseRevision:peerBefore.body.revision, changes:peerDraft })
  assert.equal(peerSaved.status, 200)
  const peerReleased = await platform.send('POST', peerPath + '-publish', { requestId:'dir-real-peer-release',
    baseRevision:peerSaved.body.revision, current:peerCurrent, draft:peerDraft })
  assert.equal(peerReleased.status, 200)
  const anonymousDirectory = await http.GET(new Request(origin + '/api/builder/v1/' + directoryPath),
    { params:Promise.resolve({ segments:directoryPath.split('/') }) })
  assert.equal(anonymousDirectory.status, 401)
  await (await import('./directory/http')).exerciseDirectory(platform.send, editor.send, siteC.siteId,
    dir.body.revision, async () => {
      const slug = plans.consumer.site.slug
      const current = await resolvePublicSite(db, { siteSlug:slug })
      assert.ok(current && String(current.id) === siteC.siteId)
      assert.ok(await getPublicSitePage(slug, 'home', 'zh'), 'the original direct URL remains readable')
      const all = await getAllSites('zh')
      assert.equal(all.some(site=>site.slug === slug), current.listed === true)
      const peer = all.find(site=>site.slug === lifecyclePlan.site.slug)
      assert.ok(peer && String(peer.id) === lifecycle.siteId, 'real listed peer must exist')
      assert.equal(sameDirectory(current, peer),
        current.listed === true && current.directoryGroup === peerDraft.directoryGroup)
      // Matching a public directory group cannot grant a V1 cross-site link.
      assert.deepEqual(siteSwitches(current, all), [])
      return current
    })

  // D1-D uses separate sites. The swap, editor, directory and lifecycle cases
  // above keep their original database population and session assertions.
  const originals = originalIndustryPlans()
  const enterprises = new Set([siteA.enterpriseId, siteB.enterpriseId, siteC.enterpriseId, lifecycle.enterpriseId])
  async function releaseOriginal(plan: SitePlanV1, site: SiteReceipt) {
    assert.ok(!enterprises.has(site.enterpriseId))
    enterprises.add(site.enterpriseId)
    assert.equal((await editor.send('GET', 'sites/' + site.siteId + '/pages/zh')).status, 404)
    const live = await publish(plan, site)
    assert.ok(live)
    assert.equal(live.name, plan.site.name)
    assert.equal(live.starterKey, plan.site.starterKey)
    assert.equal(live.theme, plan.site.theme)
    assert.equal(live.catalogMode, plan.site.catalogMode)
    assert.deepEqual(moduleKeys.filter(key => live.enabledModules?.[key] === true).sort(), [...plan.site.modules].sort())
    const pages = new Map<string, NonNullable<Awaited<ReturnType<typeof getPublicSitePage>>>>()
    for (const page of plan.pages) {
      const view = await getPublicSitePage(plan.site.slug, page.slug, 'zh')
      assert.ok(view)
      assert.equal(view.publicPageId, Number(site.pageIds[page.key]))
      assert.equal(view.site.theme, plan.site.theme)
      assert.equal(view.page.title, page.title)
      assert.equal(view.page.pageRole, page.role)
      assert.doesNotMatch(JSON.stringify(view), forbidden)
      pages.set(page.key, view)
    }
    return { live, pages }
  }

  const a = await create(originals.architecture)
  const { live: studio, pages: projectPages } = await releaseOriginal(originals.architecture, a)
  const projects = projectPages.get('home')
  assert.equal(projects?.bindings?.projects.items?.[0].href, '/sites/' + studio.slug + '/work')
  assert.equal(projects?.bindings?.projects.items?.[0].title, '南庭阅览室')
  assert.equal(await getPublicSiteShell(studio.slug, 'zh', '/products'), null)
  trace('rc22-original', { industry: 'X-A', theme: studio.theme, modules: originals.architecture.site.modules, ok: true })

  const b = await create(originals.precision)
  const { live: equipment } = await releaseOriginal(originals.precision, b)
  assert.ok(usesComparison(equipment))
  for (const route of ['/products', '/downloads', '/support']) {
    const shell = await getPublicSiteShell(equipment.slug, 'zh', route)
    assert.equal(shell?.home, '/sites/' + equipment.slug)
  }
  const actor = { user: platform.user, overrideAccess: false, depth: 0 } as const
  for (const data of originalPrecisionProducts(equipment.id)) {
    await db.create({ collection: 'products', ...actor, data })
  }
  const inventory = (await getSiteProducts(equipment.id, 'zh')).products
  assert.equal(inventory.length, 13)
  assert.deepEqual(productPage(inventory, { page: '2' }).docs.map(row => row.slug), ['cy-13'])
  assert.equal(productPage(inventory, { use: '输送' }).totalDocs, 7)
  assert.equal(productPage(inventory, { use: '定位' }).totalDocs, 6)
  const finder = await getPublicSitePage(equipment.slug, 'home', 'zh')
  assert.equal(finder?.page.finder?.action, '/sites/' + equipment.slug + '/products')
  assert.deepEqual(finder?.page.finder?.fields?.find(field => field.name === 'use')?.options.map(o => o.label).sort(),
    ['定位', '输送'])
  const product = await getProductBySlug(equipment.id, 'cy-01', 'zh', true)
  assert.ok(product && product.name === '设备 CY-01')
  assert.equal((await getPublicSiteShell(equipment.slug, 'zh', '/products/cy-01'))?.home, '/sites/' + equipment.slug)
  assert.equal(await getProductBySlug(studio.id, product.slug, 'zh', true), null)
  const comparison = materialGradeTable({ productId: product.id, revision: product.updatedAt,
    grades: product.grades, specMatrix: product.specMatrix }, ['A', 'B'])
  assert.ok(comparison.state === 'ready')
  assert.deepEqual(comparison.rows.map(({ unit, method, cells }) => ({ unit, method, cells })), [
    { unit: 'U', method: 'M', cells: [
      { gradeCode: 'A', state: 'provided', value: '0' }, { gradeCode: 'B', state: 'not-provided' },
    ] },
    { unit: 'U', method: 'M', cells: [
      { gradeCode: 'A', state: 'provided', value: '≤2' }, { gradeCode: 'B', state: 'provided', value: '1–3' },
    ] },
  ])
  const faq = await db.create({ collection: 'faqs', ...actor, data: { site: equipment.id, category: 'product',
    question: '如何比较 CY-01 的规格？', answer: '在设备详情中选择 A、B 两种规格。' } })
  assert.deepEqual((await getSiteFaqs(equipment.id, 'zh')).map(row => [row.id, row.question, row.answer]),
    [[faq.id, faq.question, faq.answer]])
  assert.deepEqual(await getSiteFaqs(studio.id, 'zh'), [])

  // Exercise the same synthetic source and private, digest-bound TDS route as
  // the original-document suite. No file URL or real-world approval is used.
  const pdf = spawnSync('python', ['-B', 'tests/t1/make-pdf.py', temp], { encoding: 'utf8', timeout: 30_000 })
  assert.equal(pdf.status, 0, pdf.stderr)
  const filePath = join(temp, 'source.pdf')
  const digest = createHash('sha256').update(readFileSync(filePath)).digest('hex')
  const original = await db.create({ collection: 'media', ...actor, filePath, data: { site: equipment.id,
    alt: 'CY-01 隔离合成资料', visibility: 'private', purpose: 'editorial', category: 'tds' } })
  const { GET: getTds } = await import('../../src/app/(frontend)/api/tds/[slug]/route')
  const download = (slug: string) => getTds(new Request(origin + '/api/tds/cy-01?site=' + slug),
    { params: Promise.resolve({ slug: 'cy-01' }) })
  await db.update({ collection: 'products', ...actor, id: product.id, data: { _status: 'published', tdsFile: original.id } })
  assert.equal((await download(equipment.slug)).status, 404)
  const approval = { mediaId: original.id, revision: 'CY-01-R1', issuedAt: '2000-01-01T00:00:00.000Z', sha256: digest }
  await db.update({ collection: 'products', ...actor, id: product.id, data: { _status: 'published', originalApproval: approval } })
  const downloaded = await download(equipment.slug)
  assert.equal(downloaded.status, 200)
  assert.equal(createHash('sha256').update(Buffer.from(await downloaded.arrayBuffer())).digest('hex'), digest)
  assert.equal((await download(studio.slug)).status, 404)
  await db.update({ collection: 'products', ...actor, id: product.id,
    data: { _status: 'published', originalApproval: { ...approval, sha256: null } } })
  assert.equal((await download(equipment.slug)).status, 404)
  assert.equal((await getProductBySlug(equipment.id, product.slug, 'zh', true))?.id, product.id)
  trace('rc22-original', { industry: 'X-B', theme: equipment.theme, modules: originals.precision.site.modules, ok: true })

  const c = await create(originals.consumer, 4)
  const shorePath = 'sites/' + c.siteId + '/pages/' + c.pageIds.shore + '/zh'
  const initial = await platform.send('GET', shorePath)
  assert.equal(initial.status, 200)
  const shore = initial.body as StudioPage
  const file = await uploadImage(c.siteId, await sharp({ create: originalShoreImage }).png().toBuffer(),
    'shore', '沿岸系列空间示意图')
  const saved = await platform.send('PATCH', 'pages/' + c.pageIds.shore + '/draft', {
    requestId: 'original-shore-image', locale: 'zh', baseRevision: shore.revision, imageBasis: shore.imageBasis,
    changes: { layout: [originalShoreFigure(file.mediaId, file.revision), ...shore.fields.layout] },
  })
  assert.equal(saved.status, 200, JSON.stringify(saved.body.issues))
  assert.equal(saved.body.revision, shore.revision + 1)
  const { live: brand, pages: brandPages } = await releaseOriginal(originals.consumer, c)
  const root = '/sites/' + brand.slug
  const home = brandPages.get('home')
  const collections = brandPages.get('collections')
  const detail = brandPages.get('shore')
  assert.equal(home?.bindings?.series.items?.[0].href, root + '/collections')
  assert.equal(collections?.bindings?.index.items?.[0].href, root + '/collections/shore')
  assert.equal(detail?.bindings?.contact.items?.[0].href, root + '/contact')
  const photo = detail?.bindings?.space.image
  assert.ok(photo?.src)
  assert.equal(photo.alt, '沿岸系列空间示意图')
  assert.equal(photo.phone?.src, photo.src)
  assert.equal(photo.focalX, 0.5)
  assert.equal(photo.phone?.focalX, 0.7)
  trace('rc22-original', { industry: 'X-C', theme: brand.theme, modules: originals.consumer.site.modules, ok: true })
  console.log('RC22_ORIGINAL_INDUSTRIES_OK')
}, run => {
  test('E5 fixtures are independent three-page plans; no inherited identity or intake', () => {
    const plans = Object.values(industryPlans())
    assert.equal(new Set(plans.map(plan => plan.site.slug)).size, 3)
    for (const plan of plans) {
      const raw = JSON.stringify(plan)
      const parsed = parseSitePlan(raw)
      assert.equal(parsed.ok, true, JSON.stringify(parsed.issues))
      assert.equal(parsed.summary.pages, 3)
      assert.doesNotMatch(raw, forbidden)
      assert.ok(!plan.site.modules.includes('inquiries'))
      assert.equal(plan.navigation.at(-1)?.to, 'contact')
    }
    assert.equal(industryPlans().architecture.pages.some(page => page.blocks.some(b => 'mediaKey' in b)), false)
  })

  test('RC-22 D1-D original site plans preserve the three starter, theme and module combinations', () => {
    const { architecture, precision, consumer } = originalIndustryPlans()
    const originals = [architecture, precision, consumer]
    assert.equal(new Set([...originals, ...Object.values(industryPlans())].map(plan => plan.site.slug)).size, 6)
    assert.deepEqual(originals.map(({ site }) => [site.starterKey, site.theme, site.catalogMode, site.modules]), [
      ['services', 'editorial-gallery', 'standard', []],
      ['catalog', 'industrial-blue-dark', 'compare', ['products', 'downloads', 'selfService']],
      ['brand', 'modern-chemical', 'standard', []],
    ])
    for (const plan of originals) {
      const raw = JSON.stringify(plan)
      const parsed = parseSitePlan(raw)
      assert.equal(parsed.ok, true, JSON.stringify(parsed.issues))
      assert.doesNotMatch(raw, forbidden)
      assert.equal(plan.navigation.at(-1)?.to, 'contact')
    }
    assert.equal(architecture.pages.some(page => page.blocks.some(block => 'mediaKey' in block)), false)
    assert.equal(precision.pages[0].leadMode, 'finder')
    assert.deepEqual(consumer.pages.map(page => page.slug), ['home', 'collections', 'collections/shore', 'contact'])
  })

  test('T05-1..4 API-backed three-industry isolation in an initially empty migrated database',
    { timeout: 600_000 }, run)
})
