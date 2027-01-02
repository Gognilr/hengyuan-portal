import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GET, generateStaticParams } from '../../src/app/(frontend)/qianyu/styles/[sheet]/route'
import { PortalStyles } from '../../src/components/site/PortalStyles'
import { portalSheets, portalStyles } from '../../src/lib/design/portal-styles'
import { listingPresentation, portalPresentation } from '../../src/lib/site/portal-presentation'

const group = { identity: { key: 'group' as const }, groupLinks: { compact: true, people: [], services: [], legal: [] } }
const carbon = { identity: { key: 'carbon' }, carbonLinks: { home: '/sites/materials' } } as const
const chemical = { identity: { key: 'ruilai' }, ruilaiLinks: { home: '/sites/applications' } } as const

test('Published destinations choose the catalogue, sitemap and news presentation', () => {
  assert.equal(portalPresentation({})?.newsroom, 'directory')
  assert.equal(portalPresentation({ fullCover: true })?.sitemap, undefined)
  assert.equal(portalPresentation({ identity: carbon.identity })?.materials, undefined)
  assert.equal(portalPresentation(carbon)?.materials, carbon.carbonLinks)
  assert.equal(portalPresentation(carbon)?.newsroom, 'bulletins')
  assert.equal(portalPresentation(chemical)?.applications, chemical.ruilaiLinks)
  assert.equal(portalPresentation(chemical)?.sitemap, 'applications')
  assert.equal(portalPresentation(chemical)?.newsroom, 'media')
  assert.equal(portalPresentation(group)?.newsroom, 'notices')
  assert.equal(portalPresentation(group)?.journal, true)
})

test('Projection checks reject a reassigned pack or mixed scenes and retain legacy cover bookmarks', () => {
  assert.equal(listingPresentation(carbon, chemical), null)
  assert.equal(listingPresentation(chemical, { identity: chemical.identity }), null)
  assert.equal(portalPresentation({ ...carbon, ruilaiLinks: chemical.ruilaiLinks }), null)
  assert.equal(portalPresentation(chemical, {
    layout: [], pageRole: 'contact', title: '', carbon: { scene: 'CD71', preview: false },
  }), null)
  const cover = listingPresentation(carbon, { identity: carbon.identity, fullCover: true })
  assert.equal(cover?.newsroom, 'bulletins')
  assert.equal(cover?.sitemap, 'materials')
  assert.equal(cover?.missingCatalogue, true)
})

test('Server markup loads the active styles on first paint, including standalone showcase blocks', () => {
  const render = (props: React.ComponentProps<typeof PortalStyles>) =>
    renderToStaticMarkup(<html><head/><body><PortalStyles {...props}/></body></html>)
  assert.match(render({ site: { displayMode: 'live' }, surface: 'page' }), /<head>.*showcase\.css.*<\/head>/)
  assert.match(render({ site: {}, surface: 'home', starter: 'catalog' }), /starter\.css/)
  assert.deepEqual(portalStyles({ fullCover: true }, 'home', 'catalog'), ['showcase'])
  assert.deepEqual(portalStyles(carbon, 'detail'), ['carbon', 'carbon-detail'])
  assert.ok(portalStyles(chemical, 'products').includes('ruilai-applications'))
  for (const site of [group, carbon, chemical]) {
    const pack = site.identity.key
    for (const surface of ['home', 'products', 'detail', 'module', 'page'] as const) {
      const refs = portalStyles(site, surface)
      assert.equal(refs[0], pack)
      assert.ok(refs.every(name => name.startsWith(pack)))
      assert.equal(refs.includes(pack + '-home' as keyof typeof portalSheets), surface === 'home')
    }
  }
})

test('Static bundles cover the studio preview, with no nested imports or request-derived paths', async () => {
  const preview = await readFile('src/components/site/portal-preview.css', 'utf8')
  const all = [...preview.matchAll(/@import "\.\/(.+?)";/g)].map(match => match[1])
  assert.deepEqual(['builder-primitives/primitives.css', 'portal.css', ...Object.values(portalSheets).flat()].sort(), all.sort())
  const request = new Request('http://localhost/qianyu/styles/test.css')
  const get = (sheet: string) => GET(request, { params: Promise.resolve({ sheet }) })
  for (const { sheet } of generateStaticParams()) {
    const response = await get(sheet)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('Content-Type') ?? '', /^text\/css/)
    const text = await response.text()
    assert.match(text, /\{/)
    assert.doesNotMatch(text, /@import/)
  }
  for (const sheet of ['constructor.css', '__proto__.css', '../portal.css', 'group.css.css', 'group.js']) {
    assert.equal((await get(sheet)).status, 404)
  }
})
