import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import type { Actor } from '../../src/access/current'
import type { AccountCommand, GrantInput } from '../../src/access/account-contract'
const temp = mkdtempSync(path.join(os.tmpdir(), 'hy-s1-'))
process.env.NEXT_PUBLIC_APP_URL = 'https://s1.example.invalid'
process.env.DATABASE_URI = 'file:' + path.join(temp, 'fixture.db')
process.env.PAYLOAD_SECRET = randomBytes(32).toString('hex')
process.env.PORTAL_MEDIA_DIR = path.join(temp, 'uploads')
const [
  { getPayload, createLocalReq },
  { default: config },
  { issuePreview, permitsPreview },
  { resolvePublicSite },
  { publicReceipt, verifyReceipt },
  { initializeFirstAdmin },
  { currentAccount },
  { accountPolicy },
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
  const read = async <T extends 'inquiries' | 'suppliers' | 'pages' | 'media'>(collection: T, user?: Actor) => {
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
  const members = new Map<Role, Awaited<ReturnType<typeof login>>>()
  const actor = (role: Role) => {
    const member = members.get(role)
    assert.ok(member)
    return member.user
  }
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
          status: 'new',
          contactName: 'Fixture',
          phone: '00000000000',
          message: 'Synthetic sample',
        },
      })
  for (const role of roles) {
    const credentials = role === 'super_admin' ? first : await provision(role, role, a.id)
    let member = await login(credentials)
    if (role === 'super_admin' || role === 'site_admin') {
      yes(!(await read('inquiries', member.user)).length, 'no implicit private access for ' + role)
      for (const site of role === 'super_admin' ? [a.id, b.id] : [a.id]) {
        for (const duty of ['business', 'hr', 'compliance'] as const)
          await bind(credentials.id, { site, duty, actions: ['receive'] })
      }
      yes(!(await read('inquiries', member.user)).length, 'pre-grant session is invalid for ' + role)
      member = await login(credentials)
    }
    members.set(role, member)
    const rows = await read('inquiries', actor(role))
    const expected: Record<Role, readonly string[]> = {
      hr: ['career'],
      compliance: ['complaint'],
      business: ['inquiry'],
      site_admin: categories,
      super_admin: categories,
      site_editor: [],
      procurement: [],
    }
    yes(
      rows.length === (role === 'super_admin' ? 6 : expected[role].length),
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
      data: { site: s.id, title: s.slug, slug: 'fixture', _status: 'published' },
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
  function req(data: unknown) {
    return new Request('https://fixture.invalid/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
  }
  const contact = {
    siteSlug: a.slug,
    siteId: a.id,
    category: 'inquiry',
    contactName: 'Fixture',
    phone: '10000001234',
    message: 'Synthetic',
  }
  const attempt = () => {
    const r = req(contact)
    r.headers.set('Idempotency-Key', '20260101-11111111-1111-4111-9111-111111111111')
    return r
  }
  const ok = await intake(attempt()),
    ticket = await ok.json()
  const again = await intake(attempt())
  yes(
    (await again.json()).receiptNo === ticket.receiptNo &&
      (await read('inquiries', actor('business'))).length === 2,
    'retry delivers same receipt and exactly one new row',
  )
  yes(ok.status === 201 && Boolean(ticket.receiptNo), 'public intake issues signed receipt')
  yes((await intake(req({ ...contact, siteId: b.id }))).status === 404, 'authoritative tenant')
  yes(
    (await track(req({ siteSlug: a.slug, receiptNo: ticket.receiptNo, phoneLast4: '1234' }))).status ===
      200,
    'business receipt',
  )
  for (const num of ['', '4', '01234'])
    yes(
      (await track(req({ siteSlug: a.slug, receiptNo: ticket.receiptNo, phoneLast4: num }))).status ===
        404,
      'uniform proof miss',
    )
  const anon = await intake(
    req({ siteSlug: a.slug, category: 'complaint', isAnonymous: true, message: 'Synthetic' }),
  )
  const anonCode = (await anon.json()).receiptNo
  yes(
    (await track(req({ siteSlug: a.slug, receiptNo: anonCode }))).status === 200,
    'anonymous receipt bearer',
  )
  assert.deepEqual((await read('inquiries', actor('compliance'))).map(row => row.category), ['complaint'])
  const supplier = await submitSupplier(
    req({ ...contact, companyName: 'Fixture', creditCode: 'TEST-001', qualifications: 'Synthetic' }),
  )
  const supplierTicket = (await supplier.json()).receiptNo
  yes(supplier.status === 201, 'supplier intake')
  const record = (await read('suppliers', actor('procurement')))[0]
  const reviewed = await p.update({
    collection: 'suppliers',
    user: actor('procurement'),
    overrideAccess: false,
    id: record.id,
    data: { reviewNote: 'Synthetic internal review only' },
  })
  assert.equal(reviewed.reviewNote, 'Synthetic internal review only')
  const r = await track(req({ siteSlug: a.slug, receiptNo: supplierTicket, phoneLast4: '1234' }))
  yes(
    r.ok && !(await r.text()).includes('Synthetic internal review only'),
    'only customer-facing progress',
  )
  yes((await read('suppliers', actor('hr'))).length === 0, 'supplier duty partition')
  const activeSearch = await search(
    new Request('https://fixture.invalid/api/search?site=fixture-a&q=fixture'),
  )
  yes((await activeSearch.json()).results.length === 1, 'published search')
  const pausedSearch = await search(
    new Request('https://fixture.invalid/api/search?site=fixture-b&q=fixture'),
  )
  yes((await pausedSearch.json()).results.length === 0, 'paused search')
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
  assert.equal(owned[0].attachment, media.id)
  const privateFile = async (user: Actor) => {
    const result = await p.find({
      collection: 'media', where: { id: { equals: media.id } }, user, depth: 0, overrideAccess: false,
    })
    assert.equal(result.totalDocs, result.docs.length)
    return result.docs[0]
  }
  yes((await privateFile(hr.user))?.id === media.id, 'assigned media duty')
  yes(!(await read('media', hr.user)).length, 'private attachments cannot be enumerated')
  yes(!(await read('media', actor('business'))).length, 'unassigned media duty')
  yes(!(await privateFile(actor('business'))), 'unassigned file by ID')
  for (const role of ['site_admin', 'super_admin'] as const) {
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
  yes(hrFile.ok && (await hrFile.arrayBuffer()).byteLength > 10, 'authorized file bytes')
  const { POST: claim } = await import('../../src/app/(frontend)/api/inquiries/[id]/claim/route')
  const id = String(owned[0].id)
  const origin = process.env.NEXT_PUBLIC_APP_URL
  assert.ok(origin)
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
  const received = await getBytes(media.filename, successor.token)
  yes(received.ok && (await received.arrayBuffer()).byteLength > 10, 'authorized successor file bytes')
  await bind(hr.user.id, { site: b.id, duty: 'hr', actions: grant.actions })
  const moved = await login(hr.credentials)
  assert.deepEqual((await read('inquiries', moved.user)).map(row => row.site), [b.id])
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
  const doc = await p.create({
    collection: 'custom-forms',
    data: {
      site: a.id,
      title: 'Synthetic',
      slug: 'fixture-form',
      active: true,
      fields: [{ name: 'sample', label: 'Sample', fieldType: 'text', required: true }],
    } as any,
  })
  const body = { siteSlug: a.slug, values: { sample: 'example' } }
  const formPOST = (await import('../../src/app/(frontend)/api/custom-forms/[slug]/submit/route')).POST
  const formRoute = (x: any) => formPOST(req(x), { params: Promise.resolve({ slug: 'fixture-form' }) })
  const formRes = await formRoute(body)
  yes(formRes.status === 201, 'active form in-site')
  const formCred = (await formRes.json()).receiptNo
  yes(
    (await track(req({ siteSlug: a.slug, receiptNo: formCred }))).ok,
    'no-phone form still requires complete ticket',
  )
  yes(
    (await formRoute({ siteSlug: a.slug, values: { sample: 'example', unexpected: 'example' } }))
      .status === 400,
    'form declared fields',
  )
  await p.update({ collection: 'custom-forms', id: doc.id, data: { active: false } })
  yes((await formRoute(body)).status === 404, 'withdrawn form unavailable')
  const product = await p.create({
    collection: 'products',
    data: {
      name: 'Synthetic Material',
      slug: 'fixture-material',
      seriesCode: 'FM',
      summary: 'Test',
      grades: [{ gradeCode: 'G2' }, { gradeCode: 'G1' }],
      applications: [{ label: 'Synthetic Application' }],
      site: a.id,
      _status: 'published',
    } as any,
  })
  const selection = {
    productId: String(product.id),
    gradeCodes: ['G1', 'G2'],
    locale: 'zh',
    applicationId: product.applications![0].id,
  }
  const selected = await intake(req({ ...contact, selection, productInterest: 'not canonical' }))
  yes(selected.status === 201, 'selected published grades accepted')
  const submitted = (await read('inquiries', actor('business'))).find(row => row.selection)
  yes(
    submitted?.productInterest === 'Synthetic Material · G1 / G2' &&
      submitted.selection && typeof submitted.selection === 'object' && !Array.isArray(submitted.selection) &&
      submitted.selection.applicationLabel === 'Synthetic Application',
    'validated order and application snapshot',
  )
  for (const wrong of [
    { ...selection, gradeCodes: ['G2', 'G2'] },
    { ...selection, gradeCodes: ['missing'] },
    { ...selection, applicationId: 'unknown' },
  ])
    yes(
      (await intake(req({ ...contact, selection: wrong }))).status === 400,
      'invalid selected grades or use',
    )
  yes(
    (await intake(req({ ...contact, category: 'complaint', selection }))).status === 400,
    'non-business intake has no selection',
  )
  await p.update({
    collection: 'sites',
    id: a.id,
    data: { enabledModules: { inquiries: false }, _status: 'published' },
  })
  yes((await intake(req(contact))).status === 404, 'closed module intake')
  console.log('S1 policy assertions:', count, 'OK')
} finally {
  await p.destroy()
}
