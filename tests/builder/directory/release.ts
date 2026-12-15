import assert from 'node:assert/strict'
import test from 'node:test'
import type { PayloadRequest } from 'payload'
import { directoryChanges, requireDirectoryOperator } from '../../../src/lib/builder/directory-command'
import { assertDirectoryReadback, compareDirectory, planDirectoryRelease } from '../../../src/lib/builder/directory-release'
import { replay } from '../../../src/lib/builder/request'
import { directoryVisible, sameDirectory } from '../../../src/lib/builder/legacy'

const current = { listed: true, directoryGroup: 'alpha' }
const draft = { listed: true, directoryGroup: 'beta' }
const site = { id: 7, slug: 'fixture', designVersion: 'v1', siteStatus: 'active',
  name: { zh: '样站', en: 'Example' }, navigation: [{ id: 'nav', label: { zh: '首页', en: 'Home' } }],
  _status: 'published', updatedAt: 'one', ...current }
const next = { ...site, ...draft, updatedAt: 'two', _status: 'draft' }
const input = { requestId: 'fixture_01', baseRevision: 3, current, draft }
const stale = { code: 'STALE' }

test('E4 directory: publish only the reviewed pair, including group-only, ungroup and removal', () => {
  for (const change of [draft, { ...draft, directoryGroup: null }, { ...draft, listed: false }]) {
    const source = { ...next, ...change }
    const plan = planDirectoryRelease(site, source, 3, { ...input, draft: change })
    assert.deepEqual(plan, change)
    const live = { ...site, ...plan, updatedAt: 'three' }
    assertDirectoryReadback(site, plan, live, live)
    assert.equal(directoryVisible(live), change.listed)
    assert.equal(sameDirectory(live, site), false)
    assert.equal(sameDirectory(live, { ...site, ...draft }), change.listed && change.directoryGroup === 'beta')
    assert.equal(live.slug, site.slug)
    assert.equal(live.siteStatus, 'active')
    assert.throws(() => assertDirectoryReadback(site, plan, live, source), stale)
    assert.throws(() => assertDirectoryReadback(site, plan, { ...live, navigation: [] }, live), stale)
  }
})

test('E4 directory: never consume unrelated drafts or accept stale, invalid or unreviewed changes', () => {
  for (const extra of [{ navigation: [] }, { name: { ...site.name, en: 'Changed' } },
    { navigation: [{ ...site.navigation[0], id: 'different-id' }] }, { createdAt: 'other-time' },
    { theme: 'changed' }, { enabledModules: {} }, { unknown: null }]) {
    const mixed = { ...next, ...extra }
    assert.ok(compareDirectory(site, mixed).blockers.length)
    assert.throws(() => planDirectoryRelease(site, mixed, 3, input), stale)
  }
  for (const other of [{ ...site, siteStatus: 'paused' }, { ...site, _status: 'draft' },
    { ...site, id: 9 }, { ...site, designVersion: 'legacy' }]) {
    assert.throws(() => planDirectoryRelease(other, next, 3, input), stale)
  }
  for (const changed of [{ baseRevision: 2 }, { draft: current }, { current: draft }]) {
    assert.throws(() => planDirectoryRelease(site, next, 3, { ...input, ...changed }), stale)
  }
  assert.throws(() => planDirectoryRelease(site, { ...next, ...current }, 3, { ...input, draft: current }), stale)
  assert.throws(() => planDirectoryRelease(site, next, 3, { ...input, scope: 'first' }), { code: 'FORMAT' })
  for (const value of [{ ...draft, extra: true }, { ...draft, directoryGroup: 'bad key' }, { listed: true }]) {
    assert.throws(() => directoryChanges(value), { code: 'FORMAT' })
  }
})

test('E4 directory: authority reruns on receipt replay, even when ordinary site edits are allowed', () => {
  const receipt = { kind: 'directory', receipt: { revision: 4, eventId: '1' } }
  const req = (role: string) => ({ user: { collection: 'users', id: 8, role, sites: [7] } }) as unknown as PayloadRequest
  assert.deepEqual(replay(req('super_admin'), '7', receipt), receipt.receipt)
  for (const role of ['site_admin', 'site_editor']) {
    assert.throws(() => requireDirectoryOperator(req(role)), { code: 'DENIED' })
    assert.throws(() => replay(req(role), '7', receipt), { code: 'DENIED' })
  }
  assert.throws(() => requireDirectoryOperator({ user: null }), { code: 'LOGIN' })
})
