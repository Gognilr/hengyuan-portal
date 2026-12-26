import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PortalPage } from '../../src/components/site/PortalPage'
import type { BlockBinding, PortalPageProps } from '../../src/lib/design/public-model'

const site = { designVersion: 'v1', themeVersion: 1, theme: 'editorial-gallery',
  name: 'Fixture', home: '/sites/example', enabledModules: { products: true } }
const intro = { key: 'intro', type: 'intro', variant: 'split', title: 'Main heading', body: 'Original intro.' }
const figure = { key: 'one', type: 'mediaFigure', alt: 'Photo 1', body: 'Caption 1', mediaKey: 'first' }
const next = { key: 'next', type: 'richText', body: 'Original following section.' }
const still = { src: '/api/media/file/one.webp', alt: 'Photo 1' }
function show(mode: PortalPageProps['page']['leadMode'], layout: readonly unknown[], bindings: Record<string, BlockBinding> = {}) {
  return renderToStaticMarkup(React.createElement(PortalPage, {
    lang: 'en', site, page: { title: 'Page title', pageRole: 'home', leadMode: mode, layout }, bindings,
  }))
}

test('explicit story and split override the same theme and block without moving content', () => {
  const layout = [intro, next]
  const source = structuredClone(layout)
  const bindings = { intro: { image: still, action: { label: 'Learn more', href: '/sites/example/work' } } }
  const story = show('story', layout, bindings)
  const split = show('split', layout, bindings)
  assert.match(story, /data-lead-mode="story"/)
  assert.doesNotMatch(story, /data-split=/)
  assert.match(split, /data-lead-mode="split".*data-split="true"/)
  for (const html of [story, split]) {
    assert.equal(html.match(/<h1\b/g)?.length, 1)
    assert.match(html, /Main heading.*Original intro.*\/sites\/example\/work.*Photo 1.*Original following/)
  }
  assert.deepEqual(layout, source)
  assert.doesNotMatch(show('split', layout), /data-split=|<img/)
  const none = show('none', layout)
  assert.equal(none.match(/<h1\b/g)?.length, 1)
  assert.match(none, /<h1 data-page-field="title">Page title<\/h1>.*<h2>Main heading<\/h2>.*Original intro\..*Original following section\./)
})

test('gallery uses only the leading approved figures, preserving captions and following story', () => {
  const layout = [intro, figure, { ...figure, key: 'two', body: 'Caption 2' }, next,
    { ...figure, key: 'three', body: 'Later figure' }]
  const html = show('gallery', layout, { one: { image: still } })
  assert.equal(html.match(/<h1\b/g)?.length, 1)
  assert.match(html, /Main heading.*hyp-lead-gallery.*Caption 1.*Caption 2.*Original following.*Later figure/)
  assert.equal(html.match(/<img\b/g)?.length, 1)
  const missing = show('gallery', layout)
  assert.match(missing, /Caption 1.*Caption 2.*Original following.*Later figure/)
  assert.doesNotMatch(missing, /hyp-lead-gallery|<img/)
})

test('finder retains its working GET form, and cannot use a missing gallery as a new H1', () => {
  const html = show('finder', [{ ...intro, variant: 'text' }, next])
  const heading = '<h1>Main heading</h1>'
  assert.equal(html.match(/<h1\b/g)?.length, 1)
  assert.ok(html.includes(heading))

  // React decides the order of SSR attributes. Match each attribute on
  // the same element and read controls only inside this one form.
  const attributes = (tag: string, key: string) =>
    [...tag.matchAll(/\s+([a-z][\w:-]*)="([^"]*)"/gi)]
      .filter(([, name]) => name === key).map(([, , value]) => value)
  assert.equal(html.match(/<form\b/g)?.length, 1)
  assert.equal(html.match(/<\/form>/g)?.length, 1)
  const forms = [...html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)]
  assert.equal(forms.length, 1)
  const form = forms[0]
  assert.ok((form.index ?? -1) > html.indexOf(heading))
  assert.deepEqual(attributes(form[1], 'role'), ['search'])
  assert.deepEqual(attributes(form[1], 'method'), ['get'])
  assert.deepEqual(attributes(form[1], 'action'), ['/sites/example/products'])
  assert.deepEqual(attributes(form[1], 'aria-label'), ['Filter catalogue'])

  const inputs = [...form[2].matchAll(/<input\b([^>]*)>/g)].map(([, tag]) => tag)
  const field = (name: string) => {
    const matches = inputs.filter(tag => attributes(tag, 'name').includes(name))
    assert.equal(matches.length, 1)
    assert.deepEqual(attributes(matches[0], 'name'), [name])
    return matches[0]
  }
  assert.deepEqual(attributes(field('q'), 'type'), ['search'])
  const locale = field('lang')
  assert.deepEqual(attributes(locale, 'type'), ['hidden'])
  assert.deepEqual(attributes(locale, 'value'), ['en'])
  assert.doesNotMatch(html, /hyp-lead-gallery/)
})
