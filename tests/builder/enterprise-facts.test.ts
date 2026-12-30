import assert from 'node:assert/strict'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { drizzle } from '@payloadcms/db-sqlite/drizzle/libsql'
import type { PayloadRequest } from 'payload'
import { enterpriseDraft, enterpriseWarning, metricDisplay, type EnterpriseOptions } from '../../src/lib/builder/enterprise-contract'
import { readEnterprise, writeEnterprise } from '../../src/lib/builder/enterprise-command'
import { publishedEnterprise, publishedFacts } from '../../src/lib/builder/enterprise-public'
import { withBuilderTransaction, withPreviewRead } from '../../src/lib/builder/store'
import { sqliteFixture } from './sqlite-fixture'

const metric = { key:'example-data', value:'1,250.00', prefix:'约', suffix:'', unit:'件', scope:'测试期' }
const draft = { type:'fact', title:'测试数据', order:0, pageId:null, image:null, body:'', metric,
  source:'internal-source', edition:'internal-edition', confirmed:true } as const

function checkContract() {
  const options:EnterpriseOptions = { locale:'zh', pages:[{id:1,title:'测试',home:true,href:'/'}],
    siteAvailable:true, sites:[],products:[],images:[] }
  const {metric:_,...base} = draft
  const legacy = {...base,pageId:1}
  assert.ok(enterpriseDraft(legacy,'profiles'))
  assert.match(enterpriseWarning(legacy,options,true) ?? '',/正文/)
  assert.equal(enterpriseWarning({...legacy,body:'旧版正文'},options,true),undefined)
  assert.ok(enterpriseDraft(draft,'profiles'))
  assert.equal(enterpriseWarning(draft,options,true),undefined)
  assert.equal(metricDisplay(metric),'约1,250.00件')
  assert.equal(metricDisplay({...metric,prefix:'',value:'7',suffix:'余'}),'7余件')
  for (const patch of [{key:'Bad Key'},{key:'1'},{key:'example--key'},{value:'1e6'},{value:17},
    {value:'1,25'},{value:'-0.1件'},{value:'0.'},{unit:''},{scope:'\u202e'},{owner:2}])
    assert.equal(enterpriseDraft({...draft,metric:{...metric,...patch}},'profiles'),false)
  assert.equal(enterpriseDraft({...draft,pageId:1},'profiles'),false)
  assert.equal(enterpriseDraft(draft,'units'),false)
  for (const patch of [{confirmed:false},{edition:''},{source:''}])
    assert.match(enterpriseWarning({...draft,...patch},options,true) ?? '',/核对/)
}

await sqliteFixture(import.meta.url,'e05',async (dir,attach) => {
  // A fresh SQLite file and a synthetic Payload site. No runtime configuration,
  // business data, media or live requests are involved.
  const file = join(dir,'e05.sqlite')
  const db = drizzle({connection:{url:pathToFileURL(file).href}})
  try {
    await db.$client.executeMultiple(`
      CREATE TABLE site_enterprise_records(id INTEGER PRIMARY KEY,site_id TEXT,locale TEXT,kind TEXT,content TEXT,version INTEGER);
      CREATE TABLE sites(id INTEGER PRIMARY KEY,slug,updated_at,_status,site_status);
      INSERT INTO sites VALUES (1,'one','stamp','published','active'),(2,'two','stamp','published','active');
      CREATE TABLE sites_locales(_parent_id,_locale,name);
      CREATE TABLE site_ownerships(site_key,enterprise_key);
      CREATE TABLE site_enterprises(id,name);
      CREATE TABLE site_intents(actor_request,expires_at);
      CREATE TABLE builder_requests(id INTEGER PRIMARY KEY,actor_request UNIQUE,actor_id,request_id,
        operation,input_hash,state,step,changed_at,site_id,result_ids);
      CREATE TABLE builder_events(id INTEGER PRIMARY KEY,actor_id,site_id,action,object_kind,
        object_id,from_rev,to_rev,time,outcome,request_id,details);
    `)
    const req = {user:{id:5,role:'site_admin',sites:[1,2]},payload:{
      db:{drizzle:db,sessions:{}},destroy:async () => db.$client.close(),
      findByID:async ({id}:{id:number}) => ({id,designVersion:'v1',enabledModules:{bilingual:true}}),
      find:async ({collection,context}:{collection:string;context:{publicSiteScope:number}}) => {
        const id = context.publicSiteScope
        return {docs:collection !== 'sites' ? [] : [{id,slug:id === 1 ? 'one' : 'two',updatedAt:'stamp',name:'Example',
          shortName:'Test',theme:'enterprise-navy',designVersion:'v1',themeVersion:1,_status:'published',
          siteStatus:'active',enabledModules:{bilingual:true}}]}
      },
    }} as unknown as PayloadRequest
    attach(req.payload)
    let sequence = 0
    const write = (body:object,site='1',locale='zh') => withBuilderTransaction(req,tx =>
      writeEnterprise(tx,site,'profiles',{requestId:'test-key-'+ ++sequence,locale,...body}))
    const fresh = {action:'save',id:null,version:0,draft}
    const read = () => publishedFacts(req.payload,1,'zh')
    const preview = () => withPreviewRead(req,tx => publishedFacts(tx.payload,1,'zh',tx))
    assert.deepEqual((await write({...fresh,draft:{...draft,confirmed:false}})).body,{siteId:'1',id:1,version:1})
    await assert.rejects(write({action:'publish',id:1,version:1}),{code:'PUBLISH_BLOCKED'})
    await assert.rejects(write(fresh),{code:'INVALID_PLAN'})
    assert.deepEqual(await read(),[])
    await write({...fresh,id:1,version:1})
    await write({action:'publish',id:1,version:2})
    const expected = [{id:1,title:draft.title,order:0,...metric,display:'约1,250.00件'}]
    assert.deepEqual(await read(),expected)
    assert.deepEqual(await preview(),expected)
    assert.equal(await publishedEnterprise(req.payload,1,1,'zh'),undefined)
    assert.deepEqual(await publishedFacts(req.payload,1,'en'),[])
    assert.deepEqual(await publishedFacts(req.payload,2,'zh'),[])
    await write({...fresh,originalId:1},'1','en')
    await write(fresh,'2')
    await assert.rejects(write({...fresh,id:1,version:3},'2'),{code:'NOT_FOUND'})
    const changed = {...draft,metric:{...metric,value:'8'}}
    await assert.rejects(write({...fresh,id:1,version:3,draft:{...draft,metric:{...metric,key:'renamed'}}}),{code:'INVALID_PLAN'})
    await write({...fresh,id:1,version:3,draft:changed})
    assert.deepEqual(await preview(),expected)
    await write({action:'publish',id:1,version:4})
    assert.equal((await read())[0].display,'约8件')
    await write({action:'restore',id:1,version:5,restoreVersion:3})
    assert.equal((await read())[0].display,'约8件')
    const board = await withPreviewRead(req,tx => readEnterprise(tx,'1','profiles'))
    assert.equal((board.entries as {id:number;draft:typeof draft}[]).find(e => e.id === 1)?.draft.metric.value,metric.value)
    await write({action:'withdraw',id:1,version:6})
    await assert.rejects(write(fresh),{code:'INVALID_PLAN'})
    assert.deepEqual(await read(),[])
    await write({action:'publish',id:1,version:7})
    assert.deepEqual(await read(),expected)
    await db.$client.execute("INSERT INTO builder_events(site_id,object_kind,action,outcome) VALUES ('1','site','transfer','success')")
    assert.deepEqual(await read(),[])
  } finally {
    if (!db.$client.closed) db.$client.close()
  }
},run => {
  test('共享数据保留原文精度，旧版企业事实依旧要有页面和正文',checkContract)
  test('同站同语种唯一，版本发布、撤回、恢复、转移均只投影核准的公开数值',run)
})
