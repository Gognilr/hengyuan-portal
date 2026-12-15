import assert from 'node:assert/strict'
import type { Site } from '../../../src/payload-types'
import { directoryVisible, sameDirectory } from '../../../src/lib/builder/legacy'

type Send = (method: 'GET' | 'PATCH' | 'POST', path: string, body?: object) =>
  Promise<{ status: number; body: Record<string, unknown> }>

/** Extension of the existing isolated E05 HTTP case, after its draft-only observations. */
export async function exerciseDirectory(
  send: Send, editor: Send, id: string, revision: number, readPublic: () => Promise<Site | null>,
) {
  const path = 'sites/' + id + '/directory'
  const initial = await readPublic()
  assert.ok(initial && String(initial.id) === id && !directoryVisible(initial))
  const unlisted = { listed: false, directoryGroup: null }
  const firstGroup = { listed: true, directoryGroup: 'new-fixture-group' }
  const secondGroup = { listed: true, directoryGroup: 'other-group' }
  const peer = { designVersion: 'v1', ...firstGroup }
  const before = await send('GET', path)
  assert.equal(before.status, 200)
  assert.equal(before.body.revision, revision)
  assert.deepEqual(before.body.current, unlisted)
  assert.deepEqual(before.body.draft, firstGroup)
  assert.deepEqual(before.body.blockers, [])
  const cmd = { requestId: 'dir-release-01', baseRevision: revision, current: unlisted, draft: firstGroup }
  assert.equal((await editor('GET', path)).status, 403)
  assert.equal((await editor('POST', path + '-publish', cmd)).status, 403)
  assert.equal((await send('POST', path + '-publish', { ...cmd, draft: secondGroup })).status, 409)
  const released = await send('POST', path + '-publish', cmd)
  assert.equal(released.status, 200, JSON.stringify(released.body.issues))
  assert.equal(released.body.revision, ++revision)
  assert.ok(released.body.eventId)
  const duplicate = await send('POST', path + '-publish', cmd)
  assert.equal(duplicate.status, 200)
  assert.equal(duplicate.body.eventId, released.body.eventId)
  assert.equal(duplicate.body.revision, revision)
  const listed = await readPublic()
  assert.ok(listed && directoryVisible(listed) && sameDirectory(listed, peer))

  let current: { listed: boolean; directoryGroup: string | null } = firstGroup
  for (const draft of [secondGroup, { listed: true, directoryGroup: null }, unlisted]) {
    const requestId = 'dir-save-' + revision
    const saved = await send('PATCH', path, { baseRevision: revision, changes: draft, requestId })
    assert.equal(saved.status, 200)
    assert.equal(saved.body.revision, ++revision)
    const change = { requestId: 'dir-release-' + revision, baseRevision: revision, current, draft }
    const result = await send('POST', path + '-publish', change)
    assert.equal(result.status, 200, JSON.stringify(result.body.issues))
    assert.equal(result.body.revision, ++revision)
    const site = await readPublic()
    assert.ok(site && site.id === initial.id && site.slug === initial.slug && site.siteStatus === 'active')
    assert.equal(directoryVisible(site), draft.listed)
    assert.equal(sameDirectory(site, peer), false)
    assert.equal(site.directoryGroup ?? null, draft.directoryGroup)
    assert.deepEqual(site.navigation, initial.navigation)
    current = draft
  }

  const mixed = await send('PATCH', 'sites/' + id + '/draft', { requestId: 'dir-mixed-theme',
    baseRevision: revision, changes: { theme: 'industrial-blue-dark', themeVersion: 1, colorMode: 'inherit' } })
  assert.equal(mixed.status, 200)
  assert.equal(mixed.body.revision, ++revision)
  const directory = await send('PATCH', path, { requestId: 'dir-mixed-save', baseRevision: revision, changes: firstGroup })
  assert.equal(directory.status, 200)
  assert.equal(directory.body.revision, ++revision)
  const blocked = await send('POST', path + '-publish', { ...cmd, requestId: 'dir-mixed-publish', baseRevision: revision })
  assert.equal(blocked.status, 409)
  const after = await send('GET', path)
  assert.equal(after.body.revision, revision)
  assert.deepEqual(after.body.current, unlisted)
  assert.deepEqual(after.body.draft, firstGroup)
  assert.ok(Array.isArray(after.body.blockers) && after.body.blockers.includes('外观'))
  const original = await readPublic()
  assert.ok(original && original.theme === initial.theme && !directoryVisible(original))
}
