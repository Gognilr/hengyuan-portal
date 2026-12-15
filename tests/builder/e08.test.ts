import assert from 'node:assert/strict'
import { test } from 'node:test'
import { convertLegacySpec, materialGradeTable, type LegacyMatrixProof, type RawMatrix } from '../../src/lib/site/materials/grade-matrix'
import { projectApplicationSelection } from '../../src/lib/site/materials/application-selection'
import { projectNotice, type NoticeRead } from '../../src/lib/site/materials/procurement-notice'

const gradeCodes = ['PC-1', 'PC-2', 'PC-3', 'PC-4']
const row = {
  id: 'spec-1', indicator: '首项指标', unit: '10⁻⁶/℃', method: 'GB/T 1234',
  gradeValues: [{ value: '0' }, null, { value: ' ≤ 0.4 – 0.6 ' }],
}
const matrix: RawMatrix = {
  productId: 18, revision: 'verified-version-21', grades: gradeCodes.map(gradeCode => ({ gradeCode })),
  specMatrix: [row],
}
const proof: LegacyMatrixProof = {
  productId: 18, revision: 'verified-version-21', savedGradeCodes: gradeCodes,
  rows: [{ id: row.id, gradeValues: structuredClone(row.gradeValues) }],
}

test('T08-2 converts only verified saved order, leaving missing columns empty and original text intact', () => {
  const old = structuredClone(matrix)
  const result = convertLegacySpec(matrix, proof)
  assert.equal(result.ok, true)
  assert.ok(result.ok)
  assert.deepEqual(result.rows, [{
    id: row.id, indicator: row.indicator, unit: row.unit, method: row.method, valueMode: 'gradeEntries',
    gradeEntries: [{ gradeCode: 'PC-1', value: '0' }, { gradeCode: 'PC-3', value: ' ≤ 0.4 – 0.6 ' }],
  }])
  assert.deepEqual(matrix, old)
  const reordered = { ...matrix, grades: [...matrix.grades!].reverse(), specMatrix: result.rows }
  const view = materialGradeTable(reordered, ['bogus', 'PC-3', 'PC-3', 'PC-1', 'PC-4'])
  assert.equal(view.state, 'ready')
  assert.ok(view.state === 'ready')
  assert.deepEqual(view.columns.map(c => c.gradeCode), ['PC-3', 'PC-1'])
  assert.deepEqual(view.rows[0].cells, [
    { gradeCode: 'PC-3', state: 'provided', value: ' ≤ 0.4 – 0.6 ' },
    { gradeCode: 'PC-1', state: 'provided', value: '0' },
  ])
  const omissions = materialGradeTable(reordered, ['PC-4', 'PC-2'])
  assert.ok(omissions.state === 'ready')
  assert.deepEqual(omissions.rows[0].cells, [
    { gradeCode: 'PC-4', state: 'not-provided' },
    { gradeCode: 'PC-2', state: 'not-provided' },
  ])
})

test('T08-2 legacy proof is object/version/row-specific; no automatic guessing, and no prefix commit', () => {
  assert.equal(materialGradeTable(matrix, []).state, 'needs-review')
  for (const changed of [
    { ...proof, productId: 19 }, { ...proof, revision: 'different' },
    { ...proof, savedGradeCodes: ['PC-1','PC-2','PC-3','PC-9'] },
    { ...proof, rows: [{ ...proof.rows[0], id: 'different' }] },
    { ...proof, rows: [{ ...proof.rows[0], gradeValues: [{ value: '0' }, { value: '≤' }] }] },
    { ...proof, rows: [...proof.rows, ...proof.rows] },
  ]) assert.equal(convertLegacySpec(matrix, changed).ok, false)
  assert.equal(convertLegacySpec({ ...matrix, specMatrix: [row, { ...row, id: 'unknown-row' }] }, proof).ok, false)
  const reordered = { ...matrix, grades: [...matrix.grades!].reverse() }
  assert.deepEqual(convertLegacySpec(reordered, proof).ok && materialGradeTable(reordered, ['PC-1'], proof).state, 'ready')
})

test('T08-2 rejects ambiguous/extra cells and never falls back to the old values of an explicit new row', () => {
  for (const bad of [
    [{ gradeCode: 'PC-1', value: '0' }, { gradeCode: 'PC-1', value: '1' }],
    [{ gradeCode: 'PC-X', value: '0' }],
    [{ gradeCode: 'PC-1', value: 0 }],
    [{ gradeCode: 'PC-1', value: '' }],
  ]) {
    const result = materialGradeTable({
      ...matrix, specMatrix: [{ ...row, valueMode: 'gradeEntries', gradeEntries: bad }],
    }, ['PC-1'], proof)
    assert.equal(result.state, 'needs-review')
  }
  assert.equal(materialGradeTable({ ...matrix, grades: [matrix.grades![0], matrix.grades![0]] }, []).state,
    'needs-review')
  const tooMany = [...row.gradeValues, null, { value: '1' }]
  assert.equal(convertLegacySpec({ ...matrix, specMatrix: [{ ...row, gradeValues: tooMany }] },
    { ...proof, rows: [{ id: row.id, gradeValues: tooMany }] }).ok, false)
  assert.equal(materialGradeTable({ ...matrix, specMatrix: [], grades: [] }, []).state, 'no-grades')
  const one = materialGradeTable({ ...matrix, specMatrix: [], grades: [matrix.grades![0]] }, undefined)
  assert.ok(one.state === 'ready')
  assert.equal(one.columns.length, 1)
})

test('T08-1 a selected application retains its ID across locale, including when labels collide', () => {
  const zh = [{ id: 1, applications: [{ id: 'a', label: '复合材料' }, { id: 'b', label: '复合材料' }] }]
  const en = [{ id: 1, applications: [{ id: 'a', label: 'Composite materials' }, { id: 'b', label: 'Composite' }] }]
  assert.deepEqual(projectApplicationSelection(zh, 'b'),
    { state: 'selected', rowId: 'b', facetKey: 'a', label: '复合材料' })
  assert.deepEqual(projectApplicationSelection(en, 'b'),
    { state: 'selected', rowId: 'b', facetKey: 'b', label: 'Composite' })
  assert.equal(projectApplicationSelection(en, '复合材料').state, 'unavailable')
  assert.equal(projectApplicationSelection([], 'b').state, 'unavailable')
  assert.equal(projectApplicationSelection([{ id: 1, applications: [{ id: 'b', label: '' }] }], 'b').state,
    'untranslated')
  assert.equal(projectApplicationSelection([...zh, ...en], 'b').state, 'unavailable')
})

const scope = { siteId: 7, siteSlug: 'demo-carbon', procurementEnabled: true, locale: 'en' } as const
const tender: NoticeRead = {
  id: 1, site: { id: 7 }, category: 'procurement', _status: 'published', slug: 'bid',
  title: 'Bid', noticeCode: 'NOTICE-01', deadline: '2026-12-22T15:00:00+08:00',
  procurementStage: 'bidding', relatedPost: 2,
}
const award: NoticeRead = {
  ...tender, id: 2, title: 'Award', slug: 'award', deadline: null, procurementStage: 'awarded', relatedPost: 1,
}
test('T08-4 requires a current, reciprocal, published same-site tender and result', () => {
  const pair = projectNotice(scope, tender, award)
  assert.ok(pair.state === 'available')
  assert.deepEqual(pair.related, { title: 'Award', href: '/sites/demo-carbon/news/award?lang=en', kind: 'result' })
  const reverse = projectNotice(scope, award, tender)
  assert.ok(reverse.state === 'available')
  assert.equal(reverse.related?.kind, 'origin')
  assert.deepEqual(reverse.deadline, { state: 'not-provided' })
  for (const other of [
    { ...award, site: 8 }, { ...award, _status: 'draft' }, { ...award, category: 'disclosure' },
    { ...award, relatedPost: 3 }, { ...award, slug: '../hidden' }, { ...award, procurementStage: 'closed' },
    { ...award, title: '' }, undefined,
  ]) {
    const view = projectNotice(scope, tender, other)
    assert.ok(view.state === 'available')
    assert.equal('related' in view, false)
  }
  assert.deepEqual(projectNotice({ ...scope, procurementEnabled: false }, tender, award), { state: 'unavailable' })
  assert.deepEqual(projectNotice(scope, { ...tender, _status: 'draft' }, award), { state: 'unavailable' })
})

test('T08-4 keeps announcement channel separate, reports unknown deadline and never spills media', () => {
  const notPublic = {
    ...tender, category: 'disclosure', deadline: '2026-02-31', procurementStage: 'supplies', attachments: ['private'],
  }
  const view = projectNotice(scope, notPublic, award)
  assert.ok(view.state === 'available')
  assert.equal(view.kind, 'disclosure')
  assert.equal(view.indexHref, '/sites/demo-carbon/news?tab=disclosure&lang=en')
  assert.deepEqual(view.deadline, { state: 'unknown' })
  assert.equal(view.stage, null)
  assert.equal('attachments' in view, false)
  assert.equal('related' in view, false)
})
