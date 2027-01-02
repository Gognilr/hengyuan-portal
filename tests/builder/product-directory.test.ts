import assert from 'node:assert/strict'
import test from 'node:test'
import { compareTechnicalRow } from '../../src/components/admin/builder/technical-comparison'
import { filterProducts, productFilters } from '../../src/lib/builder/catalogue-products'
import type { CatalogueEntry } from '../../src/lib/builder/catalogue-workbench'
import type { PublicCell } from '../../src/lib/site/materials/technical-contract'
import { parseTechnicalValue } from '../../src/lib/site/materials/technical-values'

test('产品目录先筛选授权快照，再按目录顺序分页，未归类只匹配明确的空分类', () => {
  const rows = Array.from({ length: 30 }, (_, i): CatalogueEntry => ({
    id: i + 1, slug: String(i), name: String(i), updatedAt: '', canEdit: false, canPublish: false,
    category: i === 28 ? undefined : i === 29 ? null : 1, catalogueOrder: 30 - i,
    status: i % 2 === 1 ? 'draft' : 'published', entryKind: i % 2 === 1 ? 'product' : 'service',
    supply: 'unverified',
  }))
  const page = filterProducts(rows, {}, 'zh', 1)
  assert.deepEqual([page.totalPages, page.totalDocs, page.entries.length], [2, 30, 24])
  assert.equal(page.entries[0].id, 30)
  const missing = filterProducts(rows, productFilters({ category: null }), 'zh', 1)
  assert.deepEqual(missing.entries.map(item => item.id), [30])
  const drafts = filterProducts(rows, productFilters({ category: 1, draftsOnly: true, supply: 'unverified' }), 'zh', 1)
  assert.equal(drafts.totalDocs, 14)
  assert.ok(drafts.entries.every(item => item.status === 'draft' && item.category === 1))
  for (const invalid of [{category: 0}, {category: 'none'}, {supply: 'unknown'}, {site: 2}, {draftsOnly: 'yes'}]) {
    assert.throws(() => productFilters(invalid), { code: 'FORMAT' })
  }
})

const cell = (raw: string, unit = '%', methodId = 'A'): PublicCell => ({
  ...parseTechnicalValue(raw, unit)!, columnId: 'test', unit, methodId, method: methodId,
  version: '', scope: '', specimen: '', condition: '', pending: false,
})

test('技术矩阵比较到末列，保持零值、空缺、方法与单位的区别', () => {
  const same = Array.from({ length: 5 }, () => cell('≤ 0.08'))
  assert.equal(compareTechnicalRow([...same, cell('≤ 0.08')]), 'same')
  assert.equal(compareTechnicalRow([...same, cell('≤ 0.06')]), 'different')
  assert.equal(compareTechnicalRow([cell('0'), cell('')]), 'missing')
  assert.equal(compareTechnicalRow([cell('0'), cell('1', 'g')]), 'incomparable')
  assert.equal(compareTechnicalRow([cell('0'), cell('1', '%', 'B')]), 'incomparable')
  assert.equal(compareTechnicalRow([undefined, cell('0'), cell('1')]), 'different')
})
