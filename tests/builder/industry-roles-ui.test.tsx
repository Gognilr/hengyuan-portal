import assert from 'node:assert/strict'
import { test } from 'node:test'
import React from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { IndustryNotice, IndustryPage, IndustryProduct } from '../../src/components/site/roles'
import { QuoteLedger } from '../../src/components/site/QuoteLedger'
import { publicQuote, type PublicQuote } from '../../src/lib/trust/quotes'
import { projectApplications } from '../../src/lib/site/applications'
import { catalogueTerms, materialTerms } from '../../src/lib/site/catalogue-contract'
import { projectJournal } from '../../src/lib/site/journal'
import { materialGradeTable } from '../../src/lib/site/materials/grade-matrix'
import { projectNotice } from '../../src/lib/site/materials/procurement-notice'
import { memberTargets } from '../../src/lib/site/operation-lists'
import { projectServiceChannels } from '../../src/lib/site/service-channels'
import { projectTourStops } from '../../src/lib/site/tour-stops'

// Invented fixtures for the integrated, offline SSR suite. No Payload instance,
// outbound requests, customer approvals or browser/state assumptions.
const site = {
  id: 5, slug: 'example', siteStatus: 'active', _status: 'published', designVersion: 'v1',
  listed: true, directoryGroup: 'test', enabledModules: { products: true, bilingual: true },
}
const archive = { ...site, downloads: true, bilingual: true }
const first = {
  id: 10, site: 5, slug: 'journal/first', _status: 'published', featureKind: 'journalIssue',
  title: 'First edition', summary: 'Synthetic abstract', issueYear: 2026, issueNumber: 1,
  relatedDocuments: [30, 31],
}
const editions = [
  first,
  { ...first, id: 11, slug: 'journal/latest', title: 'Newest <sample>', issueNumber: 3 },
  { ...first, id: 12, slug: 'journal/hidden', title: 'Hidden issue', issueNumber: 2, _status: 'draft' },
  { ...first, id: 13, slug: 'journal/previous', title: 'Outside the filter', issueYear: 2025 },
]

test('G09: archive is year-scoped, readable without art; gaps are not invented issues', () => {
  const data = projectJournal(archive, 'en', { pages: editions, year: '2026' })
  const html = render(<IndustryPage lang="en" siteSlug={site.slug} path="journal" entry={{ kind: 'journal', data }} />)
  assert.match(html, /name="year"/)
  assert.match(html, /aria-current="page">2026<\/a>/)
  assert.match(html, /href="\/sites\/example\/journal\/latest\?lang=en&amp;year=2026"/)
  assert.match(html, /Newest &lt;sample&gt;.*First edition/)
  assert.match(html, /Issue 3/)
  assert.match(html, /Issue numbers may not be consecutive/)
  assert.doesNotMatch(html, /Hidden issue|Outside the filter|Issue 2|<img|<script|<h1|\/download/)
  const invalid = projectJournal(archive, 'zh', { pages: editions, year: ['2025', '2026'] })
  const empty = render(<IndustryPage lang="zh" siteSlug={site.slug} path="journal"
    entry={{ kind: 'journal', data: invalid }} />)
  assert.match(empty, /请选择有效年份。.*查看全部年份/)
  assert.doesNotMatch(empty, /<article|最新一期/)
})

test('G09: original links are localized and revocable; return points at the same issue and year', () => {
  const original = {
    id: 30, site: 5, title: 'Source PDF', category: 'journal', languageTag: 'en', file: 41, version: 'test',
    originalApproval: { mediaId: 41, revision: 'test', sha256: '1'.repeat(64), issuedAt: '2000-01-01T00:00:00Z' },
  }
  function detail(approved: boolean, path = first.slug, year = '2026') {
    const documents = [{ ...original, file: approved ? 41 : 51 },
      { ...original, id: 31, languageTag: 'zh', title: 'Wrong language' }]
    const data = projectJournal(archive, 'en', { pages: [first], documents })
    return render(<IndustryPage lang="en" siteSlug={site.slug} path={path} year={year}
      entry={{ kind: 'journal', data, issue: data.entries[0] }} />)
  }
  const approved = detail(true)
  assert.match(approved, /href="\/api\/documents\/30\/download\?site=example&amp;version=test&amp;lang=en".*Source PDF/)
  assert.match(approved, /href="\/sites\/example\/journal\?lang=en&amp;year=2026#issue-first"/)
  // The fragment identifies the stable issue slug, even when annual numbering is filled in later.
  const directory = render(<IndustryPage lang="en" siteSlug={site.slug} path="journal"
    entry={{ kind: 'journal', data: projectJournal(archive, 'en', { pages: editions, year: '2026' }) }} />)
  assert.equal(directory.match(/id="issue-first"/g)?.length, 1)
  assert.match(directory, /id="issue-first"[^>]*><a href="\/sites\/example\/journal\/first\?lang=en&amp;year=2026"/)
  assert.doesNotMatch(approved, /Wrong language|sha256|mediaId|<h1|Synthetic abstract/)
  assert.doesNotMatch(detail(false), /download|Source PDF/)
  assert.match(detail(false), /No approved file/)
  assert.doesNotMatch(detail(false, first.slug, '2025'), /year=2025/)
  assert.equal(detail(true, 'journal/not-this-issue'), '')
})

test('G06: neutral directory names, explicit destination languages, no speculative relationship', () => {
  const same = { ...site, id: 6, name: 'Site B', slug: 'other', enabledModules: { bilingual: false } }
  // A shared V1 directory is not a link grant, even for a listed peer.
  const ungranted = memberTargets(site, [
    site, same, { ...same, id: 7, slug: 'out-of-group', directoryGroup: 'private' },
    { ...same, id: 8, slug: 'not-listed', listed: false },
  ], 'en')
  assert.deepEqual(ungranted, [])
  assert.equal(render(<IndustryPage lang="en" siteSlug={site.slug} path="members"
    entry={{ kind: 'members', data: ungranted }} />), '')

  // Only the existing ungrouped legacy switcher can project links from sites alone.
  const source = { ...site, designVersion: 'legacy', directoryGroup: null }
  const peer = { ...same, designVersion: 'legacy', directoryGroup: null }
  const data = memberTargets(source, [
    source, peer, { ...peer, id: 7, slug: 'out-of-group', directoryGroup: 'private' },
    { ...peer, id: 8, slug: 'not-listed', listed: false }, { ...same, id: 9, slug: 'v1-peer', directoryGroup: null },
  ], 'en')
  assert.deepEqual(data.map(row => [row.id, row.href]), [[6, '/sites/other']])
  const html = render(<IndustryPage lang="en" siteSlug={site.slug} path="members" entry={{ kind: 'members', data }} />)
  assert.match(html, /Related websites/)
  assert.match(html, /href="\/sites\/other".*Site B.*中文/)
  assert.doesNotMatch(html, /out-of-group|not-listed|v1-peer|lang=en|Subsidiary/)
  assert.equal(render(<IndustryPage lang="en" siteSlug={site.slug} path="members"
    entry={{ kind: 'members', data: memberTargets(site, [], 'en') }} />), '')
})

test('G12/C12/R11: pending and withdrawn duties never borrow another destination', () => {
  const data = projectServiceChannels({
    id: 5, slug: site.slug, state: 'active', published: true, procurement: true, bilingual: true,
  }, 'zh', ['raw', 'supplies', 'complaint', 'tender'], {
    channels: [
      { siteId: 5, key: 'raw', locale: 'zh', state: 'verified', destination: { kind: 'page', pageId: 7 } },
      { siteId: 5, key: 'supplies', locale: 'zh', state: 'pending' },
      { siteId: 5, key: 'complaint', locale: 'zh', state: 'withdrawn' },
      { siteId: 5, key: 'tender', locale: 'zh', state: 'verified', destination: { kind: 'tender-list' } },
    ],
    pages: [{ id: 7, siteId: 5, locale: 'zh', path: 'materials', status: 'published' }],
  })
  const html = render(<IndustryPage lang="zh" siteSlug={site.slug} path="procurement"
    entry={{ kind: 'channels', data }} />)
  assert.match(html, /href="\/sites\/example\/materials".*原料采购/)
  assert.match(html, /id="supplies"[^>]*><div>.*物资采购.*办理渠道待核实/)
  assert.match(html, /href="\/sites\/example\/news\?tab=procurement"/)
  assert.equal(html.match(/href=/g)?.length, 2)
  assert.doesNotMatch(html, /投诉|inquir|tel:|mailto:|<form/)
})

const product = {
  id: 11, site: 5, _status: 'published', slug: 'material', name: 'Sample',
  supplyState: 'available', updatedAt: 'version-one',
}
const application = {
  id: 22, site: 5, _status: 'published', slug: 'applications/topic', title: 'A topic',
  relatedProducts: [product.id, 12], featureKind: 'application',
}
const grades = [{ gradeCode: 'A' }, { gradeCode: 'B', gradeTag: 'Variant B' }, { gradeCode: 'C' }]
const keyed = {
  productId: product.id, revision: 'version-one', grades,
  specMatrix: [
    { id: 'r1', valueMode: 'gradeEntries', indicator: 'Signal', method: 'Method Q', unit: '%',
      gradeEntries: [{ gradeCode: 'A', value: '0' }, { gradeCode: 'B', value: '≤ 1' }] },
    { id: 'r2', valueMode: 'gradeEntries', indicator: 'Delta', method: 'Method B', unit: 'mm',
      gradeEntries: [{ gradeCode: 'B', value: '4–6' }] },
    { id: 'r3', valueMode: 'gradeEntries', indicator: 'Equal', method: null, unit: null,
      gradeEntries: [{ gradeCode: 'B', value: '8' }, { gradeCode: 'A', value: '8' }] },
  ],
}
function material(codes: string[], lang: 'en' | 'zh' = 'en', codeLabel?: string) {
  const graph = projectApplications({ site, locale: lang, pages: [], products: [product] })
  const table = materialGradeTable(keyed, codes)
  return render(<IndustryProduct lang={lang} codeLabel={codeLabel} product={graph.products[0]} grades={grades} table={table}
    filters={{ q: 'signal', category: 'demo', page: '2', use: 'test', app: 'stable', grade: codes,
      previewToken: 'never-emit', unknown: 'unapproved' }} />)
}

test('C05: compare by code after reordering, distinguish incomplete rows from text differences', () => {
  const html = material(['B', 'A'])
  assert.match(html, /data-comparison="2"/)
  assert.match(html, /<td>≤ 1<\/td><td>0<\/td>/)
  assert.match(html, /<td>4–6<\/td><td>Not provided<\/td>/)
  assert.match(html, /Different values: 1 · Incomplete rows: 1/)
  assert.match(html, /Different: Signal · % · Method Q/)
  assert.match(html, /Incomplete: Delta · mm · Method B/)
  assert.match(html, /href="#grade-column-1">B · Variant B/)
  assert.match(html, /href="#grade-column-2">A/)
  assert.equal(html.match(/<select[^>]*name="grade"/g)?.length, 2)
  for (const name of ['lang', 'q', 'category', 'use', 'app', 'page']) assert.ok(html.includes('name="' + name + '"'))
  assert.match(html, /href="\/sites\/example\/products\/material\?lang=en&amp;q=signal&amp;category=demo&amp;use=test&amp;app=stable&amp;page=2#material-grades"/)
  assert.doesNotMatch(html, /never-emit|unapproved|previewToken|<script|<h1/)
})

test('C05: do not invent a second grade, echo bad values, or interpret a legacy position as a code', () => {
  const legacy = materialGradeTable({
    ...keyed, specMatrix: [{ id: 'r1', indicator: 'Signal', gradeValues: [{ value: 'sensitive-placeholder' }] }],
  }, ['A'])
  for (const [lang, preset, term] of [
    ['zh', undefined, '规格'], ['en', undefined, 'Specification'],
    ['zh', materialTerms, '牌号'], ['en', materialTerms, 'Grade'],
  ] as const) {
    const en = lang === 'en'
    const copy = catalogueTerms({ catalogTerms: preset }, lang)
    assert.equal(copy.code, term)
    // Exercise the component default independently of the configured label.
    const codeLabel = preset ? copy.code : undefined
    const pair = material(['B', 'A'], lang, codeLabel)
    assert.ok(pair.includes('<h2 id="hyr-spec-title">' + (en ? 'Compare · ' + term : term + '对照') + '</h2>'))
    assert.match(pair, /<td>≤ 1<\/td><td>0<\/td>/)
    assert.ok(pair.includes('<td>4–6</td><td>' + (en ? 'Not provided' : '未提供') + '</td>'))
    const warning = en ? 'Select up to two distinct, published options.'
      : '请选择已发布的' + term + '，最多两种，不能重复。'
    for (const codes of [['A', 'A'], ['A', 'not-a-grade'], ['A', 'A', 'not-a-grade']]) {
      const one = material(codes, lang, codeLabel)
      assert.match(one, /data-comparison="1"/)
      assert.ok(one.includes('aria-label="' + (en ? 'Select · ' : '选择') + term + '"'))
      assert.ok(one.includes('<p role="status">' + warning + '</p>'))
      assert.doesNotMatch(one, /not-a-grade|grade-column-|Incomplete rows|缺值|never-emit|unapproved|previewToken/)
    }
    const rejected = material(['not-a-grade'], lang, codeLabel)
    assert.ok(rejected.includes('<p role="status">' + warning + '</p>'))
    assert.doesNotMatch(rejected, /<table|not-a-grade|grade-column-|never-emit|unapproved|previewToken/)
    const graph = projectApplications({ site, locale: lang, pages: [], products: [product] })
    const waiting = render(<IndustryProduct lang={lang} codeLabel={codeLabel} table={legacy} product={graph.products[0]} />)
    const pending = en ? 'The column mapping is awaiting review. Any legacy values keep their original order.'
      : '按' + term + '编码的指标对照待核实。旧表如有数据，仍按原顺序展示。'
    assert.ok(waiting.includes('role="status">' + pending + '</p>'))
    assert.doesNotMatch(waiting, /sensitive-placeholder|<table|<form/)
  }
})

test('C08/C14: precise deadlines and paired results; unpublishing breaks only the link', () => {
  const scope = { siteId: 5, siteSlug: site.slug, locale: 'zh', procurementEnabled: true } as const
  const origin = {
    id: 100, site: 5, slug: 'origin', title: '示例招标', _status: 'published', category: 'procurement',
    noticeCode: 'TEST-1', deadline: '2026-12-01T08:00:00+08:00', procurementStage: 'bidding', relatedPost: 101,
  }
  const award = {
    ...origin, id: 101, slug: 'award', title: '示例结果', procurementStage: 'awarded', relatedPost: 100, deadline: '',
  }
  const result = render(<IndustryNotice lang="zh" notice={projectNotice(scope, origin, award)} />)
  assert.match(result, /TEST-1.*2026-12-01 08:00:00\+08:00/)
  assert.match(result, /href="\/sites\/example\/news\/award".*结果公示：示例结果/)
  const back = render(<IndustryNotice lang="zh" notice={projectNotice(scope, award, origin)} />)
  assert.match(back, /未提供.*原招标公告：示例招标/)
  const withdrawn = render(<IndustryNotice lang="zh" notice={projectNotice(scope, origin, { ...award, _status: 'draft' })} />)
  assert.match(withdrawn, /TEST-1/)
  assert.doesNotMatch(withdrawn, /href=|示例结果/)
  const disclosure = render(<IndustryNotice lang="zh" notice={projectNotice(scope,
    { ...origin, category: 'disclosure', procurementStage: 'compliance', deadline: 'unapproved' }, award)} />)
  assert.match(disclosure, /公示信息.*待核实/)
  assert.doesNotMatch(disclosure, /招采信息|href=|示例结果|unapproved/)
})

test('R05–R08: both links require the same visible relation, and supply claims require separate approval', () => {
  const graph = projectApplications({ site, locale: 'en', pages: [application],
    products: [product, { ...product, id: 12, site: 6, slug: 'foreign' }] })
  const data = graph.applications[0]
  const app = render(<IndustryPage lang="en" siteSlug={site.slug} path={application.slug}
    entry={{ kind: 'application', data }} />)
  assert.match(app, /href="\/sites\/example\/products\/material\?lang=en".*Availability unverified/)
  assert.doesNotMatch(app, /verified\)|foreign|<form|<img/)
  const table = materialGradeTable({ productId: product.id, revision: 'version-one' }, [])
  const reverse = render(<IndustryProduct lang="en" product={graph.products[0]} table={table} />)
  assert.match(reverse, /href="\/sites\/example\/applications\/topic\?lang=en".*A topic/)
  assert.doesNotMatch(reverse, /<table|<form|<img/)
  const removed = projectApplications({ site, locale: 'en', pages: [application], products: [] })
  assert.equal(render(<IndustryPage lang="en" siteSlug={site.slug} path={application.slug}
    entry={{ kind: 'application', data: removed.applications[0] }} />), '')
  assert.equal(render(<IndustryPage lang="zh" siteSlug={site.slug} path={application.slug}
    entry={{ kind: 'application', data }} />), '')
})

test('R18: every fragment and section label resolves exactly once, including title-like point keys', () => {
  const data = projectTourStops({
    site, page: { id: 8, slug: 'tour', _status: 'published', site: 5 }, locale: 'en',
    stops: [
      { key: 'a-title', order: 2, title: 'Second', body: 'Second <example>' },
      { key: 'a', order: 1, title: 'First', body: 'First stop' },
      { key: 'b', order: 3, title: 'Third', body: 'Final stop' },
    ],
  })
  assert.ok(data)
  const html = render(<IndustryPage lang="en" siteSlug={site.slug} path="tour" entry={{ kind: 'tour', data }} />)
  assert.match(html, /#tour-stop-a".*#tour-stop-a-title".*#tour-stop-b"/)
  assert.match(html, /First stop.*Second &lt;example&gt;.*Final stop/)
  assert.match(html, /href="\/sites\/example\?lang=en"/)
  assert.equal(html.match(/href="#tour-index"/g)?.length, 3)
  assert.equal(html.match(/>Previous: |<\/span>Previous: /g)?.length, 2)
  assert.equal(html.match(/>Next: /g)?.length, 2)
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1])
  assert.equal(ids.length, new Set(ids).size)
  for (const match of html.matchAll(/(?:href="#|aria-labelledby=")([^"]+)"/g)) {
    assert.ok(ids.includes(match[1]), 'missing target ' + match[1])
  }
  assert.doesNotMatch(html, /<(?:script|img|video|iframe|canvas|object)\b|https?:\/\//)
  assert.equal(render(<IndustryPage lang="en" siteSlug="other" path="tour" entry={{ kind: 'tour', data }} />), '')
})

test('R09: both quote fragments resolve; no approved quote never becomes an amount or trend', () => {
  const now = Date.now()
  const day = 86_400_000
  const product = { id: 11, site: 5, name: 'Carbon', updatedAt: new Date(now - 3 * day).toISOString(),
    _status: 'published', entryKind: 'product', forms: [], grades: [] }
  const quote: PublicQuote = {
    id: 91, site: 5, product: 11, productRevision: product.updatedAt, formKey: '',
    gradeCode: 'G-1', gradeName: 'Grade 1', price: 9876, currency: 'USD', unitCode: 't',
    quoteKind: 'List', taxBasis: 'Tax included', deliveryPlace: 'Port A', deliveryTerm: 'FOB',
    publicationState: 'approved', historyPublic: false, archived: false, sourceRef: 'PUB-91',
    quotedAt: new Date(now - day).toISOString(), validUntil: new Date(now + day).toISOString(),
  }
  const approved = publicQuote(quote, product, 5, now)
  assert.ok(approved)
  const rejectedQuote = { ...quote, gradeName: 'Never render this quote' }
  const pending = publicQuote({ ...rejectedQuote, publicationState: 'pending' }, product, 5, now)
  assert.equal(pending, undefined)
  const hidden: PublicQuote[] = [
    { ...rejectedQuote, id: 92, site: 6 },
    { ...rejectedQuote, id: 93, validUntil: new Date(now).toISOString() },
    { ...rejectedQuote, id: 94, archived: true },
    { ...rejectedQuote, id: 95, sourceRef: 'synthetic-quote' },
    { ...rejectedQuote, id: 96, gradeCode: 'example' },
  ]
  for (const lang of ['zh', 'en'] as const) {
    for (const standalone of [false, true]) {
      const ledger = (active: PublicQuote[]) => render(<QuoteLedger prices={{ active, archived: [] }}
        siteId={5} lang={lang} primary="#174855" canInquire={false} standalone={standalone} />)
      for (const row of [pending, ...hidden]) {
        const html = ledger(row ? [row] : [])
        assert.equal(html.match(/id="pricing"/g)?.length, 1)
        assert.equal(html.match(/id="prices"/g)?.length, 1)
        assert.match(html, /aria-labelledby="prices"/)
        assert.match(html, lang === 'en' ? /No current prices have been approved/ : /暂无当期核准报价/)
        assert.doesNotMatch(html, /Never render|9876|9,876|PUB-91|synthetic-quote|<table|<details|<svg/)
      }
      const single = ledger([approved])
      assert.match(single, /USD 9,876\.00 \/ t/)
      assert.match(single, /PUB-91/)
      assert.match(single, lang === 'en' ? /Insufficient comparable approved quotes/ : /暂无足够的同口径核准历史报价/)
      assert.doesNotMatch(single, /<table|<details|<svg/)
    }
  }
})
