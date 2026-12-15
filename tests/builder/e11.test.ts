import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appearanceConflict, appearanceConflicts, operationSummary, restoreAppearance } from '../../src/lib/builder/operation-scope'
import { directoryPage, memberTargets, newsPage, productPage } from '../../src/lib/site/operation-lists'
import { CommandError } from '../../src/lib/builder/command-utils'
import { directoryChanges, requireDirectoryOperator } from '../../src/lib/builder/directory-command'
import { canWriteSite } from '../../src/lib/site/context'

// Partial automated evidence only. Not a substitute for role-bound requests,
// signed versions, browser flows, revoked original downloads, or admin recovery.
const source = { id: 1, slug: 'one', designVersion: 'v1', siteStatus: 'active', _status: 'published',
  listed: true, directoryGroup: 'g', enabledModules: { bilingual: true, procurement: true, news: true } }
const peer = { ...source, id: 2, slug: 'two', name: '第二站', preview: 'forbidden' }

test('T11-1 directory and member switch are separate projections', () => {
  assert.deepEqual(directoryPage([], '1', 'zh').docs, [])
  const other = { ...peer, id: 3, slug: 'three', directoryGroup: null }
  const candidates = [source, peer, other, { ...peer, listed: false }, { ...peer, slug: 'two?q=x' },
    { ...peer, siteStatus: 'paused' }, { ...peer, _status: 'draft' }]
  assert.deepEqual(directoryPage(candidates, '1', 'en').docs.map(row => row.id), [1, 2, 3])
  assert.deepEqual(memberTargets(source, candidates, 'en'), [
    { id: 2, name: '第二站', shortName: '第二站', slug: 'two', href: '/sites/two?lang=en' },
  ])
  assert.equal(memberTargets(source, [{ ...peer, enabledModules: {} }], 'en')[0].href, '/sites/two')
  assert.equal(memberTargets(source, [peer], 'en&preview=x')[0].href, '/sites/two')
  assert.deepEqual(memberTargets({ ...source, listed: false }, [peer], 'en'), [])
  assert.deepEqual(memberTargets(other, [peer], 'en'), [])
})

test('T11-2 re-evaluate all seven roles and revoked site membership', () => {
  for (const role of ['super_admin', 'site_admin', 'site_editor', 'business', 'hr', 'compliance', 'procurement']) {
    const user = { id: 1, role, sites: [1] }
    assert.equal(canWriteSite(user, 1, 'site'), ['super_admin','site_admin'].includes(role))
    assert.equal(canWriteSite(user, 1, 'page'), ['super_admin','site_admin','site_editor'].includes(role))
    assert.equal(canWriteSite(user, 2, 'page'), role === 'super_admin')
    assert.equal(canWriteSite({ ...user, sites: [] }, 1, 'page'), role === 'super_admin')
  }
  assert.equal(canWriteSite(null, 1, 'site'), false)
})

test('T11-3 appearance cannot carry navigation, contacts, modules or future fields', () => {
  const published = { ...source, theme: 'enterprise-navy', navigation: [{ label: '关于' }] }
  const draft = { ...published, theme: 'editorial-gallery', _status: 'draft', updatedAt: 'ignored' }
  assert.equal(appearanceConflict(draft, published), false)
  assert.deepEqual(appearanceConflicts({ ...draft, navigation: [], contact: {}, enabledModules: {}, future: 0 }, published),
    ['/contact', '/enabledModules', '/future', '/navigation'])
  assert.equal(appearanceConflict({ ...draft, shell: { role: 'x' } }, published), true)
  const result = restoreAppearance({ ...draft, shell: { density: 'normal' } },
    { ...published, contact: { phone: 'private' }, shell: { header: 'rail' } })
  assert.deepEqual(result.changes, { theme: 'enterprise-navy', shell: { density: 'normal', header: 'rail' } })
  assert.deepEqual(result.diff.map(d => d.path), ['/theme', '/shell'])
  assert.deepEqual(restoreAppearance(draft, { logo: 1, domain: 'old.invalid', shell: { extra: 1 } }).changes, {})
})

test('T11-4 operation summaries cannot copy restored content or credentials', () => {
  const event = { actorId: '8', siteId: '1', action: 'restore', objectKind: 'page', objectId: '9',
    fromRev: 2, toRev: 3, requestId: 'restore_009', outcome: 'success', time: '2026-01-01T00:00:00.000Z' } as const
  const raw = { ...event, payload: { title: 'hidden', approved: true }, token: 'hidden' }
  assert.deepEqual(operationSummary(raw), event)
  assert.throws(() => operationSummary({ ...event, outcome: 'failure' }))
  assert.throws(() => operationSummary({ ...event, objectKind: 'site' }))
})

test('T11-5 another language cannot ride along with an appearance publication', () => {
  const live = { ...source, name: { zh: '展示', en: 'Demo' } }
  assert.deepEqual(appearanceConflicts({ ...live, name: { zh: '展示', en: 'New' } }, live), ['/name'])
})

test('Filter the entire eligible set before paging, including beyond former caps', () => {
  const sites = Array.from({ length: 53 }, (_, n) => ({ ...source, id: n+1, slug: 'test-' + (n+1) }))
  assert.equal(directoryPage(sites, '5', 'zh').totalDocs, 53)
  assert.equal(directoryPage(sites, '5', 'zh').docs.at(-1)?.id, 53)
  assert.deepEqual(directoryPage(sites, '6', 'zh').docs, [])
  const rows = Array.from({ length: 201 }, (_, n) => ({
    id: n+1, name: 'Sample', slug: 'sample-' + n, seriesCode: String(n+1),
    summary: n === 200 ? 'Summary-only lookup' : null,
    applications: [{ id: 'label-' + n, label: n > 199 ? '末项' : '其他' }],
  }))
  assert.equal(productPage(rows, { page: '17' }).docs.at(-1)?.id, 201)
  assert.equal(productPage(rows, { app: 'label-200', use: 'Old' }).docs[0].id, 201)
  assert.deepEqual(productPage(rows, { app: 'unknown' }).docs, [])
  assert.equal(productPage(rows, { q: 'summary-only' }).docs[0].id, 201)
  assert.deepEqual(productPage(rows, { q: 'summary-only', use: '其他' }).docs, [])
  const news = { site: 1, _status: 'published', category: 'company_news' }
  const tender = { ...news, category: 'procurement' }
  const posts = [...Array(100).fill(news), { ...tender, site: 2 }, { ...tender, _status: 'draft' }, tender]
  assert.deepEqual(newsPage(source, posts, 'procurement', '1').docs, [tender])
  assert.deepEqual(newsPage({ ...source, enabledModules: {} }, posts, 'all', '1').docs, [])
})

test('T02-5/T11-2 only a real users super admin can maintain a strictly scoped directory draft', () => {
  for (const role of ['site_admin', 'site_editor', 'business', 'hr', 'compliance', 'procurement']) {
    const actor = { role, collection: 'users', id: 1, sites: [1] } as Parameters<typeof requireDirectoryOperator>[0]['user']
    assert.throws(() => requireDirectoryOperator({ user: actor }),
      (error: unknown) => error instanceof CommandError && error.code === 'DENIED')
  }
  assert.throws(() => requireDirectoryOperator({ user: null }),
    (error: unknown) => error instanceof CommandError && error.code === 'LOGIN')
  const admin = { role: 'super_admin', collection: 'users', id: 1 } as Parameters<typeof requireDirectoryOperator>[0]['user']
  assert.doesNotThrow(() => requireDirectoryOperator({ user: admin }))
  assert.deepEqual(directoryChanges({ listed: false, directoryGroup: null }), { listed: false, directoryGroup: null })
  assert.deepEqual(directoryChanges({ listed: true, directoryGroup: 'group-02' }), { listed: true, directoryGroup: 'group-02' })
  for (const bad of [{}, { listed: 'false', directoryGroup: null }, { listed: true },
    { listed: true, directoryGroup: '' }, { listed: true, directoryGroup: 'x?q=y' },
    { listed: true, directoryGroup: 'g', navigation: [] }, { listed: true, directoryGroup: 'Upper' }]) {
    assert.throws(() => directoryChanges(bad),
      (error: unknown) => error instanceof CommandError && error.code === 'FORMAT')
  }
})
