import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { issuePreview, permitsPreview } from '../../src/access/preview'
import { compileLayout, compileNavigation, compilePage, compileSite, paragraphs } from '../../src/lib/builder/compile'
import { CommandError, fields, signature } from '../../src/lib/builder/command-utils'
import { parseSitePlan } from '../../src/lib/builder/site-plan-contract'
import { readBuilderEnvelope, PlanFormatError } from '../../src/lib/builder/site-plan-input'
import { canWriteSite } from '../../src/lib/site/context'
import { editableLayout, editableText } from '../../src/lib/builder/reader'
import { chineseRestore, matchesChineseRestore } from '../../src/lib/builder/chinese-restore'
import { editorialImage } from '../../src/lib/builder/editorial-image'
import { siteImageCandidate } from '../../src/lib/builder/media-picker'
import { builderSessionScope, sessionMatches } from '../../src/lib/builder/session'
import { sameRevisions, publicationScope } from '../../src/lib/builder/publication'

// Pure guard cases for the final unified run. None of these are SQLite rollback,
// anonymous visitor, actual signed browser or multi-session acceptance receipts.
const fixture = readFileSync(new URL('../../docs/v2/plan/data/site-plan.example.json', import.meta.url))
function source() {
  const parsed = parseSitePlan(fixture)
  assert.ok(parsed.ok)
  return parsed.plan
}
test('E4: the existing SitePlan compiles to a non-public native graph using resolved IDs', () => {
  const plan = source()
  const site = compileSite(plan)
  assert.equal(site._status, 'draft')
  assert.equal(site.siteStatus, 'staging')
  assert.equal(site.logoMonogram, plan.site.shortName)
  assert.equal(site.listed, false)
  assert.equal(Object.keys(site.enabledModules).length, 15)
  assert.ok(Object.values(site.enabledModules).every(value => value === false))
  const ids = new Map([['home', 41], ['work', 42], ['contact', 43]])
  const nav = compileNavigation(plan, ids)
  assert.deepEqual(nav.map(n => n.pageId), [41,42,43])
  assert.deepEqual(nav.map(n => n.href), ['/','/work','/contact'])
  assert.throws(() => compileNavigation(plan, new Map()))
  for (const page of plan.pages) {
    const doc = compilePage(8, page)
    assert.equal(doc.site, 8)
    assert.equal(doc.isHome, page.role === 'home')
    assert.equal(doc._status, 'draft')
    // Payload assigns row identities to both blocks and manual entries on save.
    const compiled = compileLayout(page, ids, new Map())
    const saved = compiled.map(block => {
      const id = page.key + '-' + block.blockKey
      if ('items' in block && block.items) {
        return { ...block, id, items: block.items.map((item, i) => ({ ...item, id: id + '-item-' + i })) }
      }
      return { ...block, id }
    })
    assert.ok(editableLayout(saved))
    if (compiled.length) assert.equal(editableLayout(compiled), undefined)
  }
})

test('E4: raw envelope preserves duplicate-name checks and allows the deepest v1 list', () => {
  const input = Buffer.from(JSON.stringify({ requestId: 'sample01', plan: source() }))
  assert.deepEqual(readBuilderEnvelope(input), JSON.parse(input.toString()))
  assert.throws(() => readBuilderEnvelope(Buffer.from('{"plan":{"name":"A","name":"B"}}')), PlanFormatError)
  assert.throws(() => fields({ baseRevision: 1, _status: 'published' }, ['baseRevision']), CommandError)
})

test('E4: request signatures bind method target and values, but not object order or request key', () => {
  const a = { requestId: 'request01', changes: { title: '项目', layout: [1, 2] }, baseRevision: 1 }
  const b = { baseRevision: 1, changes: { layout: [1,2], title: '项目' }, requestId: 'request02' }
  assert.equal(signature('pages/42/draft', a), signature('pages/42/draft', b))
  assert.notEqual(signature('pages/42/draft', a), signature('pages/43/draft', b))
  assert.notEqual(signature('pages/42/draft', a), signature('pages/42/draft', { ...b, baseRevision: 2 }))
  assert.notEqual(signature('pages/42/draft', a), signature('pages/42/draft',
    { ...b, changes: { ...b.changes, layout: [2,1] } }))
})

test('E4: only a lossless native text projection is editable', () => {
  const sample = '项目介绍\n\n<b>纯文本</b>'
  const rich = paragraphs(sample)
  assert.equal(editableText(rich), sample)
  rich.root.children[0].children[0].format = 1
  assert.equal(editableText(rich), undefined)
  assert.equal(editableLayout([{ blockKey: 'old', blockType: 'heroSlider' }]), undefined)
})

test('E4: page authority excludes a whole site and is re-evaluated after unbinding', () => {
  const user = { id: 7, role: 'site_editor', sites: [8] }
  assert.equal(canWriteSite(user, 8, 'page'), true)
  assert.equal(canWriteSite(user, 8, 'site'), false)
  assert.equal(canWriteSite(user, 9, 'page'), false)
  assert.equal(canWriteSite({ ...user, sites: [] }, 8, 'page'), false)
})

test('E4: a partial or stale vector never matches; extra publish targets are not accepted', () => {
  const expected = { 'site/8': 2, 'page/42': 6 }
  assert.equal(sameRevisions(expected, { 'page/42': 6, 'site/8': 2 }), true)
  assert.equal(sameRevisions(expected, { 'site/8': 2 }), false)
  assert.equal(sameRevisions(expected, { ...expected, 'page/42': 5 }), false)
  assert.equal(sameRevisions(expected, { ...expected, 'page/43': 1 }), false)
  const req = { scope: 'page', targets: [{ kind: 'page', id: '42' }], locales: ['zh'] }
  assert.equal(publicationScope(req, '8').scope, 'page')
  assert.throws(() => publicationScope({ ...req, targets: [...req.targets,{ kind:'site', id:'8' }] }, '8'), CommandError)
  assert.throws(() => publicationScope({ ...req, scope: 'appearance' }, '8'), CommandError)
  assert.throws(() => publicationScope({ ...req, scope: 'directory', targets: [{ kind:'site', id:'8' }] }, '8'), CommandError)
  assert.throws(() => publicationScope({ ...req, locales: ['zh','zh'] }, '8'), CommandError)
})

test('E4: signed preview ties actor, site, path, locale, expiry and live membership', () => {
  const target = { site: 'sample', page: 'work', lang: 'zh' }
  const actor = { id: 7, role: 'site_editor', sites: [8], _sid: 'fixture-session' }
  const token = issuePreview('fixture-only', actor, target, 1000, 8, 42)
  assert.ok(token)
  const allowed = (u = actor, t = target, now = 1001) => permitsPreview('fixture-only', u, token, t, 8, now, 42)
  assert.equal(allowed(), true)
  assert.equal(allowed({ ...actor, id: 8 }), false)
  assert.equal(allowed({ ...actor, _sid: 'other-session' }), false)
  assert.equal(allowed({ ...actor, sites: [] }), false)
  assert.equal(permitsPreview('fixture-only', actor, token, target, 9, 1001, 42), false)
  assert.equal(permitsPreview('fixture-only', actor, token, target, 8, 1001, 43), false)
  for (const patch of [{ site: 'other' },{ page:'home' },{ lang:'en' }]) {
    assert.equal(allowed(actor, { ...target, ...patch }), false)
  }
  assert.equal(allowed(actor, target, 301000), false)
})

test('E4: a stale editor cannot adopt a second same-site login, old grants or a new session', () => {
  const actor = { id: 7, role: 'site_editor', sites: [8,9] }
  const session = builderSessionScope('fixture-only', actor, 'original')
  assert.equal(sessionMatches(session, null, true), true)
  assert.equal(sessionMatches(session, null, false), false)
  assert.equal(sessionMatches(session, session, false), true)
  assert.equal(sessionMatches(session, 'X'.repeat(43), true), false)
  assert.equal(builderSessionScope('fixture-only', { ...actor, sites: [9,8] }, 'original'), session)
  for (const user of [{ ...actor, id: 8 }, { ...actor, role: 'site_admin' }, { ...actor, sites: [8] }]) {
    assert.equal(sessionMatches(builderSessionScope('fixture-only', user, 'original'), session, false), false)
  }
  assert.equal(sessionMatches(builderSessionScope('fixture-only', actor, 'second'), session, false), false)
})

test('E4: editorial references cannot use attachments, foreign assets or unknown ownership', () => {
  const photo = {
    site: 6, visibility: 'public', purpose: 'editorial', category: 'photo', mimeType: 'image/jpeg',
    source: '虚构站点样图', license: '虚构站点编辑授权', authorized: true, revision: 1,
    expiresAt: null, fileDigest: 'a'.repeat(64),
  }
  assert.ok(editorialImage(photo, '6'))
  assert.equal(editorialImage(photo), false)
  for (const diff of [{ site: 7 }, { site: undefined }, { visibility: 'private' }, { category: 'tds' },
    { category: 'notice' }, { purpose: 'career' }, { mimeType: 'application/pdf' }, { category: undefined },
    { site: null }, { category: 'brand' }, { source: '' }, { license: '' }, { authorized: false },
    { revision: 0 }, { fileDigest: undefined }, { expiresAt: '2000-01-01T00:00:00.000Z' }]) {
    assert.equal(editorialImage({ ...photo, ...diff }, '6'), false)
  }
  const background = {
    ...photo, id: 62, filename: 'fixture-background.jpg', filesize: 1024, alt: '示例厂区背景',
    source: '示例站点 6 自摄厂区照片', license: '限站点 6 编辑配图及品牌浅色背景使用', brandBackground: 'light',
  }
  assert.ok(editorialImage(background, '6'))
  const choice = siteImageCandidate(background, '6', 'zh')?.choice
  assert.ok(choice)
  assert.deepEqual(choice.owner, { kind: 'site', siteId: '6' })
  assert.equal(choice.usage, 'editorial')
  assert.equal(choice.brandBackground, 'light')
  assert.equal(choice.source, background.source)
  assert.equal(choice.license, background.license)

  const logo = { ...background, category: 'brand', license: '仅限品牌标志使用' }
  const globalLogo = { ...logo, site: null }
  assert.equal(editorialImage(globalLogo), false)
  for (const denied of [globalLogo, logo, { ...logo, site: 7 }, { ...background, site: 7 },
    { ...background, authorized: false }, { ...background, license: '' }]) {
    assert.equal(editorialImage(denied, '6'), false)
    assert.equal(siteImageCandidate(denied, '6', 'zh'), undefined)
  }
})

test('E4: only exact Chinese text changes survive bilingual page restoration and readback', () => {
  const current = { id: 44, site: 2, slug: 'newsroom', title: { zh: '新标题', en: 'News' },
    layout: [{ id: 'a', blockKey: 'intro', hidden: false }],
    seo: { metaTitle: { zh: '新的搜索标题', en: 'News' }, ogImage: 28 }, _status: 'published' }
  const historical = { ...current, title: { zh: '原标题', en: 'News' },
    seo: { metaTitle: { zh: '旧的搜索标题', en: 'News' }, ogImage: 28 } }
  const patch = chineseRestore(current, historical)
  assert.ok(patch)
  assert.deepEqual(patch.changes, { title: '原标题', seo: { metaTitle: '旧的搜索标题' } })
  assert.equal(current.title.zh, '新标题')
  assert.equal(matchesChineseRestore(historical, patch.expected), false)
  assert.ok(matchesChineseRestore({ ...historical, _status: 'draft' }, patch.expected))
  for (const diff of [{ site: 3 }, { title: { zh: '原标题' } }, { title: { zh: '原标题', en: 'Other' } },
    { layout: [{ ...current.layout[0], id: 'b' }] }, { seo: { ...historical.seo, ogImage: 29 } },
    { slug: 'temp' }, { unknownField: true }]) {
    assert.equal(chineseRestore(current, { ...historical, ...diff }), undefined)
    assert.equal(matchesChineseRestore({ ...historical, ...diff, _status: 'draft' }, patch.expected), false)
  }
})

import './directory/release'
