import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PublicFigure } from '../../src/components/site/builder-primitives'
import { PortalPage } from '../../src/components/site/PortalPage'

const desktop = { src: '/api/media/file/desktop.jpg', alt: 'Fixture photograph', width: 1280, height: 960 }
const phone = { src: '/api/media/file/phone.jpg', width: 560, height: 700 }
const image = { ...desktop, phone }

test('E3 public picture: only exact approved files and real intrinsic dimensions', () => {
  const html = renderToStaticMarkup(React.createElement(PublicFigure, { image, caption: 'Caption', lead: true }))
  const still = html.match(/<img\b[^>]*>/i)?.[0]
  const source = html.match(/<source\b[^>]*>/i)?.[0]
  assert.ok(still && source)
  assert.match(still, /src="\/api\/media\/file\/desktop.jpg"/)
  assert.match(still, /width="1280"/)
  assert.match(still, /height="960"/)
  assert.match(still, /fetchPriority="high"/i)
  assert.match(still, /loading="eager"/)
  assert.match(source, /srcSet="\/api\/media\/file\/phone.jpg"/i)
  assert.match(source, /width="560"/)
  assert.match(source, /height="700"/)
  assert.doesNotMatch(html, /\bsizes=|\/_next\/image/)
  assert.match(html, /<figcaption[^>]*>Caption/)
})

test('E3 public picture: unknown dimensions, absent alternate and offscreen priority are honest', () => {
  const html = renderToStaticMarkup(React.createElement(PublicFigure, {
    image: { ...desktop, height: -1, phone: { focalX: 0 } }, caption: 'Caption',
  }))
  const still = html.match(/<img\b[^>]*>/i)?.[0]
  assert.ok(still)
  assert.match(still, /loading="lazy"/)
  assert.match(still, /--hy-phone-position:0%/)
  assert.doesNotMatch(still, /\b(?:width|height|fetchPriority)=/i)
  assert.doesNotMatch(html, /<source\b|\bsizes=/)
})

test('E3 gallery lead promotes a single leading approved image without changing order or captions', () => {
  const layout = [
    { key: 'photo', type: 'mediaFigure', mediaKey: 'photo', alt: 'Photo one', body: 'Caption one' },
    { key: 'second', type: 'mediaFigure', mediaKey: 'second', alt: 'Photo two', body: 'Caption two' },
  ]
  const html = renderToStaticMarkup(React.createElement(PortalPage, {
    lang: 'en', site: { designVersion: 'v1', themeVersion: 1, theme: 'enterprise-navy', name: 'Site', home: '/sites/site' },
    page: { title: 'Gallery', pageRole: 'home', leadMode: 'gallery', layout },
    bindings: { photo: { image }, second: { image: { ...desktop, src: '/api/media/file/second.jpg' } } },
  }))
  const stills = html.match(/<img\b[^>]*>/gi)
  assert.equal(stills?.length, 2)
  assert.match(stills?.[0] ?? '', /loading="eager"/)
  assert.match(stills?.[1] ?? '', /loading="lazy"/)
  assert.equal(html.match(/<h1\b/g)?.length, 1)
  assert.equal(html.match(/<figcaption\b/g)?.length, 2)
  assert.match(html, /<h1 data-page-field="title">Gallery<\/h1>.*<figcaption\b[^>]*>Caption one<\/figcaption>.*<figcaption\b[^>]*>Caption two<\/figcaption>/)
})
