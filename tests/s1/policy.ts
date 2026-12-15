import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
const temp = mkdtempSync(path.join(os.tmpdir(), 'hy-s1-'))
process.env.NEXT_PUBLIC_APP_URL = 'https://s1.example.invalid'
process.env.DATABASE_URI = 'file:' + path.join(temp, 'fixture.db')
process.env.PAYLOAD_SECRET = randomBytes(32).toString('hex')
process.env.PORTAL_MEDIA_DIR = path.join(temp, 'uploads')
const [
  { getPayload },
  { default: config },
  { issuePreview, permitsPreview },
  { resolvePublicSite },
  { publicReceipt, verifyReceipt },
] = await Promise.all([
  import('payload'),
  import('../../src/payload.config'),
  import('../../src/access/preview'),
  import('../../src/access/publicSite'),
  import('../../src/access/receipt'),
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
]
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
        _status: 'published',
      } as any,
    })
  const a = await site('fixture-a'),
    b = await site('fixture-b')
  const read = async (collection: any, user?: any) => {
    try {
      return (await p.find({ collection, overrideAccess: false, user, depth: 0, limit: 100 })).docs
    } catch (e: any) {
      if (e?.status === 403) return []
      throw e
    }
  }
  const actor = (role: string, sites = [a.id]) => ({ id: 100, collection: 'users', role, sites }) as any
  const categories = ['career', 'complaint', 'inquiry']
  for (const s of [a, b])
    for (const category of categories)
      await p.create({
        collection: 'inquiries',
        data: {
          site: s.id,
          receiptNo: '',
          category,
          status: 'new',
          contactName: 'Fixture',
          phone: '00000000000',
          message: 'Synthetic sample',
        } as any,
      })
  for (const role of roles) {
    const rows = await read('inquiries', actor(role))
    const expected: Record<string, string[]> = {
      hr: ['career'],
      compliance: ['complaint'],
      business: ['inquiry'],
      site_admin: categories,
      super_admin: categories,
    }
    yes(
      rows.length === (role === 'super_admin' ? 6 : expected[role]?.length || 0),
      'role count ' + role,
    )
    yes(
      rows.every(
        (r: any) => expected[role].includes(r.category) && (role === 'super_admin' || r.site === a.id),
      ),
      'tenant and duty ' + role,
    )
  }
  yes((await read('inquiries')).length === 0, 'private intake collection excludes anonymous readers')
  yes((await read('inquiries', actor('hr', []))).length === 0, 'no assignment')
  for (const s of [a, b])
    await p.create({
      collection: 'pages',
      data: { site: s.id, title: s.slug, slug: 'fixture', _status: 'published' } as any,
    })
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
    token = issuePreview(p.secret, editor, tgt, 100)
  yes(permitsPreview(p.secret, editor, token, tgt, a.id, 101), 'current preview')
  for (const [u, t, time] of [
    [null, tgt, 101],
    [actor('site_editor', [b.id]), tgt, 101],
    [actor('hr'), tgt, 101],
    [editor, { ...tgt, page: 'another' }, 101],
    [editor, { ...tgt, lang: 'en' }, 101],
    [editor, tgt, 400000],
  ] as const)
    yes(!permitsPreview(p.secret, u, token, t, a.id, time), 'bound preview')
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
  const supplier = await submitSupplier(
    req({ ...contact, companyName: 'Fixture', creditCode: 'TEST-001', qualifications: 'Synthetic' }),
  )
  const supplierTicket = (await supplier.json()).receiptNo
  yes(supplier.status === 201, 'supplier intake')
  const record = (await read('suppliers', actor('procurement')))[0]
  await p.update({
    collection: 'suppliers',
    id: record.id,
    data: { reviewNote: 'Synthetic internal review only' },
  })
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
  const f = path.join(temp, 'test.png')
  const { writeFileSync } = await import('node:fs')
  const sharp = (await import('sharp')).default
  await sharp({ create: { width: 3, height: 3, channels: 4, background: '#abbccc' } })
    .png()
    .toFile(f)
  const media = await p.create({
    collection: 'media',
    data: { site: a.id, visibility: 'private', purpose: 'career', alt: 'Fixture' } as any,
    filePath: f,
  })
  yes((await read('media')).length === 0, 'private media absent')
  yes(
    (await read('media', actor('hr'))).some((m) => m.id === media.id),
    'assigned media duty',
  )
  yes(!(await read('media', actor('business'))).length, 'unassigned media duty')
  const anonFile = await getBytes(media.filename!)
  yes(!anonFile.ok, 'private file is not served anonymously')
  // Only the offline initializer can bootstrap this fresh, private database.
  // Use a verified account (not the synthetic read-policy actor) for HR setup.
  const { initializeFirstAdmin } = await import('../../src/lib/builder/first-user')
  const setup = { email: 'setup@s1.invalid', password: randomBytes(32).toString('hex') }
  const adminId = await initializeFirstAdmin(p, { ...setup, displayName: 'S1 setup' })
  const { token: setupToken } = await p.login({ collection: 'users', data: setup })
  assert.ok(setupToken)
  const { user } = await p.auth({ headers: new Headers({ authorization: 'JWT ' + setupToken }) })
  assert.ok(user?.id === adminId && user.role === 'super_admin')
  const operator = { user, overrideAccess: false }
  const password = randomBytes(24).toString('hex')
  const hr = await p.create({
    ...operator,
    collection: 'users',
    data: {
      email: 'hr@example.invalid',
      password,
      displayName: 'Synthetic HR',
      role: 'hr',
      sites: [a.id],
    } as any,
  })
  const jwt = (await p.login({ collection: 'users', data: { email: hr.email, password } })).token
  const hrFile = await getBytes(media.filename!, jwt!)
  yes(hrFile.ok && (await hrFile.arrayBuffer()).byteLength > 10, 'authorized file bytes')
  await p.update({ ...operator, collection: 'users', id: hr.id, data: { sites: [b.id] } })
  yes(!(await getBytes(media.filename!, jwt!)).ok, 'membership revoked on existing session')
  const image = await p.create({
    collection: 'media',
    data: { site: a.id, visibility: 'public', purpose: 'editorial', alt: 'Fixture public' } as any,
    filePath: f,
  })
  const pic = await getBytes(image.filename!)
  yes(
    pic.ok &&
      (await pic.arrayBuffer()).byteLength > 10 &&
      pic.headers.get('Cache-Control')?.includes('no-store'),
    'published public image',
  )
  await p.update({ collection: 'media', id: image.id, data: { visibility: 'private' } })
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
  const submitted = (await read('inquiries', actor('business'))).find((row: any) => row.selection)
  yes(
    submitted?.productInterest === 'Synthetic Material · G1 / G2' &&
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
  const closed = await p.update({
    collection: 'sites',
    id: a.id,
    data: { enabledModules: { inquiries: false }, _status: 'published' },
  })
  yes((await intake(req(contact))).status === 404, 'closed module intake')
  console.log('S1 policy assertions:', count, 'OK')
} finally {
  await p.destroy()
}
