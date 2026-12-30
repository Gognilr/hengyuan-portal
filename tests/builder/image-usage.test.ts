import assert from 'node:assert/strict'
import test from 'node:test'
import type { PayloadRequest } from 'payload'
import type { Grant } from '../../src/access/policy'
import { imageUsage } from '../../src/lib/builder/page-images'
import { imagePermission, recordLink, recordUses } from '../../src/components/admin/builder/image-details'

const product:Grant = {id:'product',duty:'site_editor',actions:['read'],site:7,resource:'products'}
const post:Grant = {...product,id:'story',resource:'posts'}
const media:Grant = {id:'media',duty:'uploader',actions:['upload'],resource:'media',site:7}
const published = {site:7,_status:'published'}
const anode = {...published,id:17,name:'负极材料',image:20,imageRevision:1}
const story = {...published,id:31,title:'新工厂',category:'company_news',coverImage:20,coverRevision:2}

function fixture(grants:Grant[], options:{products?:boolean; news?:boolean; procurement?:boolean}={},bodyIds:number[]=[]) {
  const calls:string[] = []
  const payload = {
    db:{drizzle:{all:async()=>bodyIds.map(id=>({id,revision:5}))}},
    findByID:async () => ({id:7,designVersion:'v1',enabledModules:{
      bilingual:true,products:true,news:true,procurement:false,...options,
    }}),
    // Also return unrelated records. A usage count must independently check the
    // owner, selected media, version stage and each visible object's grant.
    find:async (args:{collection:string;draft:boolean;locale:string;fallbackLocale:boolean;overrideAccess:boolean;depth:number}) => {
      assert.equal(args.overrideAccess,false)
      assert.equal(args.fallbackLocale,false)
      assert.equal(args.depth,0)
      const {collection,draft,locale} = args
      if (collection==='media') return {docs:[{site:7,id:20}]}
      calls.push(collection+'/'+locale)
      if (collection==='products') return {docs:[
        {...anode,name:locale==='en' ? 'Anode' : anode.name},
        {...anode,site:8,id:18},{...anode,image:21,id:19},
        {...anode,id:21,entryKind:'service',imageRevision:null,...(draft && {_status:'draft'})},
        {...anode,id:24,image:21,seo:{ogImage:20}},
        {...anode,id:26,name:'',image:draft ? 21 : 20,_status:draft ? 'draft' : 'published'},
      ]}
      if (collection==='posts') return {docs:[
        {...story,title:locale==='en' ? 'New plant' : story.title,englishReady:false,
          ...(draft && {_status:'draft',coverRevision:3})},
        {...story,site:8,id:32},{...story,coverImage:21,id:33},
        {...story,id:34,category:'procurement',englishReady:false},{...story,id:35,category:'unknown'},
      ]}
      if (collection==='pages') return {docs:[
        {...published,id:41,title:'企业期刊',featureKind:'journalIssue',coverMedia:20,coverRevision:7,seo:{ogImage:20}},
        {...published,id:42,title:'厂区导览',slug:'tour',tourStops:[{image:19},{image:20,title:'生产区',imageRevision:3}]},
        {...published,id:43,title:'外站期刊',site:8,featureKind:'journalIssue',coverMedia:20,coverRevision:7},
        {...published,id:44,title:'页面草稿',_status:'draft',
          layout:[{blockKey:'lead',blockType:'intro',media:20}]},
      ]}
      assert.fail('unexpected lookup '+collection)
    },
  }
  const req = {user:{id:1,accessPolicy:{version:1,frozen:false,grants:[media,...grants]}},payload} as unknown as PayloadRequest
  return {calls,read:(locale:'zh'|'en'='zh')=>imageUsage(req,'7',locale,20)}
}

test('image #20 includes the exact product and news cover even without page permissions',async () => {
  const {read} = fixture([{...product,objectId:17},post])
  const result = await read()
  assert.deepEqual(result.uses,[])
  assert.deepEqual(result.records,[
    {id:17,title:'负极材料',kind:'product',position:'main',revision:1,stage:'published'},
    {id:31,title:'新工厂',kind:'news',position:'cover',revision:3,stage:'draft'},
    {id:31,title:'新工厂',kind:'news',position:'cover',revision:2,stage:'published'},
  ])
  assert.deepEqual(recordUses(result.records),result.records)
  assert.equal(recordLink(result.records[0],'zh'),'/admin/collections/products/17?locale=zh')
  assert.equal(recordLink(result.records[1],'en'),'/admin/collections/posts/31?locale=en')
  assert.equal(recordUses([{...result.records[0],id:'17'}]),undefined)
  assert.equal(recordUses([{...result.records[0],kind:'unknown'}]),undefined)
  assert.equal(recordUses(undefined),undefined)
})

test('正文配图使用位置遵守稿件授权，不能越站或混入公告',async ()=>{
  const view=fixture([{...post,objectId:33}],{},[31,32,33,34])
  const {records}=await view.read()
  assert.deepEqual(records,[{id:33,title:story.title,kind:'news',position:'body',revision:5,stage:'published'}])
  assert.deepEqual(recordUses(records),records)
  assert.equal(recordUses([{...records[0],kind:'notice'}]),undefined)
})

test('image usage respects site, language, module and record scope without translating a shared cover into a public English story',async () => {
  const {read,calls} = fixture([{...product,objectId:17,locale:'en'},{...post,locale:'en'}])
  assert.deepEqual((await read()).records,[])
  assert.equal(calls.length,0)
  const english = (await read('en')).records
  assert.equal(english[0].title,'Anode')
  assert.equal(english[2].englishUnpublished,true)
  assert.ok(calls.every(call=>call.endsWith('/en')))
  const translator:Grant = {id:'translation',duty:'news_translator',resource:'posts',actions:['translate'],site:7}
  for (const request of [fixture([]),fixture([translator]),fixture([{...product,site:8}]),fixture([product,post],{news:false,products:false})]) {
    assert.deepEqual((await request.read()).records,[])
    assert.deepEqual(request.calls,[])
  }
  const notice = await fixture([post],{news:false,procurement:true}).read('en')
  assert.equal(notice.records[0].englishUnpublished,true)
})

test('page shares, journal covers and tour photographs use existing page grants and count only the current stages',async () => {
  const grant:Grant = {...product,resource:'pages'}
  const {records} = await fixture([grant]).read()
  assert.deepEqual(records.map(row=>[row.id,row.position,row.revision]),[
    [41,'share',null],[41,'cover',7],[42,'stop',3],
  ])
  assert.deepEqual(recordUses(records),records)
  assert.equal(recordLink(records[1],'zh'),'/admin/collections/pages/41?locale=zh')
  assert.deepEqual((await fixture([{...grant,objectId:41}]).read()).records,records.slice(0,2))
})

test('a draft-only block must not appear as published and a shared slot must not imply an English edition',async () => {
  const {uses,records} = await fixture([{...product,resource:'pages',objectId:44},
    {...product,id:'untranslated',objectId:26}]).read('en')
  assert.deepEqual(uses.map(ref => ref.stage),['draft'])
  assert.equal(records[0].stage,'published')
  assert.equal(records[0].englishUnpublished,true)
})

test('service drafts, unversioned images, social sharing and procurement use separate slots',async () => {
  const {read} = fixture([product,post],{news:false,procurement:true})
  const {records} = await read()
  assert.deepEqual(records.map(row=>[row.kind,row.id,row.position,row.stage,row.revision]),[
    ['service',21,'main','draft',null],
    ['product',17,'main','published',1],
    ['service',21,'main','published',null],
    ['product',24,'share','published',null],
    ['product',26,'main','published',1],
    ['notice',34,'cover','published',2],
  ])
})

test('library labels respect restricted, missing, expired and ambiguous rights',() => {
  const restricted = '企业原站图片，仅供本机内部测试'
  assert.equal(imagePermission('active',restricted).label,'仅限本机内部测试')
  assert.equal(imagePermission('active','并未许可对外展示').label,'请核对许可范围')
  assert.equal(imagePermission('active','并非仅限内部使用，详见合约').label,'请核对许可范围')
  assert.equal(imagePermission('active','禁止公开下载原件，可在本站展示').label,'请核对许可范围')
  assert.equal(imagePermission('active','仅供内部测试').label,'仅限内部测试')
  assert.equal(imagePermission('active','不得对外展示').label,'禁止对外展示')
  assert.equal(imagePermission('active','可对外展示').label,'可对外展示')
  assert.equal(imagePermission('missing',restricted).label,'原图缺失')
  assert.equal(imagePermission('expired','可对外展示').label,'已过期')
  assert.equal(imagePermission('revoked','可对外展示').label,'已撤回')
})
