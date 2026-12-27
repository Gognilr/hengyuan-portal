import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findIssueConflict, projectJournal } from '../../src/lib/site/journal'
import { projectServiceChannels, type Channel } from '../../src/lib/site/service-channels'

const site = { id: 1, slug: 'sample-group', siteStatus: 'active', _status: 'published', downloads: true, bilingual: true }
const sample = { site: site.id, id: 100, slug: 'journal/issue-1', featureKind: 'journalIssue', _status: 'published',
  issueYear: 2025, issueNumber: 1, title: '隔离样刊', summary: '合成文字，非企业资料。', coverMedia: 9,
  relatedDocuments: [7, { id: 8 }, 8] }
const doc = { id: 7, site: 1, category: 'journal', languageTag: 'zh', title: '核准的测试版',
  docCode: 'TEST-JOURNAL', version: 'fixture-01', revision: 2, summary: '合成期刊摘要', applicability: [],
  publicationState: 'approved', accessMode: 'download', publishedAt: '2000-01-02T00:00:00.000Z',
  issuedAt: '2000-01-01T00:00:00.000Z', sourceRef: 'private-journal-source', license: 'private-journal-license',
  file: { id: 40, url: '/private/file' }, fileDigest: 'a'.repeat(64),
  originalApproval: { mediaId: 40, revision: 'fixture-01', issuedAt: '2000-01-01T00:00:00.000Z', sha256: 'a'.repeat(64) } }
const cover = { id: 9, site: 1, filename: '合成封面.png', mimeType: 'image/png',
  category: 'photo', source: 'private-image-source', license: 'private-image-license',
  authorized: true, expiresAt: null, revision: 1, fileDigest: 'b'.repeat(64),
  alt: '仅用于验收', visibility: 'public', purpose: 'editorial', url: 'https://unknown.example.invalid/file' }
const input = { pages: [sample], documents: [doc], media: [cover] }

test('E7 T07-2 preflight includes drafts, allows other sites and excludes only exact self', () => {
  const proposed = { siteId: 1, year: 2025, number: 1 }
  assert.deepEqual(findIssueConflict(proposed, [{ ...sample, _status: 'draft' }]), { valid: true, conflict: true })
  assert.deepEqual(findIssueConflict(proposed, [{ ...sample, site: 2 }]), { valid: true, conflict: false })
  assert.deepEqual(findIssueConflict({ ...proposed, currentPageId: '100' }, [sample]), { valid: true, conflict: false })
  assert.deepEqual(findIssueConflict({ ...proposed, number: 0 }, [sample]), { valid: false, conflict: false })
  assert.deepEqual(findIssueConflict({ ...proposed, currentPageId: '01' }, [sample]), { valid: false, conflict: false })
})

test('E7 T07-3 public archive sorts by year and issue, and never chooses an ambiguous row', () => {
  const next = { ...sample, id: 101, slug: 'journal/issue-2', issueNumber: 2 }
  const earlier = { ...sample, id: 102, slug: 'journal/earlier', issueYear: 2024 }
  const hidden = { ...sample, id: 103, slug: 'journal/later', issueYear: 2026, _status: 'draft' }
  const foreign = { ...sample, id: 104, slug: 'journal/foreign', issueYear: 2029, site: 2 }
  const rows = { ...input, pages: [sample, earlier, next, hidden, foreign] }
  assert.deepEqual(projectJournal(site, 'zh', rows).years, [2025, 2024])
  assert.deepEqual(projectJournal(site, 'zh', rows).entries.map(r => [r.year, r.number]),
    [[2025, 2], [2025, 1], [2024, 1]])
  assert.deepEqual(projectJournal(site, 'zh', { ...rows, year: '2024' }).entries.map(r => r.title), [sample.title])
  assert.equal(projectJournal(site, 'zh', { ...rows, year: ['2025', '2024'] }).entries.length, 0)
  assert.deepEqual(projectJournal(site, 'zh', { pages: [sample, { ...sample, id: 108,
    slug: 'journal/duplicate' }] }).entries, [])
  assert.deepEqual(projectJournal(site, 'zh', { pages: [sample, { ...sample, id: 108, issueNumber: 2 }] }).entries, [])
  assert.deepEqual(projectJournal({ ...site, siteStatus: 'paused' }, 'zh', rows).entries, [])
  assert.deepEqual(projectJournal({ ...site, bilingual: false }, 'en', rows).entries, [])
  assert.deepEqual(projectJournal(site, 'zh', { pages: [{ ...sample, slug: 'journal/../admin' }] }).entries, [])
})

test('E7 T07-3 same-site display art and original approval project without private material', () => {
  const row = projectJournal(site, 'zh', input).entries[0]
  assert.deepEqual(row.cover, { src: '/api/media/file/' + encodeURIComponent(cover.filename), alt: cover.alt })
  assert.deepEqual(row.originals, [{ title: doc.title, language: 'zh',
    href: '/api/documents/7/download?site=sample-group&version=fixture-01&lang=zh' }])
  assert.doesNotMatch(JSON.stringify(row), /(?:private|mediaId|sha256|fileDigest|sourceRef|license|unknown\.example|[ab]{64})/i)
  const english = { ...doc, languageTag: 'zh-en' }
  assert.deepEqual(projectJournal(site, 'en', { ...input, documents: [english] }).entries[0].originals,
    [{ title: doc.title, language: 'zh-en',
      href: '/api/documents/7/download?site=sample-group&version=fixture-01&lang=en' }])
  for (const invalid of [{ ...doc, file: 41 }, { ...doc, site: 2 }, { ...doc, _status: 'draft' },
    { ...doc, originalApproval: undefined }, { ...doc, originalApproval: { ...doc.originalApproval, revision: 1 } }]) {
    const view = projectJournal(site, 'zh', { ...input, documents: [invalid], media: [] }).entries[0]
    assert.equal(view.summary, sample.summary)
    assert.equal(view.cover, null)
    assert.deepEqual(view.originals, [])
  }
  assert.deepEqual(projectJournal(site, 'en', input).entries[0].originals, [])
  assert.deepEqual(projectJournal({ ...site, downloads: false }, 'zh', input).entries[0].originals, [])
  assert.equal(projectJournal(site, 'zh', { ...input, media: [{ ...cover, site: 2 }] }).entries[0].cover, null)
  assert.equal(projectJournal(site, 'zh', { ...input, media: [{ ...cover, visibility: 'private' }] }).entries[0].cover, null)
})

test('E7 T07-4 channel targets require the exact verified purpose; unknown does not fall back', () => {
  const root = { id: 1, slug: site.slug, state: 'active', published: true, procurement: true, bilingual: true } as const
  const channels: Channel[] = [
    { key: 'raw', siteId: 1, locale: 'zh', state: 'verified', destination: { kind: 'page', pageId: 3, anchor: 'materials' } },
    { key: 'supplies', siteId: 1, locale: 'zh', state: 'pending' },
    { key: 'product', siteId: 2, locale: 'zh', state: 'verified', destination: { kind: 'page', pageId: 3 } },
    { key: 'complaint', siteId: 1, locale: 'zh', state: 'withdrawn' },
    { key: 'tender', siteId: 1, locale: 'zh', state: 'verified', destination: { kind: 'tender-list' } },
    { key: 'cooperation', siteId: 1, locale: 'zh', state: 'verified', destination: { kind: 'approved-external', approvalId: 'official-1' } },
  ]
  const pages = [{ id: 3, siteId: 1, path: 'services', locale: 'zh', status: 'published', anchors: ['materials'] }] as const
  const approvals = [{ id: 'official-1', siteId: 1, locale: 'zh', key: 'cooperation',
    href: 'https://sample.example.invalid/landing', status: 'approved' }] as const
  const expected = [
    ['raw', '/sites/sample-group/services#materials'], ['supplies', null], ['product', null],
    ['tender', '/sites/sample-group/news?tab=procurement'], ['cooperation', 'https://sample.example.invalid/landing'],
  ]
  const keys = ['raw','supplies','product','complaint','tender','cooperation'] as const
  assert.deepEqual(projectServiceChannels(root, 'zh', keys, { channels, pages, external: approvals })
    .map(row => [row.key, row.href]), expected)
  assert.deepEqual(projectServiceChannels(root, 'zh', ['raw'], { channels, pages: [{ ...pages[0], status: 'draft' }] })[0].href, null)
  assert.deepEqual(projectServiceChannels(root, 'zh', ['raw'], { channels: [...channels, channels[0]], pages })[0].href, null)
  assert.deepEqual(projectServiceChannels({ ...root, procurement: false }, 'zh', ['raw','tender'], { channels, pages }), [])
  assert.deepEqual(projectServiceChannels(root, 'zh', ['cooperation'], {
    channels, external: [{ ...approvals[0], href: 'https://sample.example.invalid/?secret=ref' }],
  })[0].href, null)
  assert.deepEqual(projectServiceChannels(root, 'zh', ['cooperation'], {
    channels, external: [{ ...approvals[0], status: 'revoked' }],
  })[0].href, null)
})
