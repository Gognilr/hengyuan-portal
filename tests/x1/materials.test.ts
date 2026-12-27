import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BasePayload, type Where } from 'payload'
import type { Actor } from '../../src/access/current'
import { inquiryQueue, ordinaryQueues } from '../../src/access/inbox'
import { can, fullGrant } from '../../src/access/policy'
import type { Inquiry } from '../../src/payload-types'
import {materialFilter,applications,applicationFacets,facetLabel,materialHref,gradeChoices,gradeValue,publicMaterial,summaryValue,type Material} from '../../src/components/pilot/materials'
import {pendingLink,pendingFilter,pendingWork} from '../../src/components/admin/pendingInquiries'
const original={indicator:'指标',unit:'μm',gradeValues:[{value:'0'},{value:'≤ 5'}]}
const coded={
  indicator:'分牌号指标',unit:'μm',valueMode:'gradeEntries',
  gradeEntries:[{gradeCode:'G2',value:'≤ 5'},{gradeCode:'G1',value:'0'}],
} satisfies NonNullable<Material['specMatrix']>[number]
const m:Material={id:17,slug:'synthetic',seriesCode:'G',name:'样品',applications:[{id:'1',label:'A&B'}],
  grades:[{gradeCode:'G1'},{gradeCode:'G2'}],specMatrix:[original,coded]}
test('catalogue filters, deep-link encoding, exact order and literal values',()=>{
 assert.deepEqual(applicationFacets([m,m]),[{key:'1',label:'A&B'}]);assert.equal(facetLabel([{...m,applications:[{id:'1',label:'另一种语言'}]}],'1'),'另一种语言')
 assert.deepEqual(applications([m,m]),['A&B']);assert.equal(materialFilter([m],'A&B','g2').length,1);assert.equal(materialFilter([m],'X','g2').length,0)
 assert.deepEqual(gradeChoices(m,['G2','G2','unknown','G1']),['G2','G1'])
 assert.equal(gradeValue(m,coded,'G1'),'0')
 assert.equal(gradeValue(m,coded,'G2'),'≤ 5')
 assert.equal(gradeValue(m,coded,'?'),null)
 assert.equal(summaryValue(m,coded),'0')
 const href=materialHref('hytcl',m,'en','A&B','+ μm')
 assert.ok(href, 'the valid product must have an address')
 const url=new URL(href,'https://example.invalid')
 assert.equal(url.pathname,'/sites/hytcl/products/synthetic')
 assert.deepEqual([...url.searchParams],[['lang','en'],['use','A&B'],['q','+ μm']])
 assert.equal(materialHref('hytcl',{...m,slug:''},'en'),undefined)
 const restricted={...m,restricted:42}
 assert.equal('restricted' in publicMaterial(restricted),false)
})

test('unconfirmed original columns remain readable without assigning grade codes',()=>{
 const projected=publicMaterial(m)
 const row=projected.specMatrix?.[0]
 assert.ok(row)
 assert.deepEqual(row.gradeValues,[{value:'0'},{value:'≤ 5'}])
 assert.equal(summaryValue(projected,row),'0')
 for(const code of ['G1','G2']){
  assert.equal(gradeValue(m,original,code),null)
  assert.equal(gradeValue(projected,row,code),null)
  assert.equal(gradeValue(m,{...original,valueMode:'gradeValues'},code),null)
 }
})

test('missing, duplicate and conflicting grade bindings cannot supply a value',()=>{
 const missing={...coded,gradeEntries:[{gradeCode:'G2',value:'≤ 5'}]}
 assert.equal(gradeValue(m,missing,'G1'),null)
 assert.equal(summaryValue(m,missing),null)
 assert.equal(gradeValue(m,{...coded,gradeEntries:[{gradeCode:'G3',value:'0'}]},'G3'),null)
 const duplicateHeaders={...m,grades:[{gradeCode:'G1'},{gradeCode:'G1'},{gradeCode:'G2'}]}
 assert.equal(gradeValue(duplicateHeaders,coded,'G1'),null)
 for(const value of ['0','≤ 5']){
  const duplicate={...coded,gradeEntries:[...coded.gradeEntries,{gradeCode:'G1',value}]}
  assert.equal(gradeValue(m,duplicate,'G1'),null)
 }
 const mixed={...coded,gradeValues:original.gradeValues}
 assert.equal(gradeValue(m,mixed,'G1'),null)
 assert.equal(gradeValue(m,mixed,'G2'),null)
})

type Row = Pick<Inquiry, 'id' | 'category' | 'status' | 'createdAt' | 'contactName' | 'sourcePage' | 'isAnonymous'> & { site: number }
function row(id: number, site: number, category: Row['category'], status: Row['status'] = 'new'): Row {
  return { id, site, category, status, createdAt: new Date(id * 1000).toISOString(),
    contactName: '合成记录 ' + id, sourcePage: '/sites/example/contact' }
}

function matches(doc: Row, where: Where): boolean {
  return Object.entries(where).every(([field, condition]) => {
    if (Array.isArray(condition)) {
      assert.equal(field, 'and')
      return condition.every(clause => matches(doc, clause))
    }
    assert.ok(field === 'site' || field === 'status' || field === 'category')
    if ('in' in condition) {
      assert.ok(Array.isArray(condition.in))
      return condition.in.includes(doc[field])
    }
    assert.ok('equals' in condition)
    return doc[field] === condition.equals
  })
}

test('dashboard: the oldest of 51 is pending; totals, scoped bucket, and drilldown agree', async t => {
  const actor: Actor = {
    id: 2, collection: 'users', role: 'site_editor', displayName: '合成经办人', email: 'desk@example.invalid',
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    accessPolicy: { version: 1, frozen: false, grants: [
      fullGrant('business-1', 'business', 1), fullGrant('complaint-1', 'compliance', 1), fullGrant('hr-1', 'hr', 1),
      fullGrant('hr-2', 'hr', 2),
      fullGrant('business-3', 'business', 3), fullGrant('complaint-3', 'compliance', 3), fullGrant('hr-3', 'hr', 3),
      fullGrant('report-3', 'reporter', 3), fullGrant('editor-4', 'site_editor', 4),
      fullGrant('complaint-6', 'compliance', 6), fullGrant('report-7', 'reporter', 7),
    ] },
  }
  const docs = [
    ...Array.from({ length: 51 }, (_, i) => row(i + 1, 1, 'inquiry', i === 0 ? 'new' : 'resolved')),
    row(52, 2, 'inquiry'), row(53, 2, 'career', 'resolved'),
    row(54, 3, 'inquiry'), row(55, 3, 'complaint', 'processing'), row(56, 3, 'complaint'),
    row(57, 3, 'career'), row(58, 3, 'career', 'processing'), row(59, 3, 'career'), row(60, 3, 'career'),
    row(61, 3, 'inquiry', 'archived'), { ...row(62, 3, 'complaint'), sourcePage: '/sites/example/suppliers' },
    row(63, 4, 'inquiry'), row(64, 3, 'inquiry'), row(65, 3, 'career'),
    { ...row(66, 3, 'complaint'), isAnonymous: true }, row(67, 6, 'complaint'),
    { ...row(68, 7, 'complaint'), sourcePage: '/sites/example/suppliers' },
  ].reverse()

  // Apply the actor's access across all sites. Only the caller's actual query
  // can narrow this set to the selected site, for both counts and the list.
  assert.deepEqual(ordinaryQueues, ['inquiry', 'career'])
  const visible = docs.filter(doc => {
    const queue = inquiryQueue(doc)
    return queue && ordinaryQueues.some(kind => kind === queue) && can(actor, 'receive', doc.site, queue, doc.id)
  })
  assert.deepEqual(visible.filter(doc => doc.category === 'complaint'), [])
  type Query = Pick<Parameters<BasePayload['count']>[0], 'collection' | 'overrideAccess' | 'user' | 'where'>
  const rows = ({ collection, overrideAccess, user, where }: Query) => {
    assert.equal(collection, 'inquiries')
    assert.equal(overrideAccess, false)
    assert.equal(user, actor)
    assert.ok(where)
    return visible.filter(doc => matches(doc, where))
  }
  const payload = new BasePayload()
  const counted: Where[] = []
  const count = t.mock.method(payload, 'count', async (query: Query) => {
    assert.ok(query.where)
    counted.push(query.where)
    return { totalDocs: rows(query).length }
  })
  const find = t.mock.method(payload, 'find', async (query: Parameters<BasePayload['find']>[0]) => {
    assert.equal(query.sort, 'createdAt')
    assert.equal(query.limit, 6)
    assert.equal(query.depth, 0)
    const ordered = rows(query).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    return { docs: ordered.slice(0, query.limit) }
  })

  const first = await pendingWork(payload, actor, 1)
  assert.equal(first.total, 1)
  assert.deepEqual(first.byCategory, [
    { category: 'inquiry', count: 1 }, { category: 'career', count: 0 },
  ])
  assert.deepEqual(first.latest.map(doc => doc.id), [1])
  const second = await pendingWork(payload, actor, 2)
  assert.deepEqual(second, { total: 0, byCategory: [{ category: 'career', count: 0 }], latest: [] })
  const third = await pendingWork(payload, actor, 3)
  assert.equal(third.total, 7)
  assert.deepEqual(third.byCategory, [
    { category: 'inquiry', count: 2 }, { category: 'career', count: 5 },
  ])
  assert.deepEqual(third.latest.map(doc => doc.id), [54, 57, 58, 59, 60, 64])

  for (const [site, stats] of [[1, first], [2, second], [3, third]] as const) {
    assert.deepEqual(pendingFilter(site).and?.[0], { status: { in: ['new', 'processing'] } })
    const url = new URL(pendingLink(site), 'https://example.invalid')
    assert.equal(url.pathname, '/admin/collections/inquiries')
    const qs = url.searchParams
    const statuses = [qs.get('where[status][in][0]'), qs.get('where[status][in][1]')]
    assert.deepEqual(statuses, ['new', 'processing'])
    const selected = qs.get('where[site][equals]')
    assert.equal(selected, String(site))
    const drilled = visible.filter(doc => String(doc.site) === selected && statuses.includes(doc.status))
    assert.equal(drilled.length, stats.total)
    assert.ok(drilled.every(doc => doc.category !== 'complaint'))
    for (const bucket of stats.byCategory) {
      assert.equal(drilled.filter(doc => doc.category === bucket.category).length, bucket.count)
    }
  }

  // Only the five visible site/category pairs are counted. Even a zero
  // complaint or report bucket would disclose a hidden queue.
  const bucket = (site: number, category: 'inquiry' | 'career') => ({
    and: [pendingFilter(site), { category: { equals: category } }],
  })
  assert.deepEqual(counted, [bucket(1, 'inquiry'), bucket(1, 'career'), bucket(2, 'career'),
    bucket(3, 'inquiry'), bucket(3, 'career')])
  assert.equal(count.mock.callCount(), 5)
  assert.equal(find.mock.callCount(), 3)
  for (const site of [undefined, 4, 5, 6, 7]) {
    assert.deepEqual(await pendingWork(payload, actor, site), { total: null, byCategory: [], latest: [] })
  }
  assert.equal(count.mock.callCount(), 5)
  assert.equal(find.mock.callCount(), 3)
})
