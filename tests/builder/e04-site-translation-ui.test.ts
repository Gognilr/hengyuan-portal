import assert from 'node:assert/strict'
import test from 'node:test'
import type { BuilderTransport, PageSummary, SiteContext } from '../../src/components/admin/builder/contracts'
import { AccessChanged, readSiteLanguages } from '../../src/components/admin/builder/reader'
import {
  initialInputs, matchesEnglishReadback, pairLanguages, reconcileLanguages, siteTranslation, translationChanges,
} from '../../src/components/admin/builder/site-translation'

const site: SiteContext = {
  id: '7', name: '示例单位', slug: 'fixture', locales: ['zh', 'en'], state: 'staging',
  published: false, listed: false, hasDrafts: true, permissionLabel: '站点管理', updatedAt: '2026-01-01',
  permissions: { edit: true, preview: true, configure: true, singlePage: true, publish: true, history: true,
    createPage: true, withdraw: true, first: true, restoreAppearance: true, upload: false, copy: false },
  revision: 4, theme: 'enterprise-navy', modules: [],
}
const pages = ['home', 'team'].map((slug, i): PageSummary => ({
  slug, id: String(i + 1), siteId: site.id, title: slug, role: i ? 'standard' : 'home',
  revision: 2, draft: true, inNavigation: true,
  permissions: {
    readable: true, edit: true, publish: true, withdraw: true, restore: true,
    previewLocales: ['zh', 'en'], readLocales: ['zh', 'en'],
  },
}))
const source = {
  locale: 'zh', revision: 4, name: site.name, shortName: '示例',
  navigation: [{ id: 'top', label: '首页', pageId: 1, children: [{ id: 'child', label: '团队', pageId: 2 }] }],
}
const target = {
  locale: 'en', revision: 4, name: '', shortName: 'Example',
  navigation: [{ id: 'top', label: 'Home', pageId: 1, children: [{ id: 'child', label: '', pageId: 2 }] }],
}
const zh = siteTranslation(source, site, pages, 'zh')
const en = siteTranslation(target, site, pages, 'en')
const base = pairLanguages(site, pages, zh, en)!
const name = '/site/name'
const short = '/site/shortName'
const child = '/site/navigation/0/children/0/label'

test('A07/A09 opens the exact English projection, never copies Chinese or emits shared fields', () => {
  const values = initialInputs(base)
  assert.equal(values[name], '')
  assert.equal(values[child], '')
  assert.equal(translationChanges(base, values), undefined)
  assert.deepEqual(translationChanges(base, { ...values, [name]: ' Example Co. ', href: '/unused' }),
    { name: 'Example Co.' })
  assert.deepEqual(translationChanges(base, { ...values, [child]: 'Team' }), {
    navigation: [{ id: 'top', children: [{ id: 'child', label: 'Team' }] }],
  })
  assert.equal(initialInputs(base)[child], '')
})

test('A07/A09 guards clearing, invisible text and Unicode code point limits', () => {
  const values = initialInputs(base)
  for (const value of ['', '  ', '\u200b', 'text\u202e', 'a'.repeat(33)]) {
    assert.equal(translationChanges(base, { ...values, [short]: value }), undefined)
  }
  assert.deepEqual(translationChanges(base, { ...values, [short]: '𠮷'.repeat(32) }), { shortName: '𠮷'.repeat(32) })
  assert.equal(translationChanges(base, { ...values, [child]: 'x'.repeat(25) }), undefined)
})

test('A09 a changed child identity disables all navigation inputs but preserves authorized names', () => {
  const mixed = structuredClone(target)
  mixed.navigation[0].children[0].id = 'different'
  const restricted = pairLanguages(site, pages, zh, siteTranslation(mixed, site, pages, 'en'))!
  assert.equal(restricted.navigation, undefined)
  assert.deepEqual(translationChanges(restricted, { ...initialInputs(restricted), [name]: 'Draft', [child]: 'X' }),
    { name: 'Draft' })
  assert.equal(siteTranslation({ ...target, revision: 5 }, site, pages, 'en'), undefined)
  assert.equal(siteTranslation(source, site, pages, 'en'), undefined)
})

test('A07/A09 multilingual loading rejects mismatched revisions and lost grants before combining fields', async () => {
  const load = (english: SiteContext) => {
    const request: BuilderTransport = async ({ method, path }) => {
      assert.equal(method, 'GET')
      const isEnglish = path.endsWith('/en')
      const current = isEnglish ? english : site
      const projection = isEnglish ? { ...target, revision: current.revision } : source
      return { status: 200, body: {
        site: current, pages, ...(current.permissions.configure && { siteTranslation: projection }),
      } }
    }
    return readSiteLanguages(request, site.id, new AbortController().signal)
  }
  assert.deepEqual(await load(site), base)
  await assert.rejects(load({ ...site, revision: 5 }))
  await assert.rejects(load({ ...site, permissions: { ...site.permissions, configure: false } }), AccessChanged)
})

test('A09 conflict review keeps unaffected edits, requires a choice on changed source and rejects reordered slots', () => {
  const values = { ...initialInputs(base), [name]: 'Local', [child]: 'People' }
  const newer = structuredClone(base)
  newer.revision++
  newer.rows.find(row => row.path === child)!.zh = '人员组织'
  newer.rows.find(row => row.path === short)!.en = 'Revised'
  const review = reconcileLanguages(base, newer, values)!
  assert.equal(review.draft[name], 'Local')
  assert.equal(review.draft[short], 'Revised')
  assert.deepEqual(review.changes.filter(item => item.conflict).map(item => item.latest.path), [child])
  newer.navigation![0].children[0].pageId = 1
  assert.equal(reconcileLanguages(base, newer, values), undefined)
})

test('A07/A09 readback requires the same scope, revision, targets and unchanged English labels', () => {
  assert.equal(matchesEnglishReadback(base, site, en), true)
  assert.equal(matchesEnglishReadback(base, { ...site, revision: 5 }, en), false)
  assert.equal(matchesEnglishReadback(base, { ...site, id: '8' }, en), false)
  const mutated = structuredClone(en!)
  mutated.navigation![0].label = 'Replaced'
  assert.equal(matchesEnglishReadback(base, site, mutated), false)
})
