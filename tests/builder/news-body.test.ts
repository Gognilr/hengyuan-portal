import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { test } from 'node:test'
import type { PayloadRequest } from 'payload'
import { newNews, type NewsBody, type NewsCheck, type NewsDraft, type NewsReceipt } from '../../src/lib/builder/news-contract'
import { moduleKeys } from '../../src/lib/site/module-catalog'
import { matchesInput } from '../../src/components/admin/builder/news-save'
import { checkTarget, sqliteFixture } from './sqlite-fixture'

await sqliteFixture(import.meta.url,'e02',async (dir,attach)=>{
  const file='hengyuan-demo.sqlite'
  Object.assign(process.env,{
    NODE_ENV:'test',PORTAL_PROFILE:'demo',PORTAL_DEMO_DIR:dir,DATABASE_URI:'file:'+join(dir,file),
    PORTAL_MEDIA_DIR:join(dir,'uploads'),PAYLOAD_SECRET:randomBytes(40).toString('hex'),
    NEXT_PUBLIC_APP_URL:'https://news.example.invalid',NEXT_TELEMETRY_DISABLED:'1',
  })
  checkTarget(dir,file,'uploads')
  const {createLocalReq,getPayload}=await import('payload')
  const config=await (await import('../../src/payload.config')).default
  const db=await getPayload({config:{...config,typescript:{...config.typescript,autoGenerate:false},
    admin:{...config.admin,importMap:{...config.admin.importMap,autoGenerate:false}}}})
  attach(db)
  await db.db.migrate()
  const {initializeFirstAdmin}=await import('../../src/lib/builder/first-user')
  const {assignNewSite,creationOwner}=await import('../../src/lib/builder/site-lifecycle')
  const {bindFounder}=await import('../../src/access/accounts')
  const {currentAccount}=await import('../../src/access/current')
  const {withBuilderTransaction,expectRevision,withPreviewRead}=await import('../../src/lib/builder/store')
  const {writeImage}=await import('../../src/lib/builder/image-command')
  const {imageUsage}=await import('../../src/lib/builder/page-images')
  const {writeNews}=await import('../../src/lib/builder/news-command')
  const {readNews}=await import('../../src/lib/builder/news-reader')
  const {publicNewsBody,publicNewsMatches}=await import('../../src/lib/site/news-body')
  const {default:sharp}=await import('sharp')
  const data={email:'studio@example.invalid',password:randomBytes(24).toString('hex')}
  await initializeFirstAdmin(db,{...data,displayName:'隔离新闻测试'})
  const {token}=await db.login({collection:'users',data})
  const {user}=await db.auth({headers:new Headers({authorization:'JWT '+token})})
  assert.ok(user)
  const editor=user
  async function request() {
    const req=await createLocalReq({user:editor,locale:'zh',fallbackLocale:false},db)
    const actor=await currentAccount(req)
    assert.ok(actor)
    req.user={...actor,collection:'users'}
    return req
  }
  const run=async <T>(fn:(tx:PayloadRequest)=>Promise<T>)=>withBuilderTransaction(await request(),fn)
  const slug='news-fixture'
  const siteId=await run(async req=>{
    const owner=await creationOwner(req,{},slug)
    const draft=await db.create({collection:'sites',req,overrideAccess:false,draft:true,locale:'zh',depth:0,
      data:{slug,name:slug,shortName:slug,theme:'industrial-blue-dark',designVersion:'v1',
        themeVersion:1,primaryLocale:'zh',enabledModules:Object.fromEntries(moduleKeys.map(k=>[k,k==='news' || k==='search'])),
        siteStatus:'staging',_status:'draft'}})
    await bindFounder(req,draft.id)
    await assignNewSite(req,String(draft.id),owner)
    return String(draft.id)
  })
  await run(async req=>{
    await expectRevision(req,'site',siteId,1)
    await db.update({collection:'sites',id:+siteId,req,overrideAccess:false,draft:false,locale:'zh',
      data:{siteStatus:'active',_status:'published'}})
  })
  const read=async ()=>withPreviewRead(await request(),req=>readNews(req,siteId))
  const {siteRevision}=await read()
  const images:NewsBody['images']=[]
  for (const color of ['#456','#678']) {
    const data=await sharp({create:{width:2,height:2,channels:3,background:color}}).png().toBuffer()
    const form=new FormData()
    form.set('file',new Blob([Uint8Array.from(data)],{type:'image/png'}),'fixture.png')
    for (const [name,value] of Object.entries({requestId:randomUUID(),locale:'zh',alt:'合成图 '+color,
      source:'测试生成',license:'仅限隔离测试',expiresAt:''})) form.set(name,value)
    const {mediaId,revision}=(await run(req=>writeImage(req,siteId,form))).body as {mediaId:number;revision:number}
    images.push({id:mediaId,revision,caption:'配图 '+color})
  }
  const draft:NewsDraft={...newNews(),slug:'poster-fixture',title:'测试海报',source:'测试',publishedAt:'2024-01-01',
    body:{kind:'poster',images,originalUrl:''}}
  let postId:string|null=null,baseRevision=0
  const base=()=>({siteRevision,postId,baseRevision})
  const write=async (action:string,extra:object={})=>{
    const {body}=await run(req=>writeNews(req,siteId,{...base(),requestId:randomUUID(),action,...extra}))
    const saved=body as NewsReceipt
    postId=saved.postId
    baseRevision=saved.revision
  }
  const check=async (operation='publish')=>(await run(req=>writeNews(req,siteId,{
    ...base(),action:'check',operation,locales:['zh']}))).body as NewsCheck
  const publish=async (action='publish')=>write(action,{revisionSet:(await check(action)).revisionSet,locales:['zh']})
  const post=()=>db.findByID({collection:'posts',id:Number(postId),overrideAccess:false,context:{publicSiteScope:+siteId},
    depth:0,locale:'zh',fallbackLocale:false,draft:false,disableErrors:true})
  await assert.rejects(write('save',{draft:{...draft,body:{...draft.body,images:[{...images[0],revision:9}]}}}),{code:'INVALID_PLAN'})
  await write('save',{draft})
  assert.deepEqual((await read()).entries[0].draft,draft)
  assert.ok(!await post())
  await publish()
  const live=await post()
  assert.ok(live)
  assert.equal(live.content ?? '','')
  assert.equal(live.summary ?? '','')
  const project=()=>publicNewsBody(db,+siteId,live,'zh')
  const expected=images.map(row=>row.caption)
  assert.deepEqual((await project())?.images.map(row=>row.caption),expected)
  assert.deepEqual([...(await publicNewsMatches(db,+siteId,'zh','海报',[live]))],[live.id])
  assert.equal(await publicNewsBody(db,+siteId+1,live,'zh'),undefined)
  assert.equal(await publicNewsBody(db,+siteId,live,'en'),undefined)
  const updated={...draft,body:{...draft.body!,images:images.slice().reverse()}}
  await write('save',{draft:updated})
  assert.deepEqual((await project())?.images.map(row=>row.caption),expected)
  const uses=await withPreviewRead(await request(),req=>imageUsage(req,siteId,'zh',images[0].id))
  assert.deepEqual(uses.records.map(row=>[row.position,row.stage]),[['body','draft'],['body','published']])
  await publish()
  const second=await post()
  assert.ok(second)
  assert.deepEqual((await publicNewsBody(db,+siteId,second,'zh'))?.images.map(row=>row.caption),expected.reverse())
  await publish('withdraw')
  assert.ok(!await post())
  assert.equal(await publicNewsBody(db,+siteId,second,'zh'),undefined)
  await write('restore')
  assert.deepEqual((await read()).entries[0].draft,updated)
  assert.ok(!await post())
  await write('save',{draft:{...updated,body:{...updated.body,images:[]}}})
  await assert.rejects(check(),{code:'PUBLISH_BLOCKED'})
  await write('save',{draft:{...updated,body:{...updated.body,kind:'article'}}})
  await assert.rejects(check(),{code:'PUBLISH_BLOCKED'})
  const article={...updated,summary:'导语',content:'正文专有词',body:{...updated.body,kind:'article'}}
  await write('save',{draft:article})
  await publish()
  const third=await post()
  assert.ok(third)
  await write('save',{draft:{...article,content:'未公开文段'}})
  assert.deepEqual([...(await publicNewsMatches(db,+siteId,'zh','专有词',[third]))],[third.id])
  assert.equal((await publicNewsMatches(db,+siteId,'zh','未公开',[third])).size,0)
  assert.equal((await publicNewsMatches(db,+siteId,'zh','专有词',[second])).size,0)
  assert.equal((await publicNewsMatches(db,+siteId,'en','专有词',[third])).size,0)
  await publish('withdraw')
  assert.equal((await publicNewsMatches(db,+siteId,'zh','专有词',[third])).size,0)
},run=>{
  test('海报稿使用独立正文配图，保存、发布、排序、撤回和恢复遵守站点和版本边界',run)
  test('新旧新闻稿均兼容，未知字段、不安全网址、重复图片、漏存或错序不能通过',async ()=>{
    const {parseNews}=await import('../../src/lib/builder/news-input')
    const body:NewsBody={kind:'article',originalUrl:'https://www.gov.cn/',images:[
      {id:4,revision:1,caption:' 甲 '},{id:2,revision:5,caption:'乙'}]}
    const draft={...newNews(),slug:'test-article',content:'文字',body}
    const cmd={action:'save' as const,postId:null,baseRevision:0,siteRevision:1,draft}
    const parsed=parseNews(cmd)
    assert.equal(parsed.action,'save')
    if (parsed.action!=='save') return
    assert.equal(parsed.draft.summary,'文字')
    assert.ok(matchesInput(cmd,{draft:parsed.draft,terms:[]}))
    assert.ok(!matchesInput(cmd,{draft:{...parsed.draft,body:{...body,images:body.images.slice().reverse()}},terms:[]}))
    const {body:_,...legacy}=draft
    assert.ok(!matchesInput(cmd,{draft:{...legacy,summary:'文字'},terms:[]}))
    assert.doesNotThrow(()=>parseNews({...cmd,draft:legacy}))
    for (const change of [{kind:'hidden'},{originalUrl:'javascript:alert(1)'},{originalUrl:'http://localhost'},
      {images:[body.images[0],body.images[0]]},{images:[{...body.images[0],src:'foreign'}]},
      {images:[{...body.images[0],revision:0}]}])
      assert.throws(()=>parseNews({...cmd,draft:{...draft,body:{...body,...change}}}))
  })
})
