// 仅手动采样。node --import tsx tests/builder/rc20/sample.mjs before|after <候选完整 SHA>
// 标准输出中的 SQLITE_FIXTURE 行保留原样本。两版分别采集，同一版的所有并发档共用一个临时库。
import { randomBytes } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkTarget, sqliteFixture, trace } from '../sqlite-fixture.ts'
import { industryPlans } from '../industry/plans.ts'
import { withSqlSamples } from './sql.mjs'

const origin = 'https://rc20.example.invalid'
const query = { page: 1, size: 3, search: '', enterprise: '', locale: '', state: '',
  favorite: false, draft: false, sort: 'updated' }
const draft = s => `sites/${s.id}/pages/${s.page}/zh`
const patch = s => `pages/${s.page}/draft`
const edit = (s, requestId) => ({ requestId, baseRevision: s.revision, locale: 'zh', changes: { title: requestId } })

async function required(promise, expected = 200) {
  const { status, body } = await promise
  if (status !== expected) throw Error(`RC20_SETUP ${status} ${body.code}`)
  return body
}

async function setup(dir, attach) {
  if (Object.keys(process.env).some(k => /^(PORTAL_|PAYLOAD_|NEXT_PUBLIC_|QY_SQLITE_)/.test(k) ||
    ['DATABASE_URI', 'NODE_OPTIONS', 'NODE_ENV'].includes(k)) ||
    readdirSync('.').some(file => file.startsWith('.env') && file !== '.env.example')) {
    throw Error('RC20_CLEAN_ENV_REQUIRED')
  }
  Object.assign(process.env, {
    PORTAL_PROFILE: 'demo', PORTAL_DEMO_DIR: dir, PORTAL_BUILDER_V1: '1',
    DATABASE_URI: 'file:' + join(dir, 'hengyuan-demo.sqlite'), PORTAL_MEDIA_DIR: join(dir, 'uploads'),
    NEXT_PUBLIC_APP_URL: origin, NEXT_TELEMETRY_DISABLED: '1', DISABLE_PAYLOAD_HMR: 'true',
    PAYLOAD_SECRET: randomBytes(40).toString('hex'),
  })
  checkTarget(dir, 'hengyuan-demo.sqlite', 'uploads')
  const { createLocalReq, getPayload } = await import('payload')
  const { default: config } = await import('../../../src/payload.config.ts')
  const { initializeFirstAdmin } = await import('../../../src/lib/builder/first-user.ts')
  const { accountView, changeAccount } = await import('../../../src/access/accounts.ts')
  const http = await import('../../../src/app/(frontend)/api/builder/v1/[...segments]/route.ts')
  // 限定在持有进程内，避免 Payload 启动时向工程写入生成类型。
  const local = await config
  const db = await getPayload({ config: { ...local, typescript: { ...local.typescript, autoGenerate: false } } })
  attach(db)
  await db.db.migrate()
  const password = randomBytes(32).toString('hex')
  const founder = 'founder@rc20.example.invalid'
  const editor = 'editor@rc20.example.invalid'
  await initializeFirstAdmin(db, { email: founder, displayName: '隔离建站员', password })

  // 各客户端独立登录。沿用实际路由，保留 JWT、站点授权、会话绑定及服务器版本检查。
  async function login(email) {
    const { token } = await db.login({ collection: 'users', data: { email, password } })
    if (!token) throw Error('RC20_LOGIN_FAILED')
    const headers = { origin, authorization: 'JWT ' + token }
    let scope
    async function send(method, path, body) {
      const request = new Request(origin + '/api/builder/v1/' + path, {
        method, signal: AbortSignal.timeout(30000),
        headers: { ...headers, ...(scope && { 'x-builder-session': scope }),
          ...(body && { 'x-portal-action': 'builder', 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
      })
      const res = await http[method](request, { params: Promise.resolve({ segments: path.split('/') }) })
      return { status: res.status, body: await res.json() }
    }
    async function refresh() {
      // 建站会改变创始人的授权版本，重新引导时不可带上一次的绑定。
      scope = undefined
      scope = (await required(send('GET', 'workbench'))).sessionScope
      if (!scope) throw Error('RC20_SESSION_REQUIRED')
    }
    await refresh()
    return { send, refresh, headers }
  }

  const owner = await login(founder)
  const sites = []
  for (const key of ['group', 'carbon', 'ruilai']) {
    // 三站等量的虚构目录稿，全部经建站命令生成。数据库 ID 只取真实回执。
    const plan = industryPlans().precision
    const slug = 'rc20-' + key
    Object.assign(plan.site, { slug, name: slug, shortName: slug })
    const created = await required(owner.send('POST', 'sites', { requestId: 'create-' + slug, plan }), 201)
    await owner.refresh()
    sites.push({ key, id: created.siteId, page: created.pageIds['spec-notes'], pages: Object.values(created.pageIds) })
  }
  const { user } = await db.auth({ headers: new Headers(owner.headers) })
  if (user?.collection !== 'users' || !user._sid) throw Error('RC20_FOUNDER_SESSION_REQUIRED')
  const invited = await db.create({ collection: 'users', user, overrideAccess: false,
    data: { email: editor, password, displayName: '隔离编辑员', role: 'site_editor' } })
  async function grant(site, action) {
    const req = await createLocalReq({ user }, db)
    const view = await accountView(req)
    const target = view.accounts.find(a => a.id === invited.id)
    const id = Number(site.id)
    await changeAccount(await createLocalReq({ user }, db), {
      sessionScope: view.sessionScope, action, requestId: 'rc20-' + action + '-' + id,
      target: invited.id, version: target.version, reason: '隔离库工作室读写采样',
      ...(action === 'bind' ? { grant: { site: id, duty: 'site_editor', resource: 'pages', actions: ['read', 'edit'] } }
        : { grantId: target.grants.find(g => g.site === id).id }),
    })
  }
  for (const site of sites) await grant(site, 'bind')
  const clients = []
  for (let i = 0; i < 10; i++) clients.push((await login(editor)).send)
  for (const site of sites) {
    const page = await required(clients[0]('GET', draft(site)))
    site.revision = page.revision
    site.title = page.fields.title
  }
  trace('rc20-fixture', { role: 'site_editor', resource: 'pages', actions: ['read', 'edit'],
    sites: sites.map(({ key, id, page, pages, revision }) => ({ key, id, page, pages, revision })) })
  return { sites, clients, owner: owner.send, revoke: () => grant(sites[0], 'revoke') }
}

function p95(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  return sorted[Math.ceil(sorted.length * 0.95) - 1] ?? null
}

function summarize(tags, rows) {
  const success = rows.filter(r => r.valid)
  const locks = rows.flatMap(r => r.errors.filter(e => /^SQLITE_(BUSY|LOCKED)/.test(e.code)))
  trace('rc20-summary', { ...tags, attempts: rows.length, success: success.length,
    lockErrors: locks.length, lockErrorP95Ms: p95(locks.map(e => e.ms)),
    retry: rows.filter(r => r.status === 503).length, allP95Ms: p95(rows.map(r => r.ms)),
    successP95Ms: p95(success.map(r => r.ms)), sqlP95: p95(success.map(r => r.sql)),
    beginP95Ms: p95(rows.map(r => r.beginMs)), successBeginP95Ms: p95(success.map(r => r.beginMs)),
    holdP95Ms: p95(rows.map(r => r.holdMs)) })
}

async function collect({ sites, clients, owner, revoke }, measure) {
  const sameIds = (rows, ids) => Array.isArray(rows) && rows.length === ids.length &&
    ids.every(id => rows.some(row => row.id === id))
  const read = {
    sites: () => ['GET', 'sites'],
    list: () => ['POST', 'workbench/search', query],
    switch: s => ['GET', `sites/${s.id}/pages/zh`],
    draft: s => ['GET', draft(s)],
  }
  function matches(op, s, body, versions) {
    if (op === 'draft') return body.id === s.page && body.siteId === s.id &&
      versions.get(body.revision) === body.fields?.title && versions.has(body.revision)
    if (op === 'switch') return body.site?.id === s.id && sameIds(body.pages, s.pages) &&
      body.pages.every(p => p.siteId === s.id && (p.id !== s.page ||
        (versions.has(p.revision) && versions.get(p.revision) === p.title)))
    if (op === 'write') return body.revision === s.revision + 1
    return sameIds(body.sites, sites.map(site => site.id))
  }
  async function witness(tags, site) {
    const page = await required(owner('GET', draft(site)))
    const consistent = page.revision === site.revision && page.fields.title === site.title
    trace('rc20-readback', { ...tags, site: site.key, expected: site.revision, revision: page.revision, consistent })
    if (!consistent) throw Error('RC20_REVISION_MISMATCH')
  }

  for (const n of [1, 5, 10]) for (const mode of ['read', 'mixed']) {
    const group = { clients: n, mode }
    const rows = []
    for (let round = -2; round <= 30; round++) {
      for (const op of Object.keys(read)) {
        const tags = { ...group, round, warmup: round <= 0 }
        const site = sites[(round + 2) % sites.length]
        const change = edit(site, `rc20-${n}-${round + 3}-${op}`)
        const send = (i, action) => {
          const args = action === 'write' ? ['PATCH', patch(site), change] : read[action](site)
          return measure({ ...tags, client: i, op: action, wave: op,
            ...(['draft', 'switch', 'write'].includes(action) && { site: site.key }),
            ...(action === 'write' && { requestId: change.requestId, base: change.baseRevision }) },
          () => clients[i](...args))
        }
        // 单客户端先读再写。并发混合组由一个客户端写，其他客户端同时读，轮换写者。
        const wave = await Promise.all(Array.from({ length: n }, (_, i) =>
          send(i, mode === 'mixed' && n > 1 && i === (round + 2) % n ? 'write' : op)))
        if (mode === 'mixed' && n === 1) wave.push(await send(0, 'write'))
        // 同一波允许读到提交前或提交后的完整稿，标题与修订号必须属于同一个版本。
        const versions = new Map([[site.revision, site.title]])
        const saved = wave.find(r => r.sample.op === 'write' && r.sample.status === 200)
        if (saved && n > 1) versions.set(site.revision + 1, change.changes.title)
        for (const { sample, response: { body } } of wave) {
          if (sample.op === 'switch') sample.revision = body.pages?.find(p => p.id === site.page)?.revision
          sample.valid = sample.status === 200 && matches(sample.op, site, body, versions)
          trace('rc20-sample', sample)
          if (!sample.warmup) rows.push(sample)
        }
        if (wave.some(({ sample: r }) => r.unmeasuredExec || (r.status === 200 && (!r.sql || !r.valid)))) {
          throw Error('RC20_INCOMPLETE_SAMPLE')
        }
        if (saved) {
          site.revision = saved.sample.revision
          site.title = change.changes.title
        }
      }
    }
    for (const op of new Set(rows.map(r => r.op))) summarize({ ...group, op }, rows.filter(r => r.op === op))
    for (const site of sites) await witness(group, site)
  }

  // 恢复与冲突样本独立标记，不混入读写分位值。
  const site = sites[0]
  async function extra(op, client, ...args) {
    const { sample } = await measure({ op, client, site: site.key, requestId: args[2]?.requestId,
      base: args[2]?.baseRevision }, () => clients[client](...args))
    trace('rc20-control', sample)
    return sample
  }
  const changes = [edit(site, 'rc20-race-a'), edit(site, 'rc20-race-b')]
  const race = await Promise.all(changes.map((body, i) => extra('race', i, 'PATCH', patch(site), body)))
  const winner = race.findIndex(r => r.status === 200)
  if (winner < 0 || race[1 - winner].status === 200) throw Error('RC20_RACE_UNRESOLVED')
  site.revision++
  site.title = changes[winner].changes.title
  await extra('repeat', winner, 'PATCH', patch(site), changes[winner])
  await extra('stale', 1 - winner, 'PATCH', patch(site), changes[1 - winner])
  await revoke()
  await extra('revoked-read', winner, 'GET', draft(site))
  await extra('revoked-write', winner, 'PATCH', patch(site), edit(site, 'rc20-revoked'))
  await witness({ mode: 'control' }, site)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.send || process.argv[2] !== '--sqlite-owner') {
    const [, , phase, sha] = process.argv
    if (!['before', 'after'].includes(phase) || !/^[0-9a-f]{40}$/.test(sha)) throw Error('RC20_PHASE_AND_SHA_REQUIRED')
    trace('rc20-run', { phase, sha, node: process.version, platform: process.platform, start: new Date().toISOString() })
  }
  let start
  await sqliteFixture(import.meta.url, 'e02', async (dir, attach) => {
    const fixture = await setup(dir, attach)
    await withSqlSamples(measure => collect(fixture, measure))
  }, run => { start = run })
  if (start) await start()
}
