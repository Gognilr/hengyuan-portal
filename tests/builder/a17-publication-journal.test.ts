import assert from 'node:assert/strict'
import test from 'node:test'
import type { SiteContext } from '../../src/components/admin/builder/contracts'
import { openPublicationJournal, pendingRelease } from '../../src/components/admin/builder/publication-journal'

const site: SiteContext = {
  id: '7', name: '本地测试站', slug: 'fixture', locales: ['zh'], state: 'active',
  published: true, listed: false, hasDrafts: true, permissionLabel: '站点管理', updatedAt: '2026-01-01',
  permissions: { edit: true, preview: true, configure: true, singlePage: true, publish: true, history: true,
    upload: false, copy: false },
  revision: 4, theme: 'enterprise-navy', modules: [],
}
const second = { ...site, id: '8' }
const make = (owner: SiteContext, key: string) =>
  pendingRelease(owner, 'page', [{ id: '1', kind: 'page', revision: 3 }], key.repeat(32))

test('A17: forgetting a verified request removes only that receipt and cannot resurrect it after reload', async t => {
  const records = new Map<string, string>([['payload-ui:locale', 'zh']])
  const storage: Storage = {
    get length() { return records.size },
    key: index => [...records.keys()][index] ?? null,
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => { records.set(key, value) },
    removeItem: key => { records.delete(key) },
    clear: () => records.clear(),
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { value: storage, configurable: true })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })
  const signal = new AbortController().signal
  const binding = 'X'.repeat(43)
  const open = async () => {
    const journal = await openPublicationJournal('12', 'site_admin', binding, [site, second], signal)
    t.after(() => journal.close())
    return journal
  }
  const journal = await open()
  const original = make(site, 'a')
  const other = make(second, 'b')
  assert.equal(await journal.save(original, signal, site), 'recorded')
  assert.equal(await journal.save(other, signal, second), 'recorded')
  journal.forget(make(site, 'f'))
  assert.deepEqual(journal.forSite(site.id), original)

  // Public deletion is idempotent and cannot affect the other site's receipt.
  journal.forget(original)
  journal.forget(original)
  assert.equal(journal.forSite(site.id), undefined)
  assert.deepEqual(journal.forSite(second.id), other)
  assert.equal(storage.getItem('builder:publication:v1:' + site.id), null)

  journal.close()
  const reopened = await open()
  assert.deepEqual(reopened.list(), [other])
  const next = make(site, 'c')
  assert.equal(await reopened.save(next, signal, site), 'recorded')
  journal.forget(original) // A closed session's late handler is inert.
  reopened.forget(original) // A previous request for the same site is inert.
  assert.deepEqual(reopened.forSite(site.id), next)
  assert.equal(reopened.reconnect('12', 'site_admin', binding, [site]), true)
  assert.equal(reopened.forSite(second.id), undefined)
  assert.equal(storage.getItem('builder:publication:v1:' + second.id), null)
  assert.equal(storage.getItem('payload-ui:locale'), 'zh')
})
