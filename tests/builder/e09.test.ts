import assert from 'node:assert/strict'
import test from 'node:test'
import {
  projectApplications, supplyLabel, type E9Site, type E9Locale,
  type PublishedApplicationInput, type PublishedProductInput, type VerifiedSupplyInput,
} from '../../src/lib/site/applications'
import { projectTourStops } from '../../src/lib/site/tour-stops'

// Disconnected synthetic fixture. No customer names, products, social claims,
// actual assets, real site keys, application DB, runtime browser, or network.
const site = { id: 1, slug: 'fixture', _status:'published', siteStatus:'active',
  enabledModules: { products:true, bilingual:true } } satisfies E9Site
const version = '2025-01-01T00:00:00.000Z'
const product = (id: number): PublishedProductInput => ({
  id, site:1, slug:'example-' + id, _status:'published', name:'样例产品',
  supplyState:'available', updatedAt:version,
})
const app = (id: number, relatedProducts: unknown): PublishedApplicationInput => ({
  id, site:1, slug:'applications/example-' + id, _status:'published', title:'同名合成专题',
  featureKind:'application', relatedProducts,
})
const rows = () => ({
  site, locale:'zh' as E9Locale, pages:[app(11,[1,{ id:1 },'02']),app(12,[2,{ id:2 },1])],
  products:[product(1),product(2)],
})

test('E9 T09-2: same title does not match, only Pages.relatedProducts controls both directions', () => {
  const data = rows()
  const out = projectApplications(data)
  assert.equal(out.products[0]?.href, '/sites/fixture/products/example-1')
  assert.equal(out.applications[0]?.href, '/sites/fixture/applications/example-11')
  assert.deepEqual(out.products.map(p => [p.id, p.applications.map(a => a.id)]), [[1,[11,12]],[2,[12]]])
  assert.deepEqual(out.applications.map(a => [a.id, a.products.map(p => p.id)]), [[11,[1]],[12,[2,1]]])
})

test('E9 T09-2: withdrawn and cross-tenant records cannot supply either link; app survives', () => {
  const base = rows()
  const projection = projectApplications({ ...base,
    pages:[...base.pages,{ ...app(13,[2]),site:4 },{ ...app(14,[2]),featureKind:'research' }],
    products:[{ ...base.products[0],_status:'draft' },{ ...base.products[1],site:4 }],
  })
  assert.deepEqual(projection.products, [])
  assert.deepEqual(projection.applications.map(a => [a.id,a.products]), [[11,[]],[12,[]]])
  const withdrawn = projectApplications({ ...base, pages:base.pages.map(a => a.id === 11 ? {...a,_status:'draft'} : a) })
  assert.deepEqual(withdrawn.products.map(p => p.applications.map(a => a.id)), [[12],[12]])
})

test('E9 T09-2: duplicate route/ID and translations fail closed, products module does not hide application', () => {
  const base = rows()
  const projection = projectApplications({ ...base,
    pages:[...base.pages,{ ...app(13,[1]),slug:base.pages[0].slug,title:null },{ ...app(12,[]),slug:null }],
    products:[...base.products,{ ...product(3), slug:base.products[0].slug, name:null },{ ...product(2),slug:'ignored' }],
  })
  assert.deepEqual(projection, { products:[], applications:[] })
  assert.deepEqual(projectApplications({ ...base, site:{...site,siteStatus:'paused'} }), {products:[],applications:[]})
  const noProducts = projectApplications({ ...base, site:{...site,enabledModules:{products:false}} })
  assert.equal(noProducts.products.length, 0)
  assert.equal(noProducts.applications.length, 2)
  assert.equal(noProducts.applications[0]?.products.length, 0)
  const noEnglish = projectApplications({ ...base, locale:'en', site:{ ...site, enabledModules:{ products:true } } })
  assert.deepEqual(noEnglish, { products:[], applications:[] })
  const en = projectApplications({ ...base, locale:'en', pages:[...base.pages.map(a=>({...a,title:''}))] })
  assert.equal(en.products[0]?.href, '/sites/fixture/products/example-1?lang=en')
  assert.equal(en.applications.length, 0)
})

test('E9 T09-3: unpublished verification, unknown/mismatched versions and states cannot imply supply', () => {
  const base = rows()
  const review: VerifiedSupplyInput = {
    status:'approved', siteId:1, productId:1, productVersion:version, state:'available', evidenceId:'fixture-check',
  }
  const project = (verifiedSupply?: ReadonlyMap<number,VerifiedSupplyInput>) =>
    projectApplications({ ...base, verifiedSupply }).products[0]?.supplyState
  assert.equal(project(), 'unverified')
  for (const invalid of [
    { productId:2 },{ siteId:2 },{ productVersion:'old' },{ state:'research' as const },{ evidenceId:'' },
  ]) assert.equal(project(new Map([[1,{ ...review,...invalid }]])), 'unverified')
  assert.equal(project(new Map([[1,review]])), 'available')
  for (const state of ['research','illustrative'] as const) {
    const out = projectApplications({ ...base, products:[{...product(1),supplyState:state}],
      verifiedSupply:new Map([[1,{ ...review,state }]]) })
    assert.equal(out.products[0]?.supplyState, state)
  }
  const payload = projectApplications({ ...base, verifiedSupply:new Map([[1,review]]) })
  assert.ok(!JSON.stringify(payload).includes(review.evidenceId))
  assert.equal(supplyLabel('unverified','zh'), '供应状态待核实')
})

test('E9 T09-4: text-only point index and neighbor anchors work without a player or external requests', () => {
  const tour = projectTourStops({ site, locale:'en', page:{ id:23, site:1, slug:'tour', _status:'published' },
    stops:[
      { key:'delta',order:2,title:'Fourth',body:'Read the text' },
      { key:'beta',order:1,title:'Second',body:'Text-only' },
      { key:'alpha',order:1,title:'First',body:'Text-only' },
      { key:'gamma',order:1,title:'Third',body:'Text-only' },
    ],
  })
  assert.ok(tour)
  assert.equal(tour.href, '/sites/fixture/tour?lang=en')
  assert.equal(tour.exit.href, '/sites/fixture?lang=en')
  assert.equal(tour.indexAnchor, 'tour-index')
  assert.deepEqual(tour.points.map(p=>p.key), ['alpha','beta','gamma','delta'])
  assert.equal(tour.points[0].previous, null)
  assert.equal(tour.points[3].next, null)
  for (const [i,p] of tour.points.entries()) {
    assert.equal(tour.index[i].href, '#' + p.anchor)
    assert.equal(p.back.href, '#' + tour.indexAnchor)
    if (i>0) assert.equal(p.previous?.href, '#' + tour.points[i-1].anchor)
    if (i<tour.points.length-1) assert.equal(p.next?.href, '#' + tour.points[i+1].anchor)
  }
})

test('E9 T09-4: reject malformed points and do not pass URL/asset metadata to the page', () => {
  const valid = { key:'walkway',order:0,title:'样例位置',body:'转回目录继续阅读',player:'https://example.invalid/a',
    img:'https://example.invalid/b',returnHref:'https://example.invalid/c' }
  const data = { site, locale:'zh' as const, page:{ id:23,site:1,slug:'tour',_status:'published' } }
  const tour = projectTourStops({ ...data, stops:[valid,{...valid,key:'../exit'},{...valid,key:'sample\n'},
    {...valid,key:'duplicate'},{...valid,key:'duplicate',body:null},{...valid,key:'bad-order',order:-1}] })
  assert.ok(tour)
  assert.equal(tour.points.length, 1)
  assert.ok(!JSON.stringify(tour).includes('https://'))
  assert.equal(projectTourStops({ ...data, stops:[] }),null)
  assert.equal(projectTourStops({ ...data, page:{ ...data.page,site:2 }, stops:[valid] }),null)
  assert.equal(projectTourStops({ ...data, page:{ ...data.page,_status:'draft' }, stops:[valid] }),null)
})
