import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PortalFrame } from '../../src/components/site/PortalPage'
import { searchRequest, searchResults } from '../../src/components/site/search-model'

test('V1 site search · only the current public site, language and explicit query', () => {
  const path = searchRequest('entry-site', 'en', '  甲 & 乙 #1 ')
  assert.ok(path)
  const url = new URL(path, 'https://portal.invalid')
  assert.equal(url.pathname, '/api/search')
  assert.deepEqual(Object.fromEntries(url.searchParams), { site: 'entry-site', lang: 'en', q: '甲 & 乙 #1' })
  for (const value of ['', ' ', 'x'.repeat(121), '✕\n✕']) assert.equal(searchRequest('entry-site', 'zh', value), undefined)
  assert.equal(searchRequest('not/a/site', 'zh', 'search'), undefined)
})

test('V1 site search · scope, modules and preview do not create a hidden trigger', () => {
  const site = { designVersion: 'v1', themeVersion: 1, theme: 'enterprise-navy', name: 'Sample',
    home: '/sites/entry-site', enabledModules: { search: true } }
  const frame = (extra: Partial<typeof site> & { searchScope?: string }) =>
    renderToStaticMarkup(React.createElement(PortalFrame, { lang: 'zh', site: { ...site, ...extra }, children: 'Readable' }))
  assert.match(frame({ searchScope: 'entry-site' }), /<dialog.*站内搜索/)
  // Server renders no functional open button before hydration and no search request script.
  assert.doesNotMatch(frame({ searchScope: 'entry-site' }), /hyp-search-open|<script/)
  // No scope is the projected preview/staging case; disabled, mismatched and invalid never render the modal.
  for (const extra of [{}, { searchScope: 'other-site' }, { searchScope: 'entry-site/other' },
    { searchScope: 'entry-site', enabledModules: { search: false } }]) {
    const html = frame(extra)
    assert.doesNotMatch(html, /<dialog|\/api\/search/)
    assert.match(html, /Readable/)
  }
})

test('V1 site search · strips invalid destination shapes and displays at most 8 per group', () => {
  const sample = { type: 'page', title: '可读', subtitle: '说明', badge: '专题', internal: 'Hidden' }
  const row = (href: string) => ({ ...sample, href })
  const items = [
    row('/sites/other/info?lang=en'), row('/admin?lang=en'), row('//external.test/app'),
    row('/sites/entry-site/info'), row('/sites/entry-site/info?lang=en&preview=secret'),
    row('/sites/entry-site/info?lang=en#private'), row('/sites/entry-site/%2e%2e/info?lang=en'),
    ...Array.from({ length: 10 }, (_, i) => row('/sites/entry-site/info-' + i + '?lang=en')),
  ]
  const results = searchResults('entry-site', 'en', { results: [...items, ...items] })
  assert.equal(results?.length, 8)
  assert.equal(results?.[0].href, '/sites/entry-site/info-0?lang=en')
  assert.equal(results?.[7].href, '/sites/entry-site/info-7?lang=en')
  assert.doesNotMatch(JSON.stringify(results), /Hidden|secret|other\/info/)
  assert.equal(searchResults('entry-site', 'en', { status: 'error' }), undefined)
  assert.deepEqual(searchResults('entry-site', 'en', { results: [] }), [])
})
