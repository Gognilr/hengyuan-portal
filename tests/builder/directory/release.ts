import assert from 'node:assert/strict'
import test from 'node:test'
import type { PayloadRequest } from 'payload'
import type { Grant, Policy } from '../../../src/access/policy'
import { directoryChanges, requireDirectoryOperator } from '../../../src/lib/builder/directory-command'
import { assertDirectoryReadback, compareDirectory, planDirectoryRelease } from '../../../src/lib/builder/directory-release'
import { replay, type LockScope } from '../../../src/lib/builder/request'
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
  const siteId = String(site.id)
  const scope: LockScope = { kind: 'site', siteId, directory: true }
  const receipt = { kind: 'directory', scope, receipt: { revision: 4, eventId: '1' } }
  const directory: Grant = { id: 'directory', duty: 'directory', actions: ['directory'] }
  const configure: Grant = { id: 'configure-7', duty: 'site_admin', site: site.id, resource: 'sites', actions: ['configure'] }
  const policy: Policy = { version: 1, frozen: false, grants: [directory, configure] }
  const actor = { collection: 'users', id: 8, role: 'super_admin' as const, sites: [site.id] }
  type Principal = Pick<NonNullable<PayloadRequest['user']>, 'id' | 'role' | 'sites'> &
    { collection: string; accessPolicy?: Policy }
  const request = (user: Principal | null) => ({ user } as PayloadRequest)
  const operator = request({ ...actor, accessPolicy: policy })
  assert.doesNotThrow(() => requireDirectoryOperator(operator, siteId))
  assert.deepEqual(replay(operator, siteId, receipt), receipt.receipt)
  assert.throws(() => requireDirectoryOperator(operator), { code: 'DENIED' })
  assert.throws(() => replay(operator, siteId, { ...receipt, scope: { ...scope, siteId: '9' } }), { code: 'NOT_FOUND' })

  function denied(req: PayloadRequest) {
    assert.throws(() => requireDirectoryOperator(req, siteId), { code: 'DENIED' })
    assert.throws(() => replay(req, siteId, receipt), { code: 'DENIED' })
  }
  for (const role of ['super_admin', 'site_admin', 'site_editor'] as const) {
    const legacy = request({ ...actor, role })
    assert.throws(() => requireDirectoryOperator(legacy), { code: 'DENIED' })
    denied(legacy)
  }
  // The same account loses access to its existing receipt when either grant is withdrawn.
  for (const grants of [[], [directory], [configure]]) {
    denied(request({ ...actor, accessPolicy: { ...policy, version: 2, grants } }))
  }
  denied(request({ ...actor, accessPolicy: { ...policy, grants: [directory, { ...configure, site: 9 }] } }))
  denied(request({ ...actor, collection: 'sites', accessPolicy: policy }))
  assert.throws(() => requireDirectoryOperator({ user: null }), { code: 'LOGIN' })
  assert.throws(() => replay(request(null), siteId, receipt), { code: 'LOGIN' })
})
