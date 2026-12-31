import assert from 'node:assert/strict'
import { existsSync, mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import type { Actor } from '../../src/access/current'
import type { AccountCommand, GrantInput } from '../../src/access/account-contract'
import type { WorkbenchPage, WorkbenchQuery } from '../../src/lib/builder/workbench-contract'
import type { IntakeKind, IntakeRoute, IntakeSettings } from '../../src/lib/intake/contract'
import type { DeskDetail, DeskPage, DeskQueue } from '../../src/lib/intake/desk-contract'
import type { ProtectedPage, ProtectedQueue, ProtectedRoute, ProtectedSettings } from '../../src/lib/intake/protected-contract'
const temp = mkdtempSync(path.join(os.tmpdir(), 'hy-s1-'))
const origin = 'https://s1.example.invalid'
process.env.NEXT_PUBLIC_APP_URL = origin
process.env.DATABASE_URI = 'file:' + path.join(temp, 'fixture.db')
process.env.PAYLOAD_SECRET = randomBytes(32).toString('hex')
process.env.PORTAL_MEDIA_DIR = path.join(temp, 'uploads')
process.env.PORTAL_BUILDER_V1 = '1'
const { resolvePortalRuntime } = await import('../../src/portal-runtime')
const runtime = resolvePortalRuntime(process.env)
assert.equal(runtime.profile, 'development')
assert.equal(runtime.databasePath, path.join(temp, 'fixture.db'))
assert.equal(existsSync(runtime.databasePath), false)
const [
  { getPayload, createLocalReq },
  { default: config },
  { issuePreview, permitsPreview },
  { resolvePublicSite },
  { publicReceipt, verifyReceipt },
  { initializeFirstAdmin },
  { currentAccount },
  { accountPolicy, can, siteIds },
  { accountView, changeAccount },
] = await Promise.all([
  import('payload'),
  import('../../src/payload.config'),
  import('../../src/access/preview'),
  import('../../src/access/publicSite'),
  import('../../src/access/receipt'),
  import('../../src/lib/builder/first-user'),
  import('../../src/access/current'),
  import('../../src/access/policy'),
  import('../../src/access/accounts'),
])
const p = await getPayload({ config })
const roles = [
  'super_admin',
  'site_admin',
  'site_editor',
  'business',
  'hr',
  'compliance',
  'procurement',
] as const
type Role = typeof roles[number]
type Credentials = { id: number; email: string; password: string }
try {
  let count = 0
  const yes = (b: unknown, msg: string) => {
    assert.ok(b, msg)
    count++
  }
  const site = async (slug: string) =>
    p.create({
      collection: 'sites',
      data: {
        slug,
        domain: slug + '.invalid',
        shortName: slug,
        name: slug,
        siteStatus: 'active',
        theme: 'industrial-blue-dark',
        _status: 'published',
      },
    })
  const a = await site('fixture-a'),
    b = await site('fixture-b')
  const read = async <T extends 'inquiries' | 'suppliers' | 'form-submissions' | 'pages' | 'media'>(collection: T, user?: Actor) => {
    try {
      const result = await p.find({ collection, overrideAccess: false, user, depth: 0, limit: 100 })
      assert.equal(result.totalDocs, result.docs.length, 'scoped count for ' + collection)
      return result.docs
    } catch (e) {
      if (e instanceof Error && 'status' in e && e.status === 403) return []
      throw e
    }
  }
  const local = (user: Actor) => createLocalReq({ user, fallbackLocale: false }, p)
  async function login({ id, email, password }: Credentials) {
    const { token } = await p.login({ collection: 'users', data: { email, password } })
    assert.ok(token)
    const { user } = await p.auth({ headers: new Headers({ authorization: 'JWT ' + token }) })
    assert.ok(user && user.id === id)
    const live = await currentAccount(await createLocalReq({ user }, p))
    assert.ok(live?._sid && live.id === id)
    return { user: live, token, credentials: { id, email, password } }
  }
  const setup = { email: 'setup@s1.invalid', password: randomBytes(32).toString('hex') }
  const adminId = await initializeFirstAdmin(p, { ...setup, displayName: 'S1 setup' })
  const first = { ...setup, id: adminId }
  const founder = await login(first)
  async function snapshot(manager: Actor, target: number) {
    const view = await accountView(await local(manager))
    const row = view.accounts.find(account => account.id === target)
    assert.ok(view.manage && view.actorId === manager.id && row)
    return { row, sessionScope: view.sessionScope }
  }
  async function change(manager: Actor, target: number,
    command: Pick<AccountCommand, 'action' | 'grant' | 'grantId' | 'successor' | 'successorVersion'>) {
    const { row, sessionScope } = await snapshot(manager, target)
    const receipt = await changeAccount(await local(manager), {
      ...command, target, sessionScope, version: row.version, requestId: randomUUID(), reason: 'S1 隔离授权样本',
    })
    assert.equal(receipt.ok, true)
    const next = (await snapshot(manager, target)).row
    assert.equal(next.version, row.version + 1)
    return next
  }
  async function invite(manager: Actor, name: string, role: Role, sites: number[]) {
    const credentials = { email: name + '@s1.invalid', password: randomBytes(24).toString('hex') }
    const invited = await p.create({ collection: 'users', user: manager, overrideAccess: false,
      data: { ...credentials, displayName: name, role, sites } })
    const { row } = await snapshot(manager, invited.id)
    assert.equal(row.version, 1)
    assert.equal(row.legacyRole, undefined)
    assert.deepEqual(row.grants, [])
    return { id: invited.id, ...credentials }
  }
  const initial = (await snapshot(founder.user, adminId)).row
  assert.equal(initial.legacyRole, 'super_admin')
  assert.equal(initial.version, 0)
  assert.ok(initial.grants.every(g => !g.site))
  const lastManager = initial.grants.find(g => g.duty === 'accounts')
  assert.ok(lastManager)
  await assert.rejects(change(founder.user, adminId, { action: 'revoke', grantId: lastManager.id }),
    { status: 409, message: /长期管理员/ })
  assert.deepEqual((await snapshot(founder.user, adminId)).row, initial)
  // The independent grantor cannot inherit the role or site supplied with an invitation.
  const officer = await invite(founder.user, 'grantor', 'super_admin', [a.id])
  await change(founder.user, officer.id, { action: 'bind', grant: { duty: 'accounts', actions: ['accounts'] } })
  const manager = (await login(officer)).user
  const converted = await change(manager, adminId, { action: 'convert' })
  assert.deepEqual(converted.grants, initial.grants)
  assert.equal(await currentAccount(await local(founder.user)), null)
  type Member = Awaited<ReturnType<typeof login>>
  const members = new Map<Role, Member>()
  const session = (role: Role) => {
    const member = members.get(role)
    assert.ok(member)
    return member
  }
  const actor = (role: Role) => session(role).user
  async function bind(target: number, grant: GrantInput) {
    const row = await change(manager, target, { action: 'bind', grant })
    const { id, ...saved } = row.grants[row.grants.length - 1]
    assert.ok(id)
    assert.deepEqual(saved, grant)
  }
  // Use the legacy conversion only to build the proposed grants. Every read
  // below uses persisted assignments and a fresh, authenticated session.
  async function provision(name: string, role: Role, siteId: number) {
    const credentials = await invite(manager, name, role, [siteId])
    const legacy = accountPolicy({ id: credentials.id, role, sites: [siteId] })
    assert.ok(legacy.grants.length && legacy.grants.every(g => g.site === siteId))
    assert.deepEqual(legacy.grants.map(g => g.resource ?? g.duty).sort(),
      role === 'site_admin' ? ['designer', 'publisher', 'site_admin', 'site_editor', 'uploader']
        : role === 'site_editor' ? ['pages', 'posts', 'products'] : [role])
    for (const { id, ...grant } of legacy.grants) {
      assert.ok(id)
      await bind(credentials.id, grant)
    }
    return credentials
  }
  const f = path.join(temp, 'test.png')
  const sharp = (await import('sharp')).default
  await sharp({ create: { width: 3, height: 3, channels: 4, background: '#abbccc' } })
    .png()
    .toFile(f)
  const media = await p.create({
    collection: 'media',
    data: { site: a.id, visibility: 'private', purpose: 'career', alt: 'Fixture' },
    filePath: f,
  })
  const oldFile = path.join(temp, 'legacy.png')
  await sharp(f).resize(4, 4).png().toFile(oldFile)
  const legacyMedia = await p.create({
    collection: 'media', filePath: oldFile,
    data: { site: a.id, visibility: 'private', purpose: 'complaint', alt: 'Legacy fixture' },
  })
  const categories = ['career', 'complaint', 'inquiry'] as const
  for (const s of [a, b])
    for (const category of categories)
      await p.create({
        collection: 'inquiries',
        data: {
          site: s.id,
          receiptNo: '',
          category,
          sourcePage: '/sites/' + s.slug + '/contact',
          ...(s.id === a.id && category === 'career' ? { attachment: media.id } : {}),
          ...(s.id === a.id && category === 'complaint' ? { attachment: legacyMedia.id } : {}),
          status: 'new',
          contactName: 'Fixture',
          phone: '00000000000',
          message: 'Synthetic sample',
        },
      })
  // The old form accepted a caller-supplied page, even for named reports.
  for (const [sourcePage, isAnonymous] of [['/sites/fixture-a/suppliers', false],
    ['/sites/fixture-a/contact', true], ['https://visitor.invalid/contact', false]] as const) {
    await p.create({ collection: 'inquiries', data: {
      site: a.id, category: 'complaint', receiptNo: '', status: 'new', sourcePage, isAnonymous,
      contactName: isAnonymous ? '匿名' : 'Fixture', phone: isAnonymous ? '-' : '00000000000', message: 'Legacy mixed intake',
    } })
  }
  const originals = async () => (await p.find({
    collection: 'inquiries', where: { category: { equals: 'complaint' } }, sort: 'id',
    depth: 0, overrideAccess: true, pagination: false,
  })).docs
  const oldComplaints = await originals()
  assert.equal(oldComplaints.length, 5)
  assert.ok(oldComplaints.some(row => row.attachment === legacyMedia.id))
  // Payload's development push omits the private tables. Apply only the real
  // QY-35 migration here, after seeding the new temporary DB with old originals.
  const { up } = await import('../../src/migrations/20261227_003500_qy35_protected_intake')
  const { sql } = await import('@payloadcms/db-sqlite')
  await up({ db: p.db.drizzle, payload: p, req: await createLocalReq({}, p) })
  assert.deepEqual(await originals(), oldComplaints)
  assert.deepEqual(await p.db.drizzle.all(sql`SELECT id FROM protected_cases`), [])
  const { runBuilderCommand } = await import('../../src/lib/builder/commands')
  // Only an active platform administrator receives all site duties. Lifecycle
  // by itself still only adds the overview for otherwise unassigned sites.
  async function overview(member: Member, filter: Partial<WorkbenchQuery> = {}) {
    const operator = await workbench(member)
    const result = await runBuilderCommand(await local(member.user), 'POST', ['workbench', 'search'], {
      page: 1, size: 3, search: '', enterprise: '', locale: '', state: '', favorite: false,
      draft: false, sort: 'name', ...filter,
    }, operator.scope)
    assert.equal(result.status, 200)
    return result.body as WorkbenchPage & typeof result.body
  }
  const platform = await login(first)
  assert.deepEqual(siteIds(platform.user).sort((x,y)=>x-y),[a.id,b.id])
  assert.ok(accountPolicy(platform.user).grants.every(grant => !grant.site))
  for (const site of [a.id,b.id]) {
    for (const resource of ['pages','posts','products']) {
      assert.ok(can(platform.user,'edit',site,resource) && can(platform.user,'publish',site,resource))
      assert.ok(can(platform.user,'withdraw',site,resource) && can(platform.user,'restore',site,resource))
      assert.ok(!can(manager,'edit',site,resource) && !can(manager,'publish',site,resource))
    }
    assert.ok(can(platform.user,'upload',site,'media') && can(platform.user,'arrange',site,'pages'))
  }
  const inventory = await overview(platform)
  assert.equal(inventory.total, 2)
  assert.deepEqual(inventory.sites.map(row => row.slug), [a.slug, b.slug])
  for (const row of inventory.sites) {
    assert.ok(!row.overviewOnly && !row.studio && !row.hasDrafts && !row.thumbnail && !row.news)
    assert.deepEqual(row.management, {superAdmin:true,read:true,configure:true,domain:true,
      certificate:true,deploy:true,switchTraffic:true})
    assert.ok(!Object.values(row.permissions).some(Boolean))
    assert.ok(row.native.site && row.native.pages && row.native.media)
    assert.ok(row.native.writePost && row.native.editProduct)
    assert.equal(row.pageCount, 0)
    assert.equal(row.productCount, 0)
  }
  assert.equal((await overview(platform, { draft: true })).matched, 0)
  assert.equal((await overview(platform, { search: b.slug })).matched, 1)
  // The accounts-only officer has the same legacy role, but no lifecycle grant.
  assert.equal((await overview(await login(officer))).total, 0)
  const mixed = await provision('overview-editor', 'site_editor', a.id)
  assert.deepEqual((await overview(await login(mixed))).sites.map(row => row.slug), [a.slug])
  await bind(mixed.id, { duty: 'lifecycle', actions: ['site.lifecycle'] })
  const combined = await overview(await login(mixed))
  assert.equal(combined.total, 2)
  assert.deepEqual(combined.sites.map(row => row.slug), [a.slug, b.slug])
  assert.ok(!combined.sites[0].overviewOnly && combined.sites[0].native.pages)
  assert.ok(combined.sites[1].overviewOnly && !combined.sites[1].native.pages)
  for (const row of combined.sites) {
    assert.deepEqual(row.management,{superAdmin:false,read:true,configure:false,domain:false,
      certificate:false,deploy:false,switchTraffic:false})
  }
  const delegate = await invite(manager, 'certificate-manager', 'site_editor', [])
  await bind(delegate.id, {duty:'site_access',site:a.id,actions:['certificate']})
  const delegated = await login(delegate)
  const authorized = await overview(delegated)
  assert.deepEqual(authorized.sites.map(site => site.slug),[a.slug])
  assert.deepEqual(authorized.sites[0].management,{superAdmin:false,read:true,configure:false,domain:false,
    certificate:true,deploy:false,switchTraffic:false})
  const certificateGrant = (await snapshot(manager,delegate.id)).row.grants.find(g => g.duty === 'site_access')
  assert.ok(certificateGrant)
  await change(manager,delegate.id,{action:'revoke',grantId:certificateGrant.id})
  assert.equal(await currentAccount(await local(delegated.user)),null)
  assert.equal((await overview(await login(delegate))).total,0)
  for (const role of roles) {
    const credentials = role === 'super_admin' ? first : await provision(role, role, a.id)
    let member = await login(credentials)
    if (role === 'super_admin') {
      yes(!(await read('inquiries', manager)).length, 'accounts-only officer has no implicit private access')
      yes(!(await read('inquiries', founder.user)).length, 'converted administrator session remains invalid')
    } else if (role === 'site_admin') {
      yes(!(await read('inquiries', member.user)).length, 'no implicit private access for ' + role)
      for (const duty of ['business', 'hr', 'compliance'] as const)
        await bind(credentials.id, { site:a.id, duty, actions: ['receive'] })
      yes(!(await read('inquiries', member.user)).length, 'pre-grant session is invalid for ' + role)
      member = await login(credentials)
    }
    members.set(role, member)
    const rows = await read('inquiries', actor(role))
    const expected: Record<Role, readonly string[]> = {
      hr: ['career'],
      compliance: [],
      business: ['inquiry'],
      site_admin: ['career', 'inquiry'],
      super_admin: ['career', 'inquiry'],
      site_editor: [],
      procurement: [],
    }
    yes(
      rows.length === (role === 'super_admin' ? 4 : expected[role].length),
      'role count ' + role,
    )
    yes(
      rows.every(
        r => expected[role].includes(r.category) && (role === 'super_admin' || r.site === a.id),
      ),
      'tenant and duty ' + role,
    )
    for (const site of [a.id, b.id])
      assert.deepEqual(rows.filter(r => r.site === site).map(r => r.category).sort(),
        role === 'super_admin' || site === a.id ? [...expected[role]].sort() : [])
  }
  yes((await read('inquiries')).length === 0, 'private intake collection excludes anonymous readers')
  const replacement = await invite(manager, 'replacement', 'hr', [])
  const unassigned = await login(replacement)
  yes((await read('inquiries', unassigned.user)).length === 0, 'no assignment')
  const pages = []
  for (const s of [a, b])
    pages.push(await p.create({
      collection: 'pages',
      data: { site: s.id, title: s.slug, slug: 'fixture', _status: 'published',
        pageRole: 'contact', intakePlacement: 'contact' },
    }))
  await p.create({
    collection: 'pages',
    draft: true,
    data: { site: a.id, title: 'Draft', slug: 'fixture-draft', _status: 'draft' } as any,
  })
  yes((await read('pages')).length === 2, 'published only')
  const rec = publicReceipt(p.secret, a.id, 'XJ-20260101-' + '8'.repeat(32))
  yes(
    verifyReceipt(p.secret, a.id, rec) !== null &&
      verifyReceipt(p.secret, b.id, rec) === null &&
      verifyReceipt(p.secret, a.id, rec.split('.')[0]) === null,
    'receipt proof',
  )
  const tgt = { site: a.slug, page: 'fixture', lang: 'zh' },
    editor = actor('site_editor'),
    token = issuePreview(p.secret, editor, tgt, 100, a.id, pages[0].id)
  yes(permitsPreview(p.secret, editor, token, tgt, a.id, 101, pages[0].id), 'current preview')
  yes(!permitsPreview(p.secret, editor, token, tgt, a.id, 101, pages[1].id), 'bound page identity')
  yes(!permitsPreview(p.secret, editor, token, tgt, b.id, 101, pages[0].id), 'bound site identity')
  const otherEditor = await login(await provision('other-editor', 'site_editor', b.id))
  for (const [u, t, time] of [
    [null, tgt, 101],
    [otherEditor.user, tgt, 101],
    [actor('hr'), tgt, 101],
    [editor, { ...tgt, page: 'another' }, 101],
    [editor, { ...tgt, lang: 'en' }, 101],
    [editor, tgt, 400000],
  ] as const)
    yes(!permitsPreview(p.secret, u, token, t, a.id, time, pages[0].id), 'bound preview')
  yes(!(await resolvePublicSite(p, { siteSlug: a.slug, siteId: b.id })), 'site identity must agree')
  await p.update({
    collection: 'sites',
    id: b.id,
    data: { siteStatus: 'paused', _status: 'published' },
  })
  yes(!(await resolvePublicSite(p, { siteSlug: b.slug })), 'paused site absent')
  yes((await read('pages')).length === 1, 'paused parent also hides published children')
  const versionRows = await p.findVersions({
    collection: 'pages',
    user: actor('site_editor'),
    overrideAccess: false,
    depth: 0,
    limit: 100,
  })
  yes(
    versionRows.docs.length > 0 && versionRows.docs.every((d: any) => d.version.site === a.id),
    'own versions',
  )
  const intake = (await import('../../src/app/(frontend)/api/inquiries/route')).POST
  const track = (await import('../../src/app/(frontend)/api/receipt-status/route')).POST
  const search = (await import('../../src/app/(frontend)/api/search/route')).GET
  const submitSupplier = (await import('../../src/app/(frontend)/api/suppliers/route')).POST
  const { publicIntake } = await import('../../src/lib/intake/public')
  const desk = await import('../../src/app/(frontend)/api/builder/v1/sites/[siteId]/intake-desk/[queue]/[target]/route')
  const protectedDesk = await import('../../src/app/(frontend)/api/builder/v1/sites/[siteId]/protected/[queue]/[target]/route')
  function req(data: unknown, key?: string) {
    return new Request(origin + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key && { 'Idempotency-Key': key }) },
      body: JSON.stringify(data),
    })
  }
  const newKey = () => new Date().toISOString().slice(0, 10).replaceAll('-', '') + '-' + randomUUID()
  const submit = (data: unknown, key = newKey()) => req(data, key)
  async function accepted(response: Response, prefix: string, status = 201): Promise<string> {
    assert.equal(response.status, status)
    const result = await response.json()
    assert.equal(result.ok, true)
    assert.equal(result.query, true)
    assert.equal(result.notification, 'sent')
    const number = verifyReceipt(p.secret, a.id, result.receiptNo)
    assert.ok(number && number.startsWith(prefix + '-'))
    assert.equal(result.receiptNo, publicReceipt(p.secret, a.id, number))
    assert.equal(verifyReceipt(p.secret, b.id, result.receiptNo), null)
    return result.receiptNo
  }

  const publisher = { user: actor('site_admin'), overrideAccess: false }
  const doc = await p.create({
    ...publisher, collection: 'custom-forms',
    data: {
      site: a.id, title: 'Synthetic', slug: 'fixture-form', active: true,
      fields: [{ name: 'sample', label: 'Sample', fieldType: 'text', required: true }],
    },
  })
  const product = await p.create({
    ...publisher, collection: 'products',
    data: {
      name: 'Synthetic Material', slug: 'fixture-material', seriesCode: 'FM', summary: 'Test',
      grades: [{ gradeCode: 'G2' }, { gradeCode: 'G1' }],
      applications: [{ label: 'Synthetic Application' }],
      site: a.id, _status: 'published',
    },
  })
  // A historical procurement role lacks claim. Give the new channel its own
  // operator and restrict the form operator to this particular definition.
  const buyer = await invite(manager, 'supplier-handler', 'site_editor', [])
  await bind(buyer.id, { site: a.id, duty: 'procurement', actions: ['receive', 'claim', 'process'] })
  const clerk = await invite(manager, 'form-handler', 'site_editor', [])
  await bind(clerk.id, { site: a.id, duty: 'forms', resource: 'form', objectId: doc.id,
    actions: ['receive', 'claim', 'process'] })
  async function workbench(member: Member) {
    const result = await runBuilderCommand(await local(member.user), 'GET', ['workbench'], null, null)
    assert.equal(result.status, 200)
    assert.equal(result.body.actorId, String(member.user.id))
    assert.ok(result.body.sessionScope)
    return { user: member.user, token: member.token, scope: result.body.sessionScope }
  }
  const admin = await workbench(session('site_admin'))
  const business = await workbench(session('business'))
  const procurement = await workbench(await login(buyer))
  const registrar = await workbench(await login(clerk))
  const settingsPath = ['sites', String(a.id), 'intake-settings']
  async function settings() {
    const response = await runBuilderCommand(await local(admin.user), 'GET', settingsPath, null, admin.scope)
    assert.equal(response.status, 200)
    const view = response.body as IntakeSettings & typeof response.body
    assert.equal(view.siteId, String(a.id))
    assert.ok(view.configure && view.selfService)
    return view
  }
  const initialRules = await settings()
  assert.deepEqual(initialRules.routes, [])
  const pageSlot = 'page:' + pages[0].id, productSlot = 'product:' + product.id, formSlot = 'support:' + doc.id
  function route(placement: string, kind: IntakeKind, recipientId: number, purpose: string): IntakeRoute {
    const position = initialRules.positions.find(row => row.locale === 'zh' && row.placement === placement)
    assert.ok(position && !position.stale && position.kind === kind)
    assert.ok(position.recipients.some(row => row.id === recipientId))
    if (kind === 'supplier') assert.ok(!position.recipients.some(row => row.id === actor('procurement').id))
    if (kind === 'form') assert.equal(position.formId, doc.id)
    return {
      placement, locale: 'zh', mode: 'open', recipientId, approved: true, query: true,
      purpose, reason: '用于核对提交内容并办理本次申请。', notice: '所填资料仅供本站授权经办人处理本次申请。',
      noticeVersion: 'S1-' + placement, retentionDays: 7, paused: '', alternative: '',
      optional: placement === productSlot ? ['productInterest'] : [],
    }
  }
  const items = [
    route(pageSlot, 'inquiry', business.user.id, '答复业务咨询'),
    route(productSlot, 'inquiry', business.user.id, '答复选材咨询'),
    route('supplier', 'supplier', buyer.id, '办理供方准入申请'),
    route(formSlot, 'form', clerk.id, '受理专项登记'),
  ]
  const saved = await runBuilderCommand(await local(admin.user), 'POST', settingsPath, {
    action: 'routes', requestId: randomUUID(), baseRevision: initialRules.revision, basis: initialRules.basis, items,
  }, admin.scope)
  assert.equal(saved.status, 200)
  const configured = await settings()
  assert.equal(configured.revision, initialRules.revision + 1)
  assert.deepEqual(configured.routes, items)
  async function consent(placement: string, kind: IntakeKind) {
    const view = await publicIntake(a.id, 'zh', placement)
    assert.ok(view?.open && view.query && view.kind === kind && view.placement === placement)
    assert.equal(view.noticeVersion, 'S1-' + placement)
    assert.match(view.version, /^[a-f0-9]{64}$/)
    return { placement, locale: view.locale, version: view.version, consent: true }
  }
  type Operator = Awaited<ReturnType<typeof workbench>>
  function deskRequest(operator: Operator, queue: DeskQueue | ProtectedQueue, target: string,
    data?: object, site = a.id, query = '') {
    const siteId = String(site)
    const restricted = queue === 'complaint' || queue === 'report'
    const endpoint = restricted ? protectedDesk : desk
    const url = origin + '/api/builder/v1/sites/' + siteId + (restricted ? '/protected/' : '/intake-desk/') + queue + '/' + target + query
    const headers = new Headers({
      authorization: 'JWT ' + operator.token, 'x-builder-session': operator.scope,
      origin, 'x-portal-action': 'builder', 'content-type': 'application/json',
    })
    const context = { params: Promise.resolve({ siteId, queue, target }) }
    return data === undefined ? endpoint.GET(new Request(url, { headers }), context)
      : endpoint.POST(new Request(url, { method: 'POST', headers, body: JSON.stringify(data) }), context)
  }
  const listInput = (receipt = '') => ({ filter: 'all', page: 1, receipt })
  async function list(operator: Operator, queue: DeskQueue, receipt = '') {
    const res = await deskRequest(operator, queue, 'list', listInput(receipt))
    assert.equal(res.status, 200)
    const page: DeskPage & { actorId: string } = await res.json()
    assert.equal(page.kind, 'intake-list')
    assert.equal(page.actorId, String(operator.user.id))
    assert.equal(page.siteId, String(a.id))
    assert.equal(page.queue, queue)
    assert.equal(page.more, false)
    return page.rows
  }
  async function detail(operator: Operator, queue: DeskQueue, target: number, action?: object) {
    const res = await deskRequest(operator, queue, String(target), action)
    assert.equal(res.status, 200)
    const row: DeskDetail & { actorId: string } = await res.json()
    assert.equal(row.kind, 'intake-detail')
    assert.equal(row.actorId, String(operator.user.id))
    assert.equal(row.siteId, String(a.id))
    assert.equal(row.queue, queue)
    assert.equal(row.id, target)
    return row
  }
  async function submittedCase(operator: Operator, queue: DeskQueue, receipt: string, placement: string) {
    const matching = await list(operator, queue, receipt)
    assert.equal(matching.length, 1)
    assert.equal(matching[0].state, 'new')
    assert.ok(matching[0].reminder)
    const row = await detail(operator, queue, matching[0].id)
    assert.equal(row.receipt, receipt)
    assert.ok(row.claim && row.query && row.reminder)
    assert.equal(row.notification, 'sent')
    assert.equal(row.attempts, 1)
    assert.ok(row.notifiedAt)
    assert.deepEqual(row.attemptsLog, [{ attempt: 1, outcome: 'sent', at: row.notifiedAt }])
    assert.equal(field(row, '提交位置'), placement)
    assert.equal(field(row, '告知版次'), 'S1-' + placement)
    return row
  }
  function field(row: DeskDetail, label: string) {
    const fields = row.fields.filter(item => item.label === label)
    assert.equal(fields.length, 1, label)
    return fields[0].value
  }
  async function deniedQueue(operator: Operator, queue: DeskQueue | ProtectedQueue, site = a.id) {
    const res = await deskRequest(operator, queue, 'list', listInput(), site)
    assert.equal(res.status, 403)
    assert.deepEqual(await res.json(), { code: 'DENIED' })
  }
  const contact = {
    siteSlug: a.slug,
    siteId: a.id,
    category: 'inquiry',
    contactName: 'Fixture',
    phone: '10000001234',
    message: 'Synthetic',
  }
  const request = { ...contact, intake: await consent(pageSlot, 'inquiry') }
  const nativeBefore = await read('inquiries', business.user)
  const existing = await list(business, 'inquiry')
  assert.equal(nativeBefore.length, 1)
  assert.deepEqual(existing.map(item => item.id), [nativeBefore[0].id])
  const key = newKey()
  const ticket = await accepted(await intake(submit(request, key)), 'XJ')
  yes(verifyReceipt(p.secret, a.id, ticket) === ticket.split('.')[0], 'public intake issues signed receipt')
  const afterFirst = await list(business, 'inquiry')
  const replay = await accepted(await intake(submit(request, key)), 'XJ', 200)
  const afterRetry = await list(business, 'inquiry')
  const inquiry = await submittedCase(business, 'inquiry', ticket, pageSlot)
  assert.notEqual(inquiry.id, nativeBefore[0].id)
  assert.deepEqual(afterFirst.map(item => item.id).sort(), [nativeBefore[0].id, inquiry.id].sort())
  yes(replay === ticket && afterRetry.length === existing.length + 1,
    'retry delivers same receipt and exactly one new row')
  assert.deepEqual(afterRetry, afterFirst)
  assert.equal(field(inquiry, '联系人'), contact.contactName)
  assert.equal(field(inquiry, '电话'), contact.phone)
  assert.equal(field(inquiry, '需求说明'), contact.message)
  assert.equal(field(inquiry, '渠道版本'), request.intake.version)
  assert.deepEqual(await read('inquiries', business.user), nativeBefore)
  await deniedQueue(business, 'inquiry', b.id)
  await deniedQueue(procurement, 'inquiry')
  assert.equal((await intake(submit({ ...request, message: 'Changed' }, key))).status, 409)
  assert.equal((await intake(submit(contact))).status, 400)
  assert.equal((await intake(submit({ ...request, intake: { ...request.intake, consent: false } }))).status, 400)
  const version = request.intake.version
  const stale = { ...request.intake, version: (version[0] === '0' ? '1' : '0') + version.slice(1) }
  assert.equal((await intake(submit({ ...request, intake: stale }))).status, 409)
  yes((await intake(submit({ ...request, siteId: b.id }))).status === 404, 'authoritative tenant')
  yes(
    (await track(req({ siteSlug: a.slug, receiptNo: ticket, phoneLast4: '1234' }))).status ===
      200,
    'business receipt',
  )
  for (const num of ['', '4', '01234', '9999'])
    yes(
      (await track(req({ siteSlug: a.slug, receiptNo: ticket, phoneLast4: num }))).status ===
        404,
      'uniform proof miss',
    )
  for (const body of [
    { siteSlug: a.slug, category: 'complaint', isAnonymous: true, message: 'Synthetic' },
    { ...contact, category: 'complaint', sourcePage: '/sites/fixture-a/contact' },
  ]) {
    const rejected = await intake(req(body))
    assert.equal(rejected.status, 400)
    assert.deepEqual(await rejected.json(), { error: '请求字段无效。' })
  }
  const { POST: privateIntake } = await import('../../src/app/(frontend)/api/protected/[queue]/route')
  const { publicProtected } = await import('../../src/lib/intake/protected-public')
  const privateRequest = (queue: ProtectedQueue, data: object, requestId?: string) =>
    privateIntake(req({ siteId: a.id, siteSlug: a.slug, locale: 'zh', ...data }, requestId),
      { params: Promise.resolve({ queue }) })
  const compliance = await workbench(session('compliance'))
  await deniedQueue(business, 'complaint')
  await deniedQueue(compliance, 'report')
  await deniedQueue(compliance, 'complaint', b.id)
  const restrictedPage = async (operator: Operator, receipt = '') => {
    const res = await deskRequest(operator, 'complaint', 'list', listInput(receipt))
    assert.equal(res.status, 200)
    const page: ProtectedPage = await res.json()
    assert.equal(page.siteId, String(a.id))
    assert.equal(page.queue, 'complaint')
    assert.equal(page.more, false)
    assert.equal(page.exportable, operator.user.id === adminId)
    return page
  }
  const platformReader = await workbench(session('super_admin'))
  const fullPage = await restrictedPage(platformReader)
  assert.ok(fullPage.receive && fullPage.configure && fullPage.sealed && fullPage.exportable)
  assert.deepEqual(fullPage.rows, [])
  assert.equal(fullPage.total, 0)
  assert.equal((await deskRequest(platformReader,'complaint','settings')).status,200)
  for (const operator of [compliance, admin]) {
    const page = await restrictedPage(operator)
    assert.ok(page.receive && !page.configure)
    assert.deepEqual(page.rows, [])
    assert.equal(page.total, 0)
    assert.equal((await deskRequest(operator, 'complaint', 'settings')).status, 403)
  }
  const approval = await invite(manager, 'complaint-settings', 'site_editor', [])
  await bind(approval.id, { site: a.id, duty: 'compliance', actions: ['manageChannel'] })
  const approver = await workbench(await login(approval))
  const beforeOpen = await deskRequest(approver, 'complaint', 'settings')
  assert.equal(beforeOpen.status, 200)
  const rules: ProtectedSettings = await beforeOpen.json()
  assert.deepEqual(rules.routes, [])
  assert.deepEqual(rules.recipients.map(person => person.id), [adminId,compliance.user.id])
  assert.equal(await publicProtected(a.id, 'zh', 'complaint'), null)
  const anonymous = { action: 'submit', anonymous: true, consent: true, message: 'Synthetic anonymous complaint' }
  assert.equal((await privateRequest('complaint', { ...anonymous, version: '' }, randomUUID())).status, 404)
  const channel: ProtectedRoute = {
    locale: 'zh', approved: true, open: true, authority: 'S1 合成授权', guidance: '合成投诉建议指引',
    recipientId: compliance.user.id, purpose: '处理合成投诉', reason: '用于核实本次提交',
    notice: '仅供本站投诉专员处理合成样本', noticeVersion: 'S1-B04', retentionDays: 7,
    query: true, attachment: false, anonymous: true,
  }
  const opened = await deskRequest(approver, 'complaint', 'settings', {
    action: 'save', requestId: randomUUID(), revision: rules.revision, basis: rules.basis, routes: [channel],
  })
  assert.equal(opened.status, 200)
  assert.equal((await opened.json()).ok, true)
  const view = await publicProtected(a.id, 'zh', 'complaint')
  assert.ok(view?.open && view.query && view.anonymous && view.queue === 'complaint')
  const anon = await privateRequest('complaint', { ...anonymous, version: view.version }, randomUUID())
  assert.equal(anon.status, 201)
  const acceptedAnonymous = await anon.json()
  const anonCode = acceptedAnonymous.receiptNo
  assert.deepEqual(acceptedAnonymous, { ok: true, query: true, receiptNo: anonCode })
  assert.match(anonCode, /^CS-\d{8}-[A-F0-9]{32}\.[A-F0-9]{32}$/)
  const lookup = { action: 'query', receiptNo: anonCode }
  const anonymousProgress = await privateRequest('complaint', lookup)
  yes(anonymousProgress.status === 200, 'anonymous receipt bearer on its approved channel')
  assert.deepEqual(await anonymousProgress.json(), { ok: true, state: 'new' })
  assert.equal((await privateRequest('complaint', { ...lookup, phoneLast4: '0000' })).status, 404)
  assert.equal((await privateRequest('report', lookup)).status, 404)
  assert.equal((await track(req({ siteSlug: a.slug, receiptNo: anonCode }))).status, 404)
  const page = await restrictedPage(compliance)
  assert.equal(page.total, 1)
  assert.equal(page.rows.length, 1)
  assert.ok(page.rows[0].reminder && page.rows[0].state === 'new')
  assert.deepEqual((await restrictedPage(compliance, anonCode)).rows, page.rows)
  const allCases = await restrictedPage(platformReader)
  assert.deepEqual(allCases.rows,[{...page.rows[0],reminder:false}])
  const actionable = await deskRequest(platformReader,'complaint',String(page.rows[0].id))
  assert.equal(actionable.status,200)
  assert.ok((await actionable.json()).actions.includes('claim'))
  {
    const reader = admin
    const received = await restrictedPage(reader)
    assert.equal(received.total, 1)
    assert.deepEqual(received.rows, [{ ...page.rows[0], reminder: false }])
    const rejected = await deskRequest(reader, 'complaint', String(page.rows[0].id),
      { action: 'claim', requestId: randomUUID(), revision: page.rows[0].revision })
    assert.equal(rejected.status, 403)
    assert.deepEqual(await rejected.json(), { code: 'DENIED' })
  }
  assert.deepEqual((await restrictedPage(compliance)).rows, page.rows)
  const hidden = await restrictedPage(approver)
  assert.ok(hidden.configure && !hidden.receive && !('total' in hidden))
  assert.deepEqual(hidden.rows, [])
  for (const row of oldComplaints.filter(item => item.site === a.id)) {
    const receiptNo = publicReceipt(p.secret, a.id, row.receiptNo)
    assert.equal(verifyReceipt(p.secret, a.id, receiptNo), row.receiptNo)
    const proof = { receiptNo, ...(row.isAnonymous ? {} : { phoneLast4: '0000' }) }
    assert.equal((await track(req({ siteSlug: a.slug, ...proof }))).status, 404)
    assert.equal((await privateRequest('complaint', { action: 'query', ...proof })).status, 404)
    const result = await restrictedPage(compliance, receiptNo)
    assert.deepEqual(result.rows, [])
    assert.equal(result.total, 0)
  }
  assert.deepEqual(await originals(), oldComplaints)
  assert.deepEqual(await read('inquiries', compliance.user), [])
  assert.deepEqual(await read('inquiries', business.user), nativeBefore)
  const supplierFields = {
    contactName: contact.contactName, phone: contact.phone, companyName: 'Fixture', creditCode: 'TEST-001',
    supplyCategory: 'equipment', qualifications: 'Synthetic supplier qualifications',
  } as const
  const supplier = await submitSupplier(submit({
    siteSlug: a.slug, siteId: a.id, ...supplierFields, intake: await consent('supplier', 'supplier'),
  }))
  const supplierTicket = await accepted(supplier, 'SRM')
  yes(supplier.status === 201, 'supplier intake')
  const application = await submittedCase(procurement, 'supplier', supplierTicket, 'supplier')
  assert.deepEqual((await list(procurement, 'supplier')).map(row => row.id), [application.id])
  assert.equal(field(application, '供应商企业全称'), supplierFields.companyName)
  assert.equal(field(application, '统一社会信用代码'), supplierFields.creditCode)
  assert.equal(field(application, '核心资质、体系证号及代表业绩'), supplierFields.qualifications)
  assert.equal(field(application, '联系电话'), supplierFields.phone)
  assert.deepEqual(await read('suppliers', procurement.user), [])
  assert.deepEqual(await read('suppliers', actor('procurement')), [])
  const hrDesk = await workbench(session('hr'))
  await deniedQueue(hrDesk, 'supplier')
  await deniedQueue(business, 'supplier')
  const oldBuyer = await workbench(session('procurement'))
  const claimSupplier = { action: 'claim', requestId: randomUUID(), revision: application.revision }
  assert.equal((await deskRequest(oldBuyer, 'supplier', String(application.id), claimSupplier)).status, 403)
  const claimed = await detail(procurement, 'supplier', application.id, { ...claimSupplier, requestId: randomUUID() })
  assert.ok(claimed.process && claimed.mine && claimed.first === buyer.id)
  const privateNote = 'Synthetic private procurement event'
  const action = { action: 'working', requestId: randomUUID(), revision: claimed.revision, note: privateNote }
  assert.equal((await deskRequest(procurement, 'supplier', String(application.id),
    { ...action, requestId: randomUUID(), reply: privateNote })).status, 403)
  await detail(procurement, 'supplier', application.id, action)
  const working = await detail(procurement, 'supplier', application.id)
  assert.equal(working.state, 'working')
  assert.equal(working.history.at(-1)?.note, privateNote)
  assert.equal(working.reply, null)
  async function fixedProgress(receiptNo: string, step: number) {
    const r = await track(req({ siteSlug: a.slug, receiptNo, phoneLast4: '1234' }))
    assert.equal(r.status, 200)
    const body = await r.json()
    assert.equal(body.ok, true)
    assert.equal(body.record.moduleType, 'supplier')
    assert.equal(body.record.step, step)
    assert.equal(body.record.reply, '招采中心正在按标准流程审核您的准入资料。')
    for (const text of [privateNote, 'Synthetic internal review only', supplierFields.qualifications,
      'reviewNote', 'internalNotes', 'history'])
      assert.ok(!JSON.stringify(body).includes(text))
    return body.record.reply
  }
  const progress = await fixedProgress(supplierTicket, 2)

  // A pre-channel submission retains its native review note. Check that field
  // independently of the private handling history of a newly routed case.
  const legacy = await p.create({
    collection: 'suppliers',
    data: { ...supplierFields, site: a.id, receiptNo: '', status: 'pending', creditCode: 'TEST-OLD' },
  })
  const historical = await read('suppliers', actor('procurement'))
  assert.deepEqual(historical.map(row => row.id), [legacy.id])
  const record = historical[0]
  const reviewed = await p.update({
    collection: 'suppliers',
    user: actor('procurement'),
    overrideAccess: false,
    id: record.id,
    data: { reviewNote: 'Synthetic internal review only' },
  })
  assert.equal(reviewed.reviewNote, 'Synthetic internal review only')
  const legacyDetail = await detail(oldBuyer, 'supplier', legacy.id)
  assert.ok(legacyDetail.internal?.includes('Synthetic internal review only'))
  assert.equal(legacyDetail.receipt, publicReceipt(p.secret, a.id, legacy.receiptNo))
  yes(await fixedProgress(legacyDetail.receipt, 1) === progress, 'only customer-facing progress')
  yes((await read('suppliers', actor('hr'))).length === 0, 'supplier duty partition')
  // Development schema push omits the discovery tables used by public search.
  const { up: initDiscovery } = await import('../../src/migrations/20261227_003600_qy36_discovery')
  await initDiscovery({ db: p.db.drizzle, payload: p, req: await createLocalReq({}, p) })
  const activeSearch = await search(
    new Request('https://fixture.invalid/api/search?site=fixture-a&q=fixture'),
  )
  assert.equal(activeSearch.status, 200, 'active site search must succeed')
  const activeResult = await activeSearch.json()
  assert.equal(activeResult.total, 1)
  yes(activeResult.results.length === 1, 'published search')
  assert.equal(activeResult.results[0].type, 'page')
  assert.equal(activeResult.results[0].title, pages[0].title)
  assert.equal(activeResult.results[0].href, '/sites/' + a.slug + '/' + pages[0].slug)
  const pausedSearch = await search(
    new Request('https://fixture.invalid/api/search?site=fixture-b&q=fixture'),
  )
  assert.equal(pausedSearch.status, 404, 'paused site must be unavailable to public search')
  const pausedResult = await pausedSearch.json()
  assert.equal(pausedResult.total, 0)
  yes(pausedResult.results.length === 0, 'paused search')
  const { handleEndpoints } = await import('payload')
  const getBytes = (filename: string, token?: string) =>
    handleEndpoints({
      config,
      request: new Request('http://localhost/api/media/file/' + filename, {
        headers: token ? { Authorization: 'JWT ' + token } : {},
      }),
    })
  yes((await read('media')).length === 0, 'private media absent')
  const hr = members.get('hr')
  assert.ok(hr && media.filename)
  const owned = await read('inquiries', hr.user)
  assert.equal(owned.length, 1)
  assert.equal(owned[0].category, 'career')
  assert.equal(owned[0].attachment, media.id)
  const careerId = owned[0].id
  const original = await detail(hrDesk, 'career', careerId)
  assert.equal(original.notification, 'legacy')
  assert.equal(original.receipt, publicReceipt(p.secret, a.id, owned[0].receiptNo))
  assert.ok(original.attachment)
  const fileRequest = (operator: Operator, ticket: NonNullable<DeskDetail['attachment']>) =>
    deskRequest(operator, 'career', 'file-' + careerId, undefined, a.id,
      '?' + new URLSearchParams({ expires: String(ticket.expires), token: ticket.token }))
  const originalFile = await fileRequest(hrDesk, original.attachment)
  assert.equal(originalFile.status, 200)
  assert.equal((await detail(admin, 'career', careerId)).attachment, undefined)
  assert.equal((await fileRequest(admin, original.attachment)).status, 404)
  await deniedQueue(business, 'career')
  const privateFile = async (user: Actor, mediaId = media.id) => {
    const result = await p.find({
      collection: 'media', where: { id: { equals: mediaId } }, user, depth: 0, overrideAccess: false,
    })
    assert.equal(result.totalDocs, result.docs.length)
    return result.docs[0]
  }
  yes((await privateFile(hr.user))?.id === media.id, 'assigned media duty')
  assert.ok(legacyMedia.filename)
  assert.equal(await privateFile(compliance.user, legacyMedia.id), undefined)
  assert.equal((await getBytes(legacyMedia.filename, compliance.token)).ok, false)
  yes(!(await read('media', hr.user)).length, 'private attachments cannot be enumerated')
  yes(!(await read('media', actor('business'))).length, 'unassigned media duty')
  yes(!(await privateFile(actor('business'))), 'unassigned file by ID')
  const superReader = session('super_admin')
  const superCareer = (await read('inquiries',superReader.user)).find(row => row.id === owned[0].id)
  assert.equal(superCareer?.attachment,media.id)
  yes((await privateFile(superReader.user))?.id === media.id && (await getBytes(media.filename,superReader.token)).ok,
    'active super administrator can open assigned site files')
  {
    const role = 'site_admin'
    const career = (await read('inquiries', actor(role))).find(row => row.id === owned[0].id)
    assert.ok(career && !('attachment' in career) && !('attachmentNote' in career))
    const reader = members.get(role)
    assert.ok(reader)
    yes(!(await privateFile(reader.user)) && !(await getBytes(media.filename, reader.token)).ok,
      'receive alone cannot read attachment ' + role)
  }
  const anonFile = await getBytes(media.filename)
  yes(!anonFile.ok, 'private file is not served anonymously')
  const hrFile = await getBytes(media.filename, hr.token)
  const bytes = await hrFile.arrayBuffer()
  yes(hrFile.ok && bytes.byteLength > 10, 'authorized file bytes')
  assert.deepEqual(new Uint8Array(await originalFile.arrayBuffer()), new Uint8Array(bytes))
  const { POST: claim } = await import('../../src/app/(frontend)/api/inquiries/[id]/claim/route')
  const id = String(owned[0].id)
  const firstClaim = await claim(new Request(origin + '/api/inquiries/' + id + '/claim', {
    method: 'POST', headers: { origin, 'X-Portal-Action': 'claim', authorization: 'JWT ' + hr.token },
  }), { params: Promise.resolve({ id }) })
  assert.equal(firstClaim.status, 200)
  const receipt = await firstClaim.json()
  assert.equal(receipt.claimedBy, hr.user.id)
  assert.equal(receipt.assignedTo, hr.user.id)
  assert.ok(receipt.claimedAt)
  assert.equal(receipt.replayed, false)
  const assignment = (user: Actor) => p.findByID({
    collection: 'inquiries', id: owned[0].id, user, depth: 0, overrideAccess: false,
  })
  const before = await assignment(hr.user)
  assert.equal(before.assignedTo, hr.user.id)
  const grant = (await snapshot(manager, hr.user.id)).row.grants.find(g => g.site === a.id && g.duty === 'hr')
  assert.ok(grant)
  const handover = (successorVersion: number) => change(manager, hr.user.id, {
    action: 'handover', grantId: grant.id, successor: replacement.id, successorVersion,
  })
  await assert.rejects(handover((await snapshot(manager, replacement.id)).row.version),
    { status: 409, message: /接手人/ })
  assert.deepEqual(await assignment(hr.user), before)
  await bind(replacement.id, { site: a.id, duty: 'hr', actions: grant.actions })
  assert.equal(await currentAccount(await local(unassigned.user)), null)
  const successor = await login(replacement)
  const handed = await handover((await snapshot(manager, replacement.id)).row.version)
  assert.deepEqual(handed.grants, [])
  const inherited = await assignment(successor.user)
  assert.equal(inherited.assignedTo, successor.user.id)
  assert.equal(inherited.claimedBy, hr.user.id)
  assert.equal(inherited.claimedAt, receipt.claimedAt)
  assert.equal(inherited.status, 'processing')
  assert.equal(inherited.receiptNo, before.receiptNo)
  assert.equal(inherited.attachment, media.id)
  yes(!(await getBytes(media.filename, hr.token)).ok, 'membership revoked on existing session')
  assert.equal(await currentAccount(await local(hr.user)), null)
  assert.equal((await fileRequest(hrDesk, original.attachment)).status, 401)
  const nextDesk = await workbench(successor)
  const inheritedCase = await detail(nextDesk, 'career', careerId)
  assert.equal(inheritedCase.first, hr.user.id)
  assert.equal(inheritedCase.firstAt, receipt.claimedAt)
  assert.equal(inheritedCase.owner, successor.user.id)
  assert.equal(inheritedCase.receipt, original.receipt)
  assert.ok(inheritedCase.attachment)
  assert.equal((await fileRequest(nextDesk, original.attachment)).status, 404)
  const freshFile = await fileRequest(nextDesk, inheritedCase.attachment)
  assert.equal(freshFile.status, 200)
  assert.deepEqual(new Uint8Array(await freshFile.arrayBuffer()), new Uint8Array(bytes))
  const received = await getBytes(media.filename, successor.token)
  yes(received.ok && (await received.arrayBuffer()).byteLength > 10, 'authorized successor file bytes')
  await bind(hr.user.id, { site: b.id, duty: 'hr', actions: grant.actions })
  const moved = await login(hr.credentials)
  assert.deepEqual((await read('inquiries', moved.user)).map(row => row.site), [b.id])
  await deniedQueue(await workbench(moved), 'career')
  yes(!(await getBytes(media.filename, moved.token)).ok, 'no other-site file after login')
  // A raw photo has no licence. A legacy site's published brand image can be
  // maintained through native media access by its explicitly scoped uploader.
  const unlicensed = await p.create({
    collection: 'media', user: actor('site_admin'), overrideAccess: false,
    data: { site: a.id, visibility: 'public', purpose: 'editorial', category: 'photo', alt: 'No licence' },
    filePath: f,
  })
  assert.ok(unlicensed.filename)
  yes(!(await getBytes(unlicensed.filename)).ok, 'unlicensed photo is not public')
  const image = await p.create({
    collection: 'media',
    user: actor('site_admin'), overrideAccess: false,
    data: { site: a.id, visibility: 'public', purpose: 'editorial', category: 'brand', alt: 'Fixture public' },
    filePath: f,
  })
  const pic = await getBytes(image.filename!)
  yes(
    pic.ok &&
      (await pic.arrayBuffer()).byteLength > 10 &&
      pic.headers.get('Cache-Control')?.includes('no-store'),
    'published public image',
  )
  await p.update({ collection: 'media', user: actor('site_admin'), overrideAccess: false,
    id: image.id, data: { visibility: 'private' } })
  yes(!(await getBytes(image.filename!)).ok, 'withdrawn media')
  const { withinBudget } = await import('../../src/access/traffic')
  for (let i = 0; i < 90; i++) assert.ok(withinBudget('quota-fixture', 'intake', 99000))
  yes(
    !withinBudget('quota-fixture', 'intake', 99000) &&
      withinBudget('quota-other', 'intake', 99000) &&
      withinBudget('quota-fixture', 'intake', 190000),
    'site-isolated quota',
  )
  const sitemap = (await import('../../src/app/sitemap')).default
  const urls = (await sitemap()).map((row) => row.url)
  yes(
    urls.some((x) => x.includes(a.slug)) && !urls.some((x) => x.includes(b.slug)),
    'published sitemap',
  )
  const body = { siteSlug: a.slug, values: { sample: 'example' }, intake: await consent(formSlot, 'form') }
  const formPOST = (await import('../../src/app/(frontend)/api/custom-forms/[slug]/submit/route')).POST
  const formRoute = (x: unknown) => formPOST(submit(x), { params: Promise.resolve({ slug: doc.slug }) })
  const formRes = await formRoute(body)
  yes(formRes.status === 201, 'active form in-site')
  const formCred = await accepted(formRes, 'FM')
  const registration = await submittedCase(registrar, 'form', formCred, formSlot)
  assert.equal(field(registration, 'Sample'), body.values.sample)
  assert.equal(field(registration, '表单版本'), doc.updatedAt)
  assert.deepEqual(await read('form-submissions', registrar.user), [])
  await deniedQueue(business, 'form')
  const formProgress = await track(req({ siteSlug: a.slug, receiptNo: formCred }))
  assert.equal(formProgress.status, 200)
  const formRecord = (await formProgress.json()).record
  assert.equal(formRecord.moduleType, 'form')
  assert.equal(formRecord.subject, doc.title)
  assert.ok(!JSON.stringify(formRecord).includes(body.values.sample))
  yes(
    (await track(req({ siteSlug: a.slug, receiptNo: formCred.split('.')[0] }))).status === 404,
    'no-phone form still requires complete ticket',
  )
  yes(
    (await formRoute({ ...body, values: { ...body.values, unexpected: 'example' } }))
      .status === 400,
    'form declared fields',
  )
  await p.update({ ...publisher, collection: 'custom-forms', id: doc.id, data: { active: false } })
  assert.equal(await publicIntake(a.id, 'zh', formSlot), null)
  yes((await formRoute(body)).status === 404, 'withdrawn form unavailable')
  assert.deepEqual((await list(registrar, 'form')).map(row => row.id), [registration.id])
  const productContact = { ...contact, intake: await consent(productSlot, 'inquiry') }
  const applicationId = product.applications?.[0].id
  assert.ok(applicationId)
  const selection = {
    productId: String(product.id),
    gradeCodes: ['G1', 'G2'],
    locale: 'zh',
    applicationId,
  }
  // The product route allows free text only when there is no selection.
  assert.equal((await intake(submit({ ...productContact, selection, productInterest: 'not canonical' }))).status, 400)
  const selected = await intake(submit({ ...productContact, selection }))
  yes(selected.status === 201, 'selected published grades accepted')
  const selectedTicket = await accepted(selected, 'XJ')
  const submitted = await submittedCase(business, 'inquiry', selectedTicket, productSlot)
  assert.notEqual(submitted.id, inquiry.id)
  yes(
    field(submitted, '意向产品') === 'Synthetic Material · G1 · G2' &&
      field(submitted, '选材快照') === product.name && field(submitted, '所选牌号') === 'G1 / G2' &&
      field(submitted, '应用') === 'Synthetic Application' && field(submitted, '提交语言') === selection.locale &&
      field(submitted, '产品版本') === product.updatedAt,
    'validated order and application snapshot',
  )
  for (const wrong of [
    { ...selection, gradeCodes: ['G2', 'G2'] },
    { ...selection, gradeCodes: ['missing'] },
    { ...selection, applicationId: 'unknown' },
  ])
    yes(
      (await intake(submit({ ...productContact, selection: wrong }))).status === 400,
      'invalid selected grades or use',
    )
  yes(
    (await intake(submit({ ...contact, category: 'complaint', selection }))).status === 400,
    'non-business intake has no selection',
  )
  await p.update({
    ...publisher, collection: 'sites',
    id: a.id,
    data: { enabledModules: { inquiries: false }, _status: 'published' },
  })
  assert.equal(await publicIntake(a.id, 'zh', pageSlot), null)
  assert.equal(await publicIntake(a.id, 'zh', productSlot), null)
  yes((await intake(submit(request))).status === 404, 'closed module intake')
  assert.equal((await intake(submit({ ...productContact, selection }))).status, 404)
  assert.deepEqual((await list(business, 'inquiry')).map(row => row.id).sort(),
    [nativeBefore[0].id, inquiry.id, submitted.id].sort())
  assert.deepEqual(await read('inquiries', business.user), nativeBefore)
  console.log('S1 policy assertions:', count, 'OK')
} finally {
  await p.destroy()
}
