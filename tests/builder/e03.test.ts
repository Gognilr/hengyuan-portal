import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PortalPage } from '../../src/components/site/PortalPage'
import { isPublicPath } from '../../src/components/site/links'
import { detailPath, field, listingHref, pagination } from '../../src/components/site/operation-paths'
import type { BlockBinding, PortalPageProps } from '../../src/lib/design/public-model'
import { blockRegistry, planLayout } from '../../src/lib/design/registry'

const themes = ['enterprise-navy', 'industrial-blue-dark', 'modern-chemical', 'editorial-gallery']
const site = {
  designVersion: 'v1', themeVersion: 1, theme: themes[0], name: 'Fixture', home: '/sites/fixture',
  colorMode: 'custom', brandPrimary: '#0052D9', brandAccent: '#A12BC4',
}
function render(props: PortalPageProps) { return renderToStaticMarkup(React.createElement(PortalPage, props)) }

// This is a content-invariance check. A separate browser run must measure the two viewports.
for (const starter of ['blank', 'brand', 'catalog', 'services']) {
  for (const lang of ['zh', 'en'] as const) {
    test('T03-1 SSR · ' + starter + '/' + lang + ' on each of four themes', () => {
      const title = (lang === 'zh' ? '排版长标题' : 'LongHeading').repeat(10)
      const href = site.home + '/info' + (lang === 'en' ? '?lang=en' : '')
      const home = { title, key: 'lead', type: 'intro', variant: 'text' }
      const layout = starter === 'blank' ? [] : starter === 'services'
        ? [home, { key: 'work', type: 'contentList', title: 'List', variant: 'rows', source: 'pages', limit: 3 }]
        : [home]
      const original = structuredClone(layout)
      for (const theme of themes) {
        const html = render({
          lang, site: { ...site, theme, enabledModules: { products: starter === 'catalog' },
            navigation: [{ label: 'Info', href }] },
          page: { pageRole: 'home', title, leadMode: starter === 'catalog' ? 'finder' : 'auto', layout },
          bindings: { work: { items: [{ title: 'Entry', href }] } },
        })
        assert.equal(html.match(/<h1\b/g)?.length, 1)
        assert.ok(html.includes(title) && html.includes('href="' + href + '"'))
        assert.ok(html.includes('data-theme="' + theme + '"') && html.includes('#A12BC4'))
        assert.equal(html.includes('role="search"'), starter === 'catalog')
        assert.doesNotMatch(html, /<script\b|<img\b|<canvas\b|\/admin/)
        assert.deepEqual(layout, original)
      }
    })
  }
}

test('T03-2 · 13 historical adapters, immutable nested IDs and diagnostic-only unknown block', () => {
  const blocks = {
    heroSlider: { slides: [{ id: 'slide-1', title: 'Hero' }] }, editorialSplit: {}, ctaBanner: {},
    featuredProducts: {}, industryAccordion: { items: [{ id: 'entry-1', title: 'Entry' }] },
    timeline: { milestones: [{ year: '2024', title: 'Start' }] },
    honors: { items: [{ title: 'Reference' }] }, statsWall: {}, dataAnalytics: {},
    processChain: { steps: [{ title: 'Step' }] }, rdInnovation: {},
    globalFootprint: { locations: [{ name: 'Location' }] }, embeddedForm: { form: 1 },
  }
  assert.equal(Object.keys(blocks).length, 13)
  assert.equal(Object.keys(blockRegistry).length, 18)
  const enabledModules = { products: true, certificates: true, footprint: true, customForms: true }
  const layout = Object.entries(blocks).map(([blockType, body]) =>
    ({ id: blockType, blockType, heading: blockType, ...body }))
  const snapshot = structuredClone(layout)
  const old = { id: 'legacy-data', blockType: 'obsolete', preserved: 'do-not-print' }
  const plan = planLayout({ pageRole: 'contact', enabledModules, layout: [...layout, old], legacy: true })
  assert.equal(plan.blocks.length, 13)
  assert.ok(plan.issues.some(row => row.code === 'UNKNOWN_BLOCK' && row.severity === 'warning'))
  const binding: BlockBinding = { items: [{ title: 'Product' }],
    facts: [{ label: 'Fixture', value: 0, unit: 'u', date: '2026-01-01', source: 'test' }] }
  const html = renderToStaticMarkup(React.createElement(PortalPage, {
    lang: 'zh', site: { ...site, enabledModules },
    page: { pageRole: 'contact', title: 'Contact', layout: [...layout, old] },
    bindings: Object.fromEntries(layout.map(b => [b.id, binding])), formFor: () => 'form-slot',
  }))
  for (const key of Object.keys(blocks)) assert.ok(html.includes('data-kind="' + key + '"'), key)
  assert.doesNotMatch(html, /do-not-print/)
  assert.deepEqual(layout, snapshot)
})

test('T03-3 · hidden sources do not enter preflight or markup; text cannot inject a link', () => {
  const layout = [
    { key: 'hidden', type: 'contentList', source: 'products', title: 'Hidden', limit: 2, hidden: true },
    { key: 'story', type: 'richText', body: { root: { type: 'root', children: [
      { type: 'paragraph', children: [{ type: 'text', text: 'Readable' }, { type: 'link', url: '//bad',
        children: [{ type: 'text', text: '<script>alert(1)</script>' }] }] },
    ] } } },
  ]
  const plan = planLayout({ pageRole: 'standard', layout, enabledModules: { products: true } })
  assert.deepEqual(plan.dependencies, [])
  const html = render({ site, lang: 'en', page: { pageRole: 'standard', title: 'Article', layout } })
  assert.match(html, /Readable.*&lt;script&gt;/)
  assert.doesNotMatch(html, /Hidden|\/\/bad|<script|<form|<img|<canvas/)
})

test('T03-4 · conflicting finder reports the source, disabled modules yield no product dependency', () => {
  const layout = [{ key: 'lead', type: 'intro', title: 'Cover', variant: 'split', mediaKey: 'still' }]
  const request = { pageRole: 'home', leadMode: 'finder', layout } as const
  for (const products of [true, false]) {
    const result = planLayout({ ...request, enabledModules: { products } })
    assert.ok(result.issues.some(row => row.code === 'LEAD_CONFLICT' && row.path === '/layout/0/variant'))
    assert.equal(result.finder, products)
    assert.equal(result.dependencies.includes('products'), products)
    assert.equal(result.issues.some(row => row.code === 'MODULE_OFF'), !products)
    assert.equal(result.blocks[0].fields.mediaKey, 'still')
  }
})

test('T03-5 · five public blocks: missing figure, empty catalogue, no synthesized contact data', () => {
  const layout = [
    { key: 'intro', type: 'intro', title: 'Introduction', variant: 'split' },
    { key: 'text', type: 'richText', body: 'One\nTwo' },
    { key: 'still', type: 'mediaFigure', mediaKey: 'photo', alt: 'Picture', body: 'Caption only' },
    { key: 'list', type: 'contentList', source: 'pages', title: 'Index', limit: 3, variant: 'gallery' },
    { key: 'contact', type: 'contactInfo', title: 'Contact', body: 'Published statement' },
  ]
  const html = render({ site, lang: 'en', page: { pageRole: 'standard', title: 'Page', layout },
    bindings: { still: { image: null }, list: { directory: { clear: { label: 'Reset', href: site.home } } } } })
  assert.match(html, /Introduction.*One.*Two.*Caption only.*Index.*No items found.*Reset.*Published statement/)
  assert.doesNotMatch(html, /<img|<form|tel:|mailto:/)
})

test('operations · whitelist only, scoped return links, overflow recovery and duplicate grade removal', () => {
  const path = '/sites/fixture/products'
  const href = listingHref(path, 'en', { use: 'row-id', grade: ['A', 'B', 'A', 'C'], q: '炭 & 材' }, 3)
  const url = new URL(href, 'https://example.invalid')
  assert.deepEqual(url.searchParams.getAll('grade'), ['A', 'B'])
  assert.equal(url.searchParams.get('q'), '炭 & 材')
  assert.equal(url.searchParams.get('page'), '3')
  for (const bad of [['x'], 'x'.repeat(129), 'a\nb']) assert.equal(field(bad), '')
  for (const invalid of ['..', 'x/y', '%2f', '?x']) assert.equal(detailPath(path, invalid), undefined)
  for (const invalid of ['//invalid', '/admin', '/?preview=token', '/x/../y']) assert.equal(isPublicPath(invalid), false)
  const page = pagination({ page: 4, totalPages: 3, totalDocs: 31 }, 'zh', n => listingHref(path, 'zh', {}, n))
  assert.equal(page.first?.href, path)
  assert.equal(page.previous, undefined)
  assert.equal(page.next, undefined)
})
