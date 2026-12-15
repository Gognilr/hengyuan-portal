import assert from 'node:assert/strict'
import test from 'node:test'
import type { PayloadRequest } from 'payload'
import { copyOrdinaryText, hasPageReference, ordinaryPath } from '../../src/lib/builder/ordinary-page'
import { paragraphs } from '../../src/lib/builder/compile'
import { CommandError } from '../../src/lib/builder/command-utils'
import {
  assertDraftPathEffect, assertNavigationDraft, matchesNavigationDraft, pathReferences,
  readDraftPathEffect, supportedNavigationDraft,
} from '../../src/lib/builder/draft-effects'

test('A09: exact same-site navigation, path+fragment and native ID relations are counted without following links', () => {
  const reference = { blockType:'intro',targetPageId:42 }
  const report = pathReferences({
    siteId:'7',siteSlug:'fixture',pageId:'42',oldPaths:['/work','/original'],
    nav:[
      {targetKind:'page',pageId:42,href:'/saved-fallback',children:[{targetKind:'page',pageId:42}]},
      {href:'/work'},
      {targetKind:'anchor',href:'/sites/fixture/original#details'},
      {targetKind:'anchor',href:'/work#details'},
      {href:'/works#different'},
      {href:'/sites/other/work#different'},
      {href:'https://fixture.invalid/work#other-origin'},
      {targetKind:'page',pageId:5,href:'/work#wrong-id'},
      {targetKind:'external',href:'/work'},
    ],
    pages:[
      {id:44,site:7,layout:[reference,{...reference,hidden:true},
        {blockType:'contentList',source:'manual',items:[{pageId:42},{pageId:13}]},
        {blockType:'richText',body:{fake:{pageId:42}}},
      ]},
      {id:45,site:8,layout:[reference]},
    ],
  })
  const { locations, ...counts } = report
  assert.deepEqual(counts,{ navigation:2, hardLinks:1, anchors:2, blocks:2 })
  assert.deepEqual(locations.map(x=>x.path),[
    '/site/navigation/0/pageId','/site/navigation/0/children/0/pageId','/site/navigation/1/href',
    '/site/navigation/2/href','/site/navigation/3/href','/pages/44/layout/0/targetPageId',
    '/pages/44/layout/2/items/0/pageId',
  ])
  assert.ok(!JSON.stringify(report).includes('fixture'))
})

const first = {id:'a',targetKind:'page',label:'首页',pageId:41,href:'/'}
const second = {id:'b',targetKind:'page',label:'项目',pageId:42,href:'/work'}
const child = {id:'c',targetKind:'page',label:'单项',pageId:43,href:'/work/example',description:'附说明'}

test('A09: preserve stable rows, exact order and target paths at two navigation levels', () => {
  const want = [{...second,children:[child]}, first]
  const actual = [{...second,badge:null,children:[child]}, {...first,children:[]}]
  assert.equal(supportedNavigationDraft(actual),true)
  assert.equal(matchesNavigationDraft(want,actual),true)
  assert.equal(matchesNavigationDraft(want,[...actual].reverse()),false)
  assert.equal(matchesNavigationDraft(want,[{...actual[0],id:'regenerated'},actual[1]]),false)
  assert.equal(matchesNavigationDraft(want,[{...actual[0],children:[{...child,href:'/stale'}]},actual[1]]),false)
  assert.equal(matchesNavigationDraft(want,[{...actual[0],pageId:48},actual[1]]),false)
  assert.equal(matchesNavigationDraft([first],actual),false)
  assert.equal(matchesNavigationDraft([first],[{...first,children:[]}]),true)
  assert.equal(matchesNavigationDraft([{...first,id:undefined}],actual.slice(1)),true)
  assert.equal(supportedNavigationDraft([{...first,targetKind:'external'}]),false)
  assert.equal(supportedNavigationDraft([first,{...second,id:'a'}]),false)
  assert.equal(supportedNavigationDraft([{...first,children:[{...child,children:[second]}]}]),false)
})

function scopedFixture(findByID: (input: {
  draft: boolean; collection: string; overrideAccess: boolean; id: number; locale: string
}) => object) {
  return {
    user:{id:8,collection:'users',role:'site_admin',sites:[7]},
    payload:{ findByID:async (input: Parameters<typeof findByID>[0]) => {
      assert.equal(input.overrideAccess,false)
      return findByID(input)
    } },
  } as unknown as PayloadRequest
}

test('A09: after a path save, a draft and unchanged public route must both read back', async () => {
  const req = (live: string, draft: string) => scopedFixture(({draft:state})=>({
    id:42, site:7, slug:state ? draft : live, isHome:false, _status:state ? 'draft' : 'published',
  }))
  const expected = { next:'/new-path', live:'/work' }
  await assertDraftPathEffect(req('work','new-path'),'7','42',expected)
  for (const [live,draft] of [['new-path','new-path'],['work','work']]) {
    await assert.rejects(assertDraftPathEffect(req(live,draft),'7','42',expected), (e: unknown) =>
      e instanceof CommandError && e.code === 'STALE')
  }
  await assert.rejects(readDraftPathEffect(req('work','new-path'),{
    siteId:'7',site:{slug:'fixture'}, pageId:'42',page:{slug:'work'},changes:{slug:'new-path'},locale:'en',
  }), (e: unknown) => e instanceof CommandError && e.code === 'INVALID_PLAN')
  await assert.rejects(readDraftPathEffect(req('work','new-path'),{
    siteId:'7',site:{slug:'fixture'}, pageId:'42',page:{slug:'work'},changes:{slug:'work#part'},locale:'zh',
  }), (e: unknown) => e instanceof CommandError && e.code === 'INVALID_PLAN')
})

test('A09: navigation readback refuses an accidental change in the already published menu', async () => {
  const req = (live: readonly unknown[], draft: readonly unknown[]) => scopedFixture(({draft:state})=>({
    id:7,designVersion:'v1',_status:state ? 'draft' : 'published',navigation:state ? draft : live,
  }))
  const previous = [first,second]
  const wanted = [second,first]
  const before = { navigation:previous }
  await assertNavigationDraft(req(previous,wanted),'7',wanted,before)
  await assert.rejects(assertNavigationDraft(req(wanted,wanted),'7',wanted,before), (e: unknown) =>
    e instanceof CommandError && e.code === 'STALE')
  await assert.rejects(assertNavigationDraft(req(previous,previous),'7',wanted,before), (e: unknown) =>
    e instanceof CommandError && e.code === 'STALE')
})

test('A09: fresh text blocks only, never private assets, links, contacts, hidden or opaque data', () => {
  const intro = { blockType:'intro', version:1, hidden:false, id:'old', blockKey:'old',
    title:'公开导语', body:'一段说明', targetPageId:42, media:7, mobileMedia:9, form:1, blockName:'private' }
  const layout = copyOrdinaryText([intro, { ...intro, hidden:true, body:'private' },
    { ...intro, blockType:'contactInfo', body:'private' },
    { ...intro, blockType:'richText', body:paragraphs('公开正文') },
    { ...intro, blockType:'richText', body:{root:{ children:[{ url:'private' }] }} }])
  assert.deepEqual(layout.map(b=>b.body),['一段说明','公开正文'])
  assert.equal(new Set(layout.map(b=>b.blockKey)).size,2)
  assert.doesNotMatch(JSON.stringify(layout),/old|private|media|PageId|form|mobileMedia/i)
})

test('A09: withdrawal checks both typed links and explicit routes, including hidden and legacy links', () => {
  const check = (v:unknown) => hasPageReference(v, '42', 'work', 'fixture')
  for (const row of [
    {children:[{targetKind:'page',pageId:42}]}, {hidden:true,targetPageId:42},
    {items:[{pageId:42}]}, {href:'/work#anchor'}, {url:'/sites/fixture/work?lang=zh'},
    {to:'/work/'}, {link:{doc:{relationTo:'pages',value:42}}}, {href:'/sites/fixture/%77ork'},
  ]) assert.equal(check(row),true)
  for (const row of [{pageId:421},{href:'/workshop'},{href:'/sites/other/work'}, {text:'/work'}]) {
    assert.equal(check(row),false)
  }
})

test('A09: resolve nested relative links at their source; ambiguous or opaque links stop withdrawal', () => {
  const check = (v:unknown,from?:string)=>hasPageReference(v,'42','notes/two','fixture',from)
  assert.ok(check({type:'link',fields:{url:'two?lang=zh'}},'notes/one'))
  assert.ok(check({primaryCtaHref:'../notes/two#next'},'notes/one'))
  assert.ok(check({type:'link',fields:{linkType:'internal',doc:{relationTo:'pages',value:{id:42}}}},'notes/one'))
  assert.equal(check({type:'link',fields:{url:'two'}},'other/one'),false)
  for (const value of [{href:'two'}, {to:'/%zz'}, {type:'link',fields:{linkType:'internal'}},
    {type:'relationship',relationTo:'pages',value:{}}, {type:'inlineBlock'}, {pageId:{unknown:42}}]) {
    assert.throws(()=>check(value),(e:unknown)=>e instanceof CommandError && e.code==='PUBLISH_BLOCKED')
  }
})

test('A09: minimal ordinary workflow does not manage module-bound page routes', () => {
  assert.ok(ordinaryPath('notes/two'))
  for (const slug of ['products/example','home','procurement','research/intro','journal/one','applications/one','tour','members']) {
    assert.equal(ordinaryPath(slug),false)
  }
})
