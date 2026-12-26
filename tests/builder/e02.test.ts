import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { fullGrant } from '../../src/access/policy'
import { moduleEnabled } from '../../src/access/publicSite'
import { directoryVisible, sameDirectory, usesComparison } from '../../src/lib/builder/legacy'
import { canWriteSite, expandModules } from '../../src/lib/site/context'
import { industryPagePath, listHref, pageRouteEnabled, readableAliasSlug, routeEnabled, slicePage, validPageSlug, validSlug } from '../../src/lib/site/routes'
import { checkTarget, snapshot, sqliteFixture, trace } from './sqlite-fixture'

async function competePair<T>(stage: string, operations: (() => Promise<T>)[], conflict: string) {
  const serial = process.env.QY_SQLITE_SERIES === '1'
  const results: PromiseSettledResult<T>[] = []
  if (serial) {
    for (const run of operations) results.push(...await Promise.allSettled([run()]))
  } else {
    results.push(...await Promise.allSettled(operations.map(run => run())))
  }
  const responses = results.map(r => r.status === 'fulfilled' ? 'ok' : r.reason?.code)
  trace(stage, { serial, responses })
  for (const r of results) {
    if (r.status === 'rejected' && r.reason?.code !== conflict &&
      (serial || r.reason?.code !== 'RETRY_LATER')) throw r.reason
  }
  return results
}

await sqliteFixture(import.meta.url, 'e02', async (dir, attach) => {
  assert.notEqual(process.env.NODE_ENV,'production')
  const databaseFile = join(dir,'hengyuan-demo.sqlite')
  const isolated = {
    PORTAL_PROFILE:'demo', PORTAL_DEMO_DIR:dir, DATABASE_URI:'file:'+databaseFile,
    PORTAL_MEDIA_DIR:join(dir,'uploads'), PAYLOAD_SECRET:randomBytes(40).toString('hex'),
    NEXT_PUBLIC_APP_URL:'https://e02.example.invalid', NEXT_TELEMETRY_DISABLED:'1',
  }
  Object.assign(process.env,isolated)
  checkTarget(dir,'hengyuan-demo.sqlite','uploads')
  const [{getPayload,createLocalReq},{default:config},{initializeFirstAdmin},store] = await Promise.all([
    import('payload'),import('../../src/payload.config'),import('../../src/lib/builder/first-user'),
    import('../../src/lib/builder/store'),
  ])
  const db = await getPayload({config})
  attach(db)
  await db.db.migrate()
  const { bindFounder } = await import('../../src/access/accounts')
  const { assignNewSite, creationOwner } = await import('../../src/lib/builder/site-lifecycle')
  const password = randomBytes(32).toString('hex')
  const create = (name:string) => initializeFirstAdmin(db,{email:name+'@example.invalid',
    displayName:name,password})
  const outcomes = await competePair('first-user',['one','two'].map(name=>()=>create(name)),'DENIED')
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1)
  await assert.rejects(create('three'), { code: 'DENIED' })
  const users = await db.find({collection:'users',overrideAccess:true,depth:0})
  assert.equal(users.totalDocs,1)
  assert.equal(users.docs[0].role,'super_admin')
  const { token } = await db.login({collection:'users',data:{email:users.docs[0].email,password}})
  assert.ok(token)
  const { user } = await db.auth({headers:new Headers({authorization:'JWT '+token})})
  assert.ok(user && user.collection === 'users' && '_sid' in user && user._sid)
  assert.equal(user.id,users.docs[0].id)
  const request = () => createLocalReq({user,locale:'zh',fallbackLocale:false},db)
  const seed = {user,locale:'zh' as const,fallbackLocale:false as const,depth:0,overrideAccess:false}
  const makeSite = async (slug:string) => {
    // The legacy Local API fixture still needs a real founder and an owner
    // in the creation transaction. Publication is a separate authorized write.
    const saved = await store.withBuilderTransaction(await request(),async tx=>{
      const owner = await creationOwner(tx,{},slug)
      const draft = await db.create({collection:'sites',...seed,req:tx,draft:true,
        data:{slug,name:slug,shortName:slug,theme:'industrial-blue-dark',designVersion:'legacy',
          listed:true,directoryGroup:null,siteStatus:'staging',_status:'draft'},
      })
      await bindFounder(tx,draft.id)
      const enterprise = await assignNewSite(tx,String(draft.id),owner)
      assert.match(enterprise,/^[1-9]\d*$/)
      assert.ok(canWriteSite(tx.user,draft.id,'site') && canWriteSite(tx.user,draft.id,'page'))
      return draft
    })
    const staged = await db.findByID({collection:'sites',id:saved.id,...seed,draft:true})
    assert.equal(staged._status,'draft')
    assert.equal(staged.siteStatus,'staging')
    await store.withBuilderTransaction(await request(),async tx=>{
      await store.expectRevision(tx,'site',saved.id,1)
      await db.update({collection:'sites',...seed,req:tx,id:saved.id,draft:false,
        data:{siteStatus:'active',_status:'published'},
      })
    })
    // A returned Local API object alone doesn't prove a row has committed.
    const stored = await db.findByID({collection:'sites',id:saved.id,...seed,draft:false})
    assert.equal(stored.id,saved.id)
    assert.ok(Number.isSafeInteger(stored.id) && stored.id>0)
    assert.equal(stored.slug,slug)
    assert.equal(stored.name,slug)
    assert.equal(stored.siteStatus,'active')
    assert.equal(stored._status,'published')
    assert.equal(await store.withBuilderTransaction(await request(),tx=>
      store.versionOfSite(tx,stored.id)),'legacy')
    return stored
  }
  const makePage = (site:number, slug:string, status:'draft'|'published') =>
    db.create({collection:'pages',...seed,draft:status==='draft',
      data:{site,title:slug,slug,isHome:false,_status:status},
    })
  const site = await makeSite('route-fixture-one')
  const durable = new DatabaseSync(databaseFile, {readOnly:true})
  try {
    const row = durable.prepare('SELECT id FROM sites WHERE slug=?').get(site.slug)
    const history = durable.prepare(`SELECT count(*) AS n, sum(version__status='draft') AS drafts,
      sum(version__status='published') AS published FROM _sites_v WHERE parent_id=?`).get(site.id)
    trace('first-site', {saved:site.id, persisted:row?.id, versions:history?.n})
    assert.equal(row?.id,site.id)
    assert.equal(history?.n,2)
    assert.equal(history?.drafts,1)
    assert.equal(history?.published,1)
  } finally { durable.close() }
  const otherSite = await makeSite('route-fixture-two')
  const { siteSwitches } = await import('../../src/lib/portal-data')
  const peers = await db.find({collection:'sites',user:null,overrideAccess:false,draft:false,depth:0,
    where:{id:{equals:otherSite.id}}})
  assert.deepEqual(siteSwitches(site,peers.docs).map(row=>row.slug),[otherSite.slug])
  const live = await makePage(site.id,'notes/live','published')
  const draft = await makePage(site.id,'notes/draft','draft')
  const left = await makePage(site.id,'notes/left','published')
  const right = await makePage(site.id,'notes/right','published')
  const otherPage = await makePage(otherSite.id,'notes/live','published')
  for (const row of [live,draft,left,right,otherPage]) {
    const stored = await db.findByID({req:await request(),collection:'pages',id:row.id,
      locale:'zh',fallbackLocale:false,depth:0,draft:row.id===draft.id,overrideAccess:false})
    assert.equal(stored.site,row.id===otherPage.id?otherSite.id:site.id)
    assert.equal(stored.slug,row.slug)
    assert.equal(stored._status,row.id===draft.id?'draft':'published')
  }
  const compete = async (siteId:number,pageId:number,slug:string,requestId:string) =>
    store.withBuilderTransaction(await request(),async tx=>{
      // The contender wins only after its immutable command receipt and the
      // route claim commit together, as in a controlled application write.
      const receipt = {actorId:user.id,requestId,operation:'fixture-path',inputHash:slug}
      assert.equal((await store.beginRequest(tx,receipt)).state,'claimed')
      await store.claimPath(tx,siteId,pageId,slug)
      await store.completeRequest(tx,{...receipt,siteId,result:{pageId}})
    })
  await assert.rejects(compete(site.id,left.id,'notes/live','path_live_conflict'),{code:'PATH_TAKEN'})
  await assert.rejects(compete(site.id,left.id,'notes/draft','path_draft_conflict'),{code:'PATH_TAKEN'})
  const heldPath = 'notes/entry'
  const contenders = [left,right]
  const paths = await competePair('path',contenders.map((page,index)=>
    ()=>compete(site.id,page.id,heldPath,'path_compete_'+index)),'PATH_TAKEN')
  assert.equal(paths.filter(r=>r.status==='fulfilled').length,1)
  const winner = contenders[paths.findIndex(r=>r.status==='fulfilled')]
  // Neither contender uses the held path as its stored page slug: these
  // checks exercise the unique route index, independent of page lookup.
  const reservation = (siteId:number,slug:string) => {
    // Use an independent durable read with a deterministically closed handle.
    const witness = new DatabaseSync(databaseFile, { readOnly:true })
    try {
      return witness.prepare('SELECT owner_key FROM route_claims WHERE normalized_key=?')
        .get(String(siteId)+':/'+slug)
    } finally { witness.close() }
  }
  assert.equal((await reservation(site.id,heldPath))?.owner_key,'page/'+winner.id)
  await assert.rejects(compete(site.id,draft.id,heldPath,'path_index_conflict'),{code:'PATH_TAKEN'})
  const winningKey = 'path_compete_'+contenders.indexOf(winner)
  for (const [index,page] of contenders.entries()) {
    const requestId = 'path_compete_'+index
    const receipt = await store.readRequest(await request(),{actorId:user.id,requestId})
    trace('race-receipt', { requestId, state:receipt?.state ?? null, result:receipt?.result ?? null })
    if (page===winner) assert.deepEqual(receipt?.result,{pageId:winner.id})
    else assert.equal(receipt,null)
  }
  trace('winner', { request:winningKey, page:winner.id, site:site.id, heldPath })
  const won = snapshot(databaseFile,winningKey,'bootstrap/first-user')
  assert.equal(won.users,1)
  assert.equal(won.revision,1)
  assert.equal(won.requests,1)
  assert.equal(won.results,1)
  trace('owner-replay', { request:'path_owner_replay', page:winner.id, heldPath })
  try {
    await compete(site.id,winner.id,heldPath,'path_owner_replay')
  } catch (error) {
    trace('owner-replay-error', { request:'path_owner_replay', code:(error as Error).message })
    throw error
  }
  const again = snapshot(databaseFile,'path_owner_replay','bootstrap/first-user')
  assert.equal(again.results,1)
  assert.equal(again.matching,1)
  assert.equal(again.requests,won.requests+1)
  assert.deepEqual((await store.readRequest(await request(),{actorId:user.id,requestId:'path_owner_replay'}))?.result,
    {pageId:winner.id})
  assert.equal(again.claims,won.claims)
  await compete(otherSite.id,otherPage.id,heldPath,'path_other_site')
  assert.equal((await reservation(site.id,heldPath))?.owner_key,'page/'+winner.id)
  assert.equal((await reservation(otherSite.id,heldPath))?.owner_key,'page/'+otherPage.id)
  trace('independent-sites', {first:site.id, second:otherSite.id, winner:winner.id, other:otherPage.id, heldPath})
  assert.equal((await reservation(site.id,winner.slug))?.owner_key,'page/'+winner.id)
  const claim = {actorId:user.id,requestId:'write_0001',operation:'fixture',inputHash:'one'}
  const req = await request()
  // A legitimate empty raw SELECT must not throw in the SQLite driver.
  assert.equal(await store.readRequest(req,claim),null)
  assert.equal(await store.getRevision(req,'page',101),1)
  const write = () => store.withBuilderTransaction(req,async tx=>{
    assert.equal((await store.beginRequest(tx,claim)).state,'claimed')
    await store.recordWrite(tx,'page',101,true,true)
    await store.completeRequest(tx,{...claim,siteId:site.id,result:{id:101}})
  })
  await assert.rejects(store.withBuilderTransaction(req,async tx=>{
    await store.beginRequest(tx,claim)
    await store.recordWrite(tx,'page',101,true,true)
    throw Error('ROLLBACK_FIXTURE')
  }),/ROLLBACK_FIXTURE/)
  assert.equal(await store.readRequest(req,claim),null)
  const counts = () => snapshot(databaseFile,claim.requestId,'page/101')
  const rolledBack = counts()
  assert.equal(rolledBack.matching,0)
  assert.equal(rolledBack.revision,null)
  await write()
  const committed = counts()
  assert.equal(committed.matching,1)
  assert.equal(committed.results,1)
  assert.equal(committed.revision,1)
  await store.withBuilderTransaction(req,async tx=>{
    const same = await store.beginRequest(tx,claim)
    assert.deepEqual(same,{state:'ready',result:{id:101}})
    assert.equal((await store.beginRequest(tx,{...claim,inputHash:'two'})).state,'conflict')
    trace('same-key', { request:claim.requestId, same, changed:'conflict' })
  })
  assert.deepEqual(counts(),committed)
  assert.equal((await store.readRequest(req,claim))?.state,'ready')
  // ON CONFLICT DO NOTHING RETURNING emits no row: keep the declared
  // error and rollback rather than replacing it with a driver TypeError.
  await assert.rejects(store.withBuilderTransaction(req,tx=>
    store.recordWrite(tx,'page',101,true,true)),{code:'STALE'})
  assert.equal(await store.getRevision(req,'page',101),1)
  await store.withBuilderTransaction(req,async tx=>{
    assert.equal((await store.beginRequest(tx,claim)).state,'ready')
    assert.equal((await store.beginRequest(tx,{...claim,inputHash:'two'})).state,'conflict')
    await store.expectRevision(tx,'page',101,1)
    await store.recordWrite(tx,'page',101,false,true)
  })
  assert.equal(await store.getRevision(req,'page',101),2)
  await assert.rejects(store.withBuilderTransaction(req,tx=>store.expectRevision(tx,'page',101,1)),{code:'STALE'})
  const final = counts()
  assert.equal(final.revision,2)
  assert.equal(final.results,1)
}, run => {
  test('T02-1: strict opt-in for v1, old sites are never upgraded by projection', () => {
    const old = Object.freeze({slug:'hytcl'})
    assert.equal(usesComparison(old),true)
    assert.equal(moduleEnabled(old,'downloads'),true)
    assert.equal(moduleEnabled(old,'investorRelations'),false)
    assert.equal(usesComparison({...old,designVersion:'v1'}),false)
    assert.equal(usesComparison({slug:'other',designVersion:'v1',catalogMode:'compare'}),true)
    assert.ok(Object.values(expandModules({designVersion:'v1'})).every(v => !v))
    assert.deepEqual(old,{slug:'hytcl'})
  })

  test('T02-2: page boundaries and return context', () => {
    for (const n of [53,51,201]) {
      const items = Array.from({length:n},(_,i) => i+1)
      const end = Math.ceil(n/12)
      assert.equal(slicePage(items,String(end)).docs.at(-1),n)
      assert.deepEqual(slicePage(items,String(end+1)).docs,[])
      for (const bad of ['0','-1','01','1.5','3e1','1/2','1 ',['4'],'9999999999999999999']) {
        assert.deepEqual(slicePage(items,bad).docs,items.slice(0,12))
      }
    }
    const filters = {q:'A&B',category:'c',use:'u',app:'a',page:'12',tab:'procurement',
      redirect:'//other.example.invalid',preview:'forbidden',signature:'forbidden'}
    assert.equal(listHref('alpha','products','en',filters),'/sites/alpha/products?lang=en&q=A%26B&category=c&use=u&app=a&page=12')
    assert.equal(listHref('alpha','products','zh',{grade:['A','A','bad\n','B','C']}),'/sites/alpha/products?grade=A&grade=B')
    assert.equal(listHref('alpha','news','zh',filters),'/sites/alpha/news?tab=procurement&q=A%26B&page=12')
    assert.equal(listHref('alpha','news','zh',{tab:'procurement',page:'12'}),'/sites/alpha/news?tab=procurement&page=12')
    assert.equal(listHref('alpha','news','zh',{}),'/sites/alpha/news')
    assert.equal(listHref('alpha','news','en',{...filters,lang:'zh',tab:'news',year:'2026',q:'碳 + A&B#1',grade:'A'}),
      '/sites/alpha/news?lang=en&tab=news&year=2026&q=%E7%A2%B3+%2B+A%26B%231&page=12')
    assert.equal(listHref('alpha','news','zh',{...filters,year:['2025','2026'],q:'A\nB'}),
      '/sites/alpha/news?tab=procurement&page=12')
    assert.equal(listHref('alpha','news','zh',{...filters,lang:'en',tab:['news','procurement'],year:'2026\r',
      q:'x'.repeat(129),page:['2','3']}),'/sites/alpha/news')
  })

  test('T02-3: writing a page never grants site maintenance or access to a different tenant', () => {
    const editor = {id:1,role:'site_editor',sites:[{id:12},'17']}
    assert.ok(canWriteSite(editor,12,'page'))
    assert.ok(!canWriteSite(editor,12,'site'))
    assert.ok(!canWriteSite(editor,18,'page'))
    assert.ok(canWriteSite({...editor,role:'site_admin'},'17','site'))
    assert.ok(!canWriteSite({...editor,role:'hr'},12,'page'))
    const manager = {id:2,role:'super_admin',accessPolicy:{
      version:1,frozen:false,grants:[fullGrant('manager','site_admin',10)]}}
    assert.ok(canWriteSite(manager,10,'site'))
    assert.ok(!canWriteSite(manager,'1e1','site'))
    assert.ok(!canWriteSite({role:'site_editor',sites:[12]},12,'page'))
    assert.ok(!canWriteSite(null,12,'site'))
  })

  test('T02-4: canonical route keys and reserved partitions', () => {
    assert.ok(validSlug('a'.repeat(48)))
    assert.ok(!validSlug('a'.repeat(49)))
    assert.ok(validPageSlug('notes/2025/vol-5/part-2',false))
    const legacy = 'journal/2025/vol-5/part-2'
    assert.ok(pageRouteEnabled({designVersion:'legacy'},legacy,false))
    assert.ok(!validPageSlug(legacy,false))
    assert.ok(!readableAliasSlug(legacy))
    assert.ok(industryPagePath('journal/vol-5',{featureKind:'journalIssue'}))
    assert.ok(!industryPagePath('journal/vol-5',{}))
    assert.ok(validPageSlug('home',true))
    for (const bad of ['site/../x','x%2fy','a//b','A','a--b','a/b/c/d/e','home','home/x','sites','admin/x',
      'api','products/detail','news','careers','downloads','certificates','ir','support','suppliers',
      'journal/vol-5','applications/demo','research/demo','procurement','procurement/demo','tour','members']) {
      assert.ok(!validPageSlug(bad,false),bad)
    }
  })

  test('T02-5: not listed does not disable a module; news and procurement, prices and products stay separate', () => {
    const site = {designVersion:'v1',listed:false,enabledModules:{procurement:true,prices:true}}
    assert.ok(!directoryVisible(site))
    assert.ok(routeEnabled(site,'products'))
    assert.ok(!routeEnabled(site,'products/one'))
    assert.ok(routeEnabled(site,'news') && routeEnabled(site,'procurement'))
    assert.ok(!moduleEnabled(site,'news'))
    const listed = {...site,listed:true,directoryGroup:'group-a'}
    assert.ok(!sameDirectory(site,listed))
    assert.ok(sameDirectory(listed,{...listed}))
    assert.ok(!sameDirectory(listed,{...listed,directoryGroup:'group-b'}))
    assert.ok(!sameDirectory({...site,listed:true},{...site,listed:true}))
  })

  test('T02-4: isolated SQLite bootstrap, duplicate paths, failed receipts and stale revisions', run)

  test('Directory only offers English for a named site with a unique live translated home', async () => {
    const { englishDirectory } = await import('../../src/lib/site/directory-language')
    const { directoryPage, memberTargets } = await import('../../src/lib/site/operation-lists')
    const site = {id:4,slug:'pilot',directoryGroup:'g',listed:true,designVersion:'v1',siteStatus:'active',
      _status:'published',updatedAt:'version-1',enabledModules:{bilingual:true},name:'测试站点',shortName:'测试'}
    const source = {...site,id:3,slug:'group'}
    const label = {...site,name:'Pilot site',shortName:'Pilot'}
    const home = {site:4,_status:'published',title:'Welcome',isHome:true,pageRole:'home',slug:'home'}
    function target(labels=[label],pages=[home]) {
      const directory = englishDirectory([site],labels,pages)
      assert.deepEqual(memberTargets(source,directory,'en'),[])
      return directoryPage(directory,'1','en').docs[0]
    }
    assert.equal(target().href,'/sites/pilot?lang=en')
    assert.equal(target().name,'Pilot site')
    for (const fallback of [target([]),target([{...label,shortName:'\u200b'}]),target([{...label,updatedAt:'version-2'}]),
        target([label],[]),target([label],[home,home]),target([label],[{...home,site:5}]),
        target([label],[{...home,title:''}]),target([label],[{...home,_status:'draft'}])]) {
      assert.equal(fallback.href,'/sites/pilot')
      assert.equal(fallback.name,'测试站点')
    }
    assert.equal(site.enabledModules.bilingual,true)
  })
})
