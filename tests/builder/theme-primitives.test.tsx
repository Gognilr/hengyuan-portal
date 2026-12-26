import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { THEMES } from '../../src/lib/themes'
import { modulePresentation } from '../../src/lib/design/module-presentation'
import { publicModuleDetailHref, publicModulePath } from '../../src/lib/site/module-path'
import { completeModuleLocale, supplierComplaintVisible } from '../../src/lib/site/module-locale'
import { editorialImage } from '../../src/lib/builder/editorial-image'
import { resolveDesign, resolveSection, type DesignV1 } from '../../src/lib/design/resolve'
import {
  EmptyDirectory, PublicFigure, SiteFrame, TextFeature,
} from '../../src/components/site/builder-primitives'

const base = { designVersion: 'v1', themeVersion: 1, theme: 'enterprise-navy' }
function v1(overrides: Record<string, unknown> = {}): DesignV1 {
  const result = resolveDesign({ ...base, ...overrides })
  assert.equal(result.kind, 'v1')
  return result
}

test('unversioned, null and explicit legacy designs keep the original tokens and nested data', () => {
  for (const [theme, tokens] of Object.entries(THEMES)) {
    for (const designVersion of [undefined, null, 'legacy']) {
      const site = { theme, designVersion, themeVersion: 1, brandPrimary: '#ABCDEF',
        layout: [{ blockType: 'unknown-history', id: '0', items: [{ id: 'kept' }] }] }
      const before = structuredClone(site)
      const result = resolveDesign(site)
      assert.equal(result.kind, 'legacy')
      assert.deepEqual(result.tokens, tokens)
      assert.notEqual(result.tokens, tokens)
      assert.deepEqual(site, before)
    }
  }
})

test('unknown theme/version is never routed into a new default appearance', () => {
  for (const invalid of [{ theme: 'constructor' }, { theme: '__proto__' }, { themeVersion: 2 },
    { themeVersion: null }, { themeVersion: '1' }, { designVersion: 'future' }]) {
    assert.equal(resolveDesign({ ...base, ...invalid }).kind, 'unsupported')
  }
  const legacy = resolveDesign({ theme: 'toString' })
  assert.equal(legacy.kind, 'legacy')
  assert.equal(legacy.tokens.key, 'industrial-blue-dark')
  assert.deepEqual(legacy.issues, [{ field: 'theme', code: 'unsupported' }])
})

test('explicit brand only; safe foregrounds, local choices, invalid fields and font overrides', () => {
  const brand = { brandPrimary: '#0052D9', brandAccent: '#A12BC4' }
  assert.deepEqual(v1(brand), v1())
  const custom = v1({ ...brand, colorMode: 'custom', shell: { fontPreset: 'editorial' } })
  assert.deepEqual(custom.issues, [])
  assert.equal(custom.surfaces.light.action, brand.brandPrimary)
  assert.equal(custom.surfaces.light.onAction, '#FFFFFF')
  assert.equal(custom.surfaces.dark.accent, brand.brandAccent)
  assert.equal(custom.shell.fontPreset, 'editorial')
  const local = resolveSection(custom, { tone: 'dark', density: 'compact' })
  assert.equal(local.surface.paper, '#102C40')
  assert.equal(local.density, 'compact')
  assert.equal(resolveSection(custom).surface.paper, '#F7F5EF')
  assert.equal(resolveSection(custom, { tone: 'url(value)' }).issues[0].field, 'tone')
  const invalid = v1({ colorMode: 'custom', brandPrimary: '#F7F5EF', brandAccent: 'url(value)',
    shell: { density: 'tiny' } })
  assert.deepEqual(invalid.issues.map(x => x.field).sort(), ['brandAccent', 'brandPrimary', 'shell.density'])
  assert.equal(invalid.surfaces.light.action, '#102C40')
  assert.doesNotMatch(JSON.stringify(invalid), /url\(value\)/)
})

for (const theme of ['enterprise-navy', 'industrial-blue-dark', 'modern-chemical', 'editorial-gallery']) {
  for (const lang of ['zh', 'en'] as const) {
    test(`${theme}/${lang} renders long readable text and an explicit target without media or scripts`, () => {
      const design = v1({ theme })
      const title = (lang === 'zh' ? '示例长标题' : 'VeryLongHeading').repeat(20)
      const home = lang === 'zh' ? '/sites/demo' : '/sites/demo?lang=en'
      const html = renderToStaticMarkup(
        <SiteFrame design={design} lang={lang} name="Sample" home={home}>
          <TextFeature design={design} heading="h1" title={title} body={['<script>untrusted</script>']}
            action={{ label: 'Read', href: home }} />
        </SiteFrame>,
      )
      assert.ok(html.includes(title))
      assert.ok(html.includes(`href="${home}"`))
      assert.match(html, /&lt;script&gt;/)
      assert.equal(html.match(/<h1>/g)?.length, 1)
      assert.doesNotMatch(html, /<(?:nav|img|script|form|footer)\b/)
    })
  }
}

test('withdrawn or unusable stills preserve only approved captions; unsafe links are omitted', () => {
  const html = renderToStaticMarkup(
    <>
      <PublicFigure image={null} caption="Caption A" />
      <PublicFigure image={{ src: '//elsewhere.test/i', alt: 'invalid' }} caption="Caption B" />
      <PublicFigure image={{ src: '/media/still', alt: '' }} />
      <EmptyDirectory message="No results" clear={{ label: 'Bad', href: 'javascript:alert(1)' }} />
    </>,
  )
  assert.match(html, /Caption A.*Caption B.*No results/)
  assert.doesNotMatch(html, /<img|<a\b|Bad/)
})

test('known still uses separate focal positions and a visible caption; empty nested navigation omitted', () => {
  const html = renderToStaticMarkup(
    <SiteFrame design={v1()} lang="en" name="Sample" shortName="S" home="/sites/sample"
      navigation={[{ href: '/sites/sample', label: 'Home', current: true,
        children: [{ href: '/\\bad', label: 'Unsafe' }] }]}>
      <PublicFigure image={{ src: '/media/fixture', alt: 'Illustration', focalX: 0, focalY: 2,
        phone: { focalX: 1, focalY: 0 } }} caption="Figure one" />
    </SiteFrame>,
  )
  assert.match(html, /aria-current="page"/)
  assert.doesNotMatch(html, /Unsafe/)
  assert.match(html, /--hy-position:0% 50%/)
  assert.match(html, /--hy-phone-position:100% 0%/)
  assert.match(html, /<figcaption[^>]*>Figure one/)
})

test('dedicated V1 paths stay on the current public site and retain only approved return fields', () => {
  for (const route of ['products', 'news', 'careers', 'downloads', 'certificates', 'suppliers', 'support', 'ir']) {
    assert.equal(publicModulePath('/' + route)?.kind, 'index')
  }
  for (const path of ['/contact', '/members', '/admin', '/__proto__', '//ir', '/ir/entry',
    '/news/../ir', '/news/example?preview=token', '/products/example/extra', '/products/%2F']) {
    assert.equal(publicModulePath(path), null)
  }
  const detail = publicModulePath('/products/grade-a')
  if (detail?.kind !== 'detail') throw new Error('expected a canonical product detail')
  assert.equal(publicModuleDetailHref('test-site', detail, 'en', {
    category: 'range', app: 'purpose', page: '2', grade: ['B', 'B', 'A'],
    preview: 'secret', return: '//untrusted.example', other: 'noise',
  }), '/sites/test-site/products/grade-a?lang=en&category=range&app=purpose&grade=B&grade=A&page=2')
})

test('new module presenters adopt all four published theme surfaces, without defaulting legacy or unknown sites', () => {
  const sites = [
    ['enterprise-navy', '#F7F5EF', '#102C40'],
    ['industrial-blue-dark', '#111B24', '#A7DBED'],
    ['modern-chemical', '#F6FAF9', '#174855'],
    ['editorial-gallery', '#F8F6F0', '#72291D'],
  ] as const
  for (const [theme, paper, ink] of sites) {
    const presentation = modulePresentation({ ...base, theme })
    assert.equal(presentation?.pageBg, paper)
    assert.equal(presentation?.pageText, ink)
    assert.equal(presentation?.mutedOnLight, ink)
  }
  assert.equal(modulePresentation({ ...base, designVersion: 'legacy' }), undefined)
  assert.equal(modulePresentation({ ...base, theme: 'unsupported' }), undefined)
})

test('specialist records need their own visible locale fields, without changing original eligibility', () => {
  assert.equal(completeModuleLocale('jobs', { title: 'Engineer', department: 'Testing', location: 'Workshop',
    responsibilities: 'Inspect results', requirements: 'Read methods' }), true)
  assert.equal(completeModuleLocale('jobs', { title: 'Engineer', department: 'Testing', location: 'Workshop',
    responsibilities: 'Inspect results', requirements: '' }), false)
  assert.equal(completeModuleLocale('documents', { title: 'Manual', languageTag: 'zh' }), true)
  assert.equal(completeModuleLocale('certificates', { title: 'Certificate', issuer: '' }), false)
  assert.equal(completeModuleLocale('faqs', { question: 'How?', answer: 'Use the directory.' }), true)
  assert.equal(completeModuleLocale('faqs', { question: 'How?', answer: '  ' }), false)
  assert.equal(completeModuleLocale('ir-reports', { title: 'Annual report' }), true)

  const form = { slug: 'demo', title: 'Research intake', fields: [
    { name: 'morphology', fieldType: 'select', label: 'Form', optionsText: 'Powder，Pellets' },
    { name: 'notes', fieldType: 'textarea', label: 'Notes' },
  ] }
  assert.equal(completeModuleLocale('custom-forms', form), true)
  assert.equal(completeModuleLocale('custom-forms', { ...form, fields: [] }), false)
  assert.equal(completeModuleLocale('custom-forms', { ...form, fields: [
    { ...form.fields[0], optionsText: ' , ， ' }, form.fields[1],
  ] }), false)
  assert.equal(completeModuleLocale('custom-forms', { ...form, fields: [
    form.fields[0], { ...form.fields[1], label: '' },
  ] }), false)
  assert.equal(completeModuleLocale('custom-forms', { ...form, fields: [
    form.fields[0], { ...form.fields[1], name: form.fields[0].name },
  ] }), false)
})

test('supplier complaints require both V1 switches on and default to visible on legacy sites unless either switch is off', () => {
  assert.equal(supplierComplaintVisible({ designVersion: 'v1', enabledModules: { suppliers: true } }), false)
  assert.equal(supplierComplaintVisible({ designVersion: 'v1', enabledModules: { inquiries: 'true' } }), false)
  assert.equal(supplierComplaintVisible({ designVersion: 'v1', enabledModules: { inquiries: true } }), false)
  const open = { suppliers: true, inquiries: true }
  assert.equal(supplierComplaintVisible({ designVersion: 'v1', enabledModules: open }), true)
  for (const off of [{ inquiries: 'true' }, { suppliers: 'true' }, { inquiries: false }, { suppliers: false }]) {
    assert.equal(supplierComplaintVisible({ designVersion: 'v1', enabledModules: { ...open, ...off } }), false)
  }
  assert.equal(supplierComplaintVisible({ designVersion: 'legacy' }), true)
  assert.equal(supplierComplaintVisible({ designVersion: 'legacy', enabledModules: {} }), true)
  assert.equal(supplierComplaintVisible({ designVersion: 'legacy', enabledModules: open }), true)
  for (const off of [{ inquiries: false }, { suppliers: false }]) {
    assert.equal(supplierComplaintVisible({ designVersion: 'legacy', enabledModules: off }), false)
    assert.equal(supplierComplaintVisible({ designVersion: 'legacy', enabledModules: { ...open, ...off } }), false)
  }
})

test('Unicode and uppercase detail segments are encoded exactly once; path syntax is not a record identifier', () => {
  const record = publicModulePath('/news/公示-A')
  if (record?.kind !== 'detail') throw new Error('expected locale-independent record identifier')
  assert.equal(record.slug, '公示-A')
  assert.equal(publicModuleDetailHref('example', record, 'en'), '/sites/example/news/%E5%85%AC%E7%A4%BA-A?lang=en')
  for (const path of ['/news/%2f', '/news/%252F', '/news/inter/ior', '/news/dot?x', '/news/.', '/news/..',
    '/news/bad' + String.fromCharCode(0), '/news/bad' + String.fromCharCode(92)]) assert.equal(publicModulePath(path), null)
})

test('editorial and brand background photos require an active license for the current site', () => {
  const image = {
    site: 5, visibility: 'public', purpose: 'editorial', category: 'photo', mimeType: 'image/webp',
    source: '示例站点 5 自摄照片', license: '仅限站点 5 编辑配图和品牌浅色背景',
    authorized: true, revision: 1, expiresAt: null, fileDigest: 'b'.repeat(64),
  }
  assert.equal(editorialImage(image, '5'), true)
  const background = { ...image, brandBackground: 'light' }
  assert.equal(editorialImage(background, '5'), true)
  assert.equal(editorialImage({ ...background, site: null, category: 'brand' }, '5'), false)
  assert.equal(editorialImage({ ...background, category: 'brand' }, '5'), false)
  assert.equal(editorialImage({ ...background, site: null }, '5'), false)
  assert.equal(editorialImage(background, '7'), false)
  for (const invalid of [{ source: '' }, { license: '' }, { authorized: false }, { revision: 0 },
    { expiresAt: '2000-01-01T00:00:00.000Z' }, { fileDigest: undefined }]) {
    assert.equal(editorialImage({ ...background, ...invalid }, '5'), false)
  }
  assert.equal(editorialImage({ ...image, site: 7 }, '5'), false)
  assert.equal(editorialImage({ ...image, site: undefined }, '5'), false)
  assert.equal(editorialImage({ ...image, visibility: 'private' }, '5'), false)
  assert.equal(editorialImage({ ...image, purpose: 'business' }, '5'), false)
  assert.equal(editorialImage({ ...image, category: 'tds' }, '5'), false)
})
