import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkTarget, sqliteFixture } from './sqlite-fixture'

await sqliteFixture(import.meta.url, 'e02', async (dir, attach) => {
  const file = 'hengyuan-demo.sqlite'
  Object.assign(process.env, {
    NODE_ENV: 'test', PORTAL_PROFILE: 'demo', PORTAL_DEMO_DIR: dir, DATABASE_URI: 'file:' + join(dir, file),
    PORTAL_MEDIA_DIR: join(dir, 'uploads'), PAYLOAD_SECRET: randomBytes(40).toString('hex'), PORTAL_BUILDER_V1: '1',
    NEXT_PUBLIC_APP_URL: 'https://jobs.example.invalid',
  })
  checkTarget(dir, file, 'uploads')
  const { createLocalReq, getPayload } = await import('payload')
  const config = await (await import('../../src/payload.config')).default
  const db = await getPayload({ config: { ...config, typescript: { ...config.typescript, autoGenerate: false },
    admin: { ...config.admin, importMap: { ...config.admin.importMap, autoGenerate: false } } } })
  attach(db)
  await db.db.migrate()
  const { initializeFirstAdmin } = await import('../../src/lib/builder/first-user')
  const { runBuilderCommand } = await import('../../src/lib/builder/commands')
  const { bindFounder } = await import('../../src/access/accounts')
  const { assignNewSite, creationOwner } = await import('../../src/lib/builder/site-lifecycle')
  const { withBuilderTransaction, expectRevision } = await import('../../src/lib/builder/store')
  const { moduleKeys } = await import('../../src/lib/site/module-catalog')
  const login = { email: 'jobs@example.invalid', password: randomBytes(24).toString('hex') }
  await initializeFirstAdmin(db, { ...login, displayName: '岗位测试' })
  const { token } = await db.login({ collection: 'users', data: login })
  const { user } = await db.auth({ headers: new Headers({ authorization: 'JWT ' + token }) })
  assert.ok(user)
  const request = () => createLocalReq({ user, locale: 'zh', fallbackLocale: false }, db)
  const makeSite = async (slug: string) => {
    const siteId = await withBuilderTransaction(await request(), async req => {
      const owner = await creationOwner(req, {}, slug)
      const draft = await db.create({ collection: 'sites', locale: 'zh', draft: true, req, overrideAccess: false,
        data: { slug, name: slug, shortName: slug, theme: 'enterprise-navy', siteStatus: 'staging',
          designVersion: 'v1', themeVersion: 1, catalogMode: 'standard', primaryLocale: 'zh',
          enabledModules: Object.fromEntries(moduleKeys.map(module => [module, ['careers', 'bilingual'].includes(module)])),
          _status: 'draft' } })
      await bindFounder(req, draft.id)
      await assignNewSite(req, String(draft.id), owner)
      return draft.id
    })
    return withBuilderTransaction(await request(), async req => {
      await expectRevision(req, 'site', String(siteId), 1)
      return db.update({ collection: 'sites', id: siteId, locale: 'zh', draft: false, req, overrideAccess: false,
        data: { siteStatus: 'active', _status: 'published' } })
    })
  }
  const site = await makeSite('jobs-fixture')
  const other = await makeSite('jobs-other')
  const bootstrap = await runBuilderCommand(await request(), 'GET', ['workbench'], null, null)
  const session = bootstrap.body.sessionScope
  const route = ['sites', String(site.id), 'jobs']
  const options = { collection: 'jobs' as const, locale: 'zh' as const, overrideAccess: false, fallbackLocale: false as const,
    depth: 0, where: { site: { equals: site.id } } }
  const read = async () => (await runBuilderCommand(await request(), 'GET', [...route, 'zh', '1'], null, session)).body as
    unknown as { rows: { id: number; title: string; updatedAt: string }[] }
  const post = async (body: object, locale = 'zh') =>
    runBuilderCommand(await request(), 'POST', [...route, locale], body, session)
  const values = { title: '工艺工程师', department: '生产部', location: '山东', responsibilities: '审核工艺参数',
    requirements: '有生产经验', status: 'open', deadline: '2030-06-10T10:00:00.000Z' }
  const first = { requestId: randomUUID(), action: 'save', values }
  await assert.rejects(runBuilderCommand(await request(), 'POST', [...route, 'zh'], first, null), { code: 'DENIED' })
  const created = await post(first)
  assert.equal(created.status, 201)
  const jobId = (created.body as unknown as { jobId: number }).jobId
  assert.equal((await post(first)).status, 200)
  const basis = (await read()).rows[0]
  assert.equal(basis.id, jobId)
  assert.equal((await db.find(options)).totalDocs, 0)
  await assert.rejects(runBuilderCommand(await request(), 'POST', ['sites', String(other.id), 'jobs', 'zh'], {
    requestId: randomUUID(), action: 'publish', jobId, updatedAt: basis.updatedAt,
  }, session), { code: 'NOT_FOUND' })
  const publish = await post({ requestId: randomUUID(), action: 'publish', jobId, updatedAt: basis.updatedAt })
  assert.equal(publish.status, 200)
  assert.equal((await db.find(options)).docs[0]?.title, values.title)
  await assert.rejects(post({ requestId: randomUUID(), action: 'withdraw', jobId, updatedAt: basis.updatedAt }), { code: 'STALE' })
  const published = (await read()).rows[0]
  await post({ requestId: randomUUID(), action: 'save', jobId, updatedAt: published.updatedAt,
    values: { title: 'Process engineer', department: 'Production', location: 'Shandong',
      responsibilities: 'Review process parameters', requirements: 'Production experience' } }, 'en')
  assert.equal((await db.find({ ...options, locale: 'en' })).docs[0]?.title, 'Process engineer')
  assert.equal((await db.find(options)).docs[0]?.title, values.title)
  const bilingual = (await read()).rows[0]
  await post({ requestId: randomUUID(), action: 'withdraw', jobId, updatedAt: bilingual.updatedAt })
  assert.equal((await db.find(options)).totalDocs, 0)
  assert.equal((await db.find({ ...options, locale: 'en' })).totalDocs, 0)
}, run => test('招聘工作台原生岗位的绑定、草稿、跨站隔离、双语核准和撤回', run))
