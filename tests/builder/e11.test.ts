import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Actor } from '../../src/access/current'
import { accountPolicy, can, creatorEligible, effectiveGrants, fullGrant, hasAction, hasPlatform } from '../../src/access/policy'
import { sameDirectory } from '../../src/lib/builder/legacy'
import { appearanceConflict, appearanceConflicts, operationSummary, restoreAppearance } from '../../src/lib/builder/operation-scope'
import { directoryPage, memberTargets, newsPage, productPage } from '../../src/lib/site/operation-lists'
import { CommandError } from '../../src/lib/builder/command-utils'
import { directoryChanges, requireDirectoryOperator } from '../../src/lib/builder/directory-command'
import { canWriteSite, studioPlatform } from '../../src/lib/site/context'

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
  const destinations = [
    { id: 2, name: '第二站', shortName: '第二站', slug: 'two', href: '/sites/two?lang=en' },
  ]
  assert.deepEqual(directoryPage(candidates,'1','en').docs.filter(row => row.id === peer.id), destinations)
  assert.equal(directoryPage([{ ...peer, enabledModules: {} }], '1', 'en').docs[0].href, '/sites/two')
  assert.equal(directoryPage([peer], '1', 'en&preview=x').docs[0].href, '/sites/two')
  assert.ok(sameDirectory(source, peer))
  assert.ok(!sameDirectory(source, other))
  assert.deepEqual(memberTargets(source, candidates, 'en'), [])
  assert.deepEqual(memberTargets({ ...source, listed: false }, [peer], 'en'), [])
  assert.deepEqual(memberTargets(other, [peer], 'en'), [])
  // Only ungrouped legacy sites retain the implicit member switch.
  const oldSource = { ...source, designVersion: 'legacy', directoryGroup: null }
  const oldPeer = { ...peer, designVersion: 'legacy', directoryGroup: null }
  assert.deepEqual(memberTargets(oldSource, [oldSource, oldPeer, other, peer,
    { ...oldPeer, listed: false }, { ...oldPeer, directoryGroup: 'g' }, { ...oldPeer, slug: 'two?q=x' },
    { ...oldPeer, siteStatus: 'paused' }, { ...oldPeer, _status: 'draft' }], 'en'), destinations)
  assert.equal(memberTargets(oldSource, [{ ...oldPeer, enabledModules: { bilingual: false } }], 'en')[0].href, '/sites/two')
  assert.equal(memberTargets(oldSource, [oldPeer], 'en&preview=x')[0].href, '/sites/two')
  assert.deepEqual(memberTargets({ ...oldSource, listed: false }, [oldPeer], 'en'), [])
})

test('T11-2 re-evaluate all seven roles and revoked site membership', () => {
  function creation(user: unknown, expected: boolean) {
    assert.equal(hasPlatform(user, 'site.create'), expected)
    assert.equal(hasAction(user, 'site.create'), expected)
    assert.equal(can(user, 'site.create'), expected)
    assert.equal(studioPlatform(user).create, expected)
    assert.equal(effectiveGrants(user).some(g => g.duty === 'creator'), expected)
  }
  const platform = fullGrant('create','creator')
  for (const role of ['super_admin', 'site_admin', 'site_editor', 'business', 'hr', 'compliance', 'procurement']) {
    const user = { id: 1, role, sites: [1] }
    const eligible = role === 'super_admin'
    assert.equal(creatorEligible(user), eligible)
    creation(user, eligible)
    const assigned = { version: 1, frozen: false, grants: [platform] }
    creation({ ...user, accessPolicy: assigned }, eligible)
    creation({ ...user, accessPolicy: { ...assigned, frozen: true } }, false)
    creation({ ...user, accessPolicy: { ...assigned, grants: [] } }, false)
    creation({ ...user, accessPolicy: { ...assigned, grants: [platform, platform] } }, false)
    assert.equal(canWriteSite(user, 1, 'site'), role === 'site_admin')
    assert.equal(canWriteSite(user, 1, 'page'), ['site_admin','site_editor'].includes(role))
    for (const kind of ['site','page'] as const) {
      assert.equal(canWriteSite(user, 2, kind), false)
      assert.equal(canWriteSite({ ...user, sites: [] }, 1, kind), false)
      assert.equal(canWriteSite({ ...user, accessPolicy: { version: 1, frozen: false, grants: [] } }, 1, kind), false)
    }
  }
  creation(null, false)
  creation({ id: 1, accessPolicy: { version: 1, frozen: false, grants: [platform] } }, false)
  // Historical creator grants remain visible to the grantor for revocation.
  // Independently granted platform and single-site duties must keep working.
  const editor = { id: 2, role: 'site_editor', accessPolicy: { version: 2, frozen: false,
    grants: [platform, fullGrant('ops', 'lifecycle'), fullGrant('page', 'site_editor', 1, 'pages')] } }
  creation(editor, false)
  assert.deepEqual(accountPolicy(editor).grants.map(g => g.id), ['create', 'ops', 'page'])
  assert.deepEqual(effectiveGrants(editor).map(g => g.id), ['ops', 'page'])
  creation({ ...editor, role: 'super_admin', accessPolicy: { version: 3, frozen: false,
    grants: [fullGrant('ops', 'lifecycle')] } }, false)
  assert.ok(studioPlatform(editor).lifecycle)
  assert.ok(canWriteSite(editor, 1, 'page'))
  assert.ok(!canWriteSite(editor, 2, 'page'))
  assert.ok(!canWriteSite(editor, 1, 'site'))
  const founder = { id: 1, role: 'super_admin', sites: [1], accessPolicy: { version: 1, frozen: false,
    grants: [platform, fullGrant('manage','site_admin',1), fullGrant('edit','site_editor',1,'pages')] } }
  const revoked = { ...founder, accessPolicy: { version: 2, frozen: false, grants: [platform] } }
  for (const kind of ['site','page'] as const) {
    assert.ok(canWriteSite(founder, 1, kind))
    assert.ok(!canWriteSite(founder, 2, kind))
    assert.ok(!canWriteSite(revoked, 1, kind))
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

test('T02-5/T11-2 directory drafts require both platform directory and target site configuration grants', () => {
  const admin: Actor = { id: 1, role: 'super_admin', collection: 'users', sites: [1],
    displayName: '目录测试', email: 'directory@example.invalid',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
  for (const role of ['super_admin', 'site_admin', 'site_editor', 'business', 'hr', 'compliance', 'procurement'] as const) {
    assert.throws(() => requireDirectoryOperator({ user: { ...admin, role } }, '1'),
      (error: unknown) => error instanceof CommandError && error.code === 'DENIED')
  }
  assert.throws(() => requireDirectoryOperator({ user: null }, '1'),
    (error: unknown) => error instanceof CommandError && error.code === 'LOGIN')
  const directory = fullGrant('directory','directory')
  const configure = fullGrant('configure','site_admin',1,'sites')
  const operator: Actor = { ...admin, accessPolicy: { version: 1, frozen: false, grants: [directory,configure] } }
  assert.doesNotThrow(() => requireDirectoryOperator({ user: operator }, '1'))
  for (const site of [undefined, '2']) {
    assert.throws(() => requireDirectoryOperator({ user: operator }, site),
      (error: unknown) => error instanceof CommandError && error.code === 'DENIED')
  }
  for (const grants of [[directory], [configure], []]) {
    const revoked: Actor = { ...operator, accessPolicy: { version: 2, frozen: false, grants } }
    assert.throws(() => requireDirectoryOperator({ user: revoked }, '1'),
      (error: unknown) => error instanceof CommandError && error.code === 'DENIED')
  }
  assert.deepEqual(directoryChanges({ listed: false, directoryGroup: null }), { listed: false, directoryGroup: null })
  assert.deepEqual(directoryChanges({ listed: true, directoryGroup: 'group-02' }), { listed: true, directoryGroup: 'group-02' })
  for (const bad of [{}, { listed: 'false', directoryGroup: null }, { listed: true },
    { listed: true, directoryGroup: '' }, { listed: true, directoryGroup: 'x?q=y' },
    { listed: true, directoryGroup: 'g', navigation: [] }, { listed: true, directoryGroup: 'Upper' }]) {
    assert.throws(() => directoryChanges(bad),
      (error: unknown) => error instanceof CommandError && error.code === 'FORMAT')
  }
})
