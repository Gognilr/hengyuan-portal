import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { test } from 'node:test'
import { can, fullGrant, siteIds, validGrant } from '../../src/access/policy'
import { isPlatformSuperAdmin, siteManagement } from '../../src/access/site-management'
import { moduleKeys } from '../../src/lib/site/module-catalog'
import { validReview } from '../../src/lib/builder/settings-contract'
import { checkTarget, sqliteFixture } from './sqlite-fixture'

await sqliteFixture(import.meta.url, 'e02', async (dir, attach) => {
  const file = 'hengyuan-demo.sqlite'
  Object.assign(process.env, {
    NODE_ENV:'test', PORTAL_PROFILE:'demo', PORTAL_DEMO_DIR:dir, DATABASE_URI:'file:' + join(dir,file),
    PORTAL_MEDIA_DIR:join(dir,'uploads'), PAYLOAD_SECRET:randomBytes(40).toString('hex'), PORTAL_BUILDER_V1:'1',
    NEXT_PUBLIC_APP_URL:'https://settings.example.invalid', NEXT_TELEMETRY_DISABLED:'1',
  })
  checkTarget(dir,file,'uploads')
  const { createLocalReq, getPayload } = await import('payload')
  const config = await (await import('../../src/payload.config')).default
  const db = await getPayload({config:{...config,typescript:{...config.typescript,autoGenerate:false},
    admin:{...config.admin,importMap:{...config.admin.importMap,autoGenerate:false}}}})
  attach(db)
  await db.db.migrate()
  const { initializeFirstAdmin } = await import('../../src/lib/builder/first-user')
  const { assignNewSite, creationOwner } = await import('../../src/lib/builder/site-lifecycle')
  const { bindFounder } = await import('../../src/access/accounts')
  const { currentAccount } = await import('../../src/access/current')
  // A production cold start can initialize Payload via a different Next
  // entry point than the one later serving the builder command.
  const hookModule = (name: string) => import(new URL('../../src/access/' + name + '.ts?hook', import.meta.url).href)
  const hooks: typeof import('../../src/access/current') = await hookModule('current')
  const policy: typeof import('../../src/access/policy') = await hookModule('policy')
  const access: typeof import('../../src/access/tenantAccess') = await hookModule('tenantAccess')
  const { withStudioAction } = await import('../../src/access/tenantAccess')
  assert.notEqual(hooks.currentAccount, currentAccount)
  assert.notEqual(policy.siteIds, siteIds)
  assert.notEqual(access.withStudioAction, withStudioAction)
  const { withBuilderTransaction, expectRevision } = await import('../../src/lib/builder/store')
  const { runBuilderCommand } = await import('../../src/lib/builder/commands')
  const first = { email:'owner@example.invalid', password:randomBytes(24).toString('hex') }
  await initializeFirstAdmin(db, {...first,displayName:'创建人'})
  async function requestFor(data: typeof first) {
    const {token} = await db.login({collection:'users',data})
    const {user} = await db.auth({headers:new Headers({authorization:'JWT ' + token})})
    assert.ok(user)
    return () => createLocalReq({user,locale:'zh',fallbackLocale:false}, db)
  }
  const ownerRequest = await requestFor(first)
  const second = { email:'manager@example.invalid', password:randomBytes(24).toString('hex') }
  await db.create({collection:'users', data:{...second,role:'super_admin',displayName:'管理人'}})
  const request = await requestFor(second)
  const observer = { email:'observer@example.invalid', password:randomBytes(24).toString('hex') }
  await db.create({collection:'users', data:{...observer,role:'site_editor',displayName:'未授权人员'}})
  const other = await requestFor(observer)
  const slug = 'managed-site'
  const siteId = await withBuilderTransaction(await ownerRequest(), async req => {
    const owner = await creationOwner(req,{},slug)
    const draft = await db.create({collection:'sites',req,overrideAccess:false,draft:true,locale:'zh',depth:0,
      data:{slug,name:slug,shortName:slug,theme:'industrial-blue-dark',designVersion:'v1',catalogMode:'standard',
        themeVersion:1,primaryLocale:'zh',enabledModules:Object.fromEntries(moduleKeys.map(k => [k,k === 'news'])),
        siteStatus:'staging',_status:'draft'}})
    await bindFounder(req,draft.id)
    await assignNewSite(req,String(draft.id),owner)
    return String(draft.id)
  })
  await withBuilderTransaction(await ownerRequest(),async req => {
    await expectRevision(req,'site',siteId,1)
    await db.update({collection:'sites',id:+siteId,req,overrideAccess:false,draft:false,locale:'zh',
      data:{siteStatus:'active',_status:'published'}})
  })
  await withBuilderTransaction(await request(), async req => {
    const otherRequest = await other()
    const sameUser = await request()
    assert.deepEqual(policy.siteIds(req.user), [])
    for (const actor of [await hooks.currentAccount(req),await currentAccount(sameUser)]) {
      assert.deepEqual(policy.siteIds(actor), [+siteId])
      assert.deepEqual(siteIds(actor), [+siteId])
      assert.ok(can(actor,'edit',siteId,'pages') && policy.can(actor,'publish',siteId,'pages'))
      assert.ok(!can(actor,'publish',+siteId + 1,'pages'))
    }
    assert.deepEqual(policy.siteIds(await hooks.currentAccount(otherRequest)), [])
    await withStudioAction(req, 'restore', async () => {
      assert.equal(access.isRestoreAction(req), true)
      assert.equal(access.isRestoreAction(sameUser), false)
      assert.equal(access.isRestoreAction(otherRequest), false)
    })
    assert.equal(access.isRestoreAction(req), false)
    assert.deepEqual(siteIds(otherRequest.user), [])
  })
  const bootstrap = await runBuilderCommand(await request(),'GET',['workbench'],null,null)
  const scope = bootstrap.body.sessionScope
  const action = async (verb:string, key:string, body:object = {}) =>
    runBuilderCommand(await request(),verb,['sites',siteId,key],body,scope)
  const review = async () => {
    const {body} = await action('GET','managed-settings')
    assert.ok('settings' in body && validReview(body.settings,siteId))
    const { permissions } = (body as unknown as { site:{permissions:Record<string,boolean>} }).site
    assert.ok(permissions.configure && permissions.publish)
    assert.ok(permissions.edit && permissions.preview && permissions.singlePage && permissions.createPage)
    assert.ok(permissions.upload && permissions.withdraw && permissions.history && permissions.restoreAppearance)
    return body.settings
  }
  const before = await review()
  const command = {requestId:randomUUID(),baseRevision:before.revision,section:'profile',locale:'zh',
    changes:{shortName:'修改后的名称'}}
  assert.equal((await action('PATCH','settings',command)).status,200)
  const changed = await review()
  assert.equal(changed.draft.profile.zh.shortName,command.changes.shortName)
  assert.deepEqual(changed.current,before.current)
  const effective = (await action('GET','effective-settings')).body
  assert.ok('current' in effective && !('draft' in effective))
  assert.deepEqual(effective.current,before.current)
  const {revision,current,draft,locales,dependencies} = changed
  assert.deepEqual(changed.blockers,[])
  const publication = {requestId:randomUUID(),baseRevision:revision,current,draft,locales,dependencies}
  assert.equal((await action('POST','settings-publish',publication)).status,200)
  assert.deepEqual((await review()).current,draft)
  assert.equal((await runBuilderCommand(await request(),'GET',['requests',publication.requestId],null,scope)).status,200)
  const created = await action('POST','pages',{requestId:randomUUID(),baseRevision:(await review()).revision,
    title:'临时页',slug:'ordinary'})
  assert.equal(created.status,200)
  const { pageIds, revision:baseRevision } = created.body as unknown as {pageIds:{page:string};revision:number}
  const pageId = pageIds.page
  const changes = {title:'发布后的页面', layout:[{blockType:'intro',blockKey:'lead',variant:'text',version:1,
    hidden:false,title:'跨站编辑验证',body:'由另一名超级管理员写入并发布。'}]}
  const edit = {requestId:randomUUID(),baseRevision,locale:'zh',changes}
  const saved = await runBuilderCommand(await request(),'PATCH',['pages',pageId,'draft'],edit,scope)
  assert.equal(saved.status,200)
  const page = (draft:boolean) => db.findByID({collection:'pages',id:+pageId,locale:'zh',depth:0,draft})
  assert.equal((await page(true)).title,changes.title)
  assert.notEqual((await page(false))._status,'published')
  const plan = {scope:'page',targets:[{kind:'page',id:pageId}],locales:['zh']}
  const checked = (await action('POST','check',plan)).body
  assert.ok('canPublish' in checked && checked.canPublish && 'revisionSet' in checked,JSON.stringify(checked))
  assert.equal((await action('POST','publish',{...plan,requestId:randomUUID(),revisionSet:checked.revisionSet})).status,200)
  const visible = await page(false)
  assert.equal(visible._status,'published')
  assert.equal(visible.title,changes.title)
  assert.deepEqual(siteIds(await currentAccount(await request())),[+siteId])
  const otherScope = (await runBuilderCommand(await other(),'GET',['workbench'],null,null)).body.sessionScope
  await assert.rejects(runBuilderCommand(await other(),'PATCH',['pages',pageId,'draft'],
    {...edit,requestId:randomUUID()},otherScope),{code:'DENIED'})
  assert.deepEqual(siteIds(await currentAccount(await other())),[])
}, run => {
  test('有效超管可直接编辑和发布其他创建人的配置与页面，未授权人员仍隔离',run)
  test('站点接入、部署和切换分别授权，旧角色、撤权或冻结不能代替授权', () => {
    const lifecycle = fullGrant('ops','lifecycle')
    const accounts = fullGrant('accounts','accounts')
    const administrator = {id:5,role:'super_admin'}
    const assigned = {...administrator,accessPolicy:{version:1,frozen:false,grants:[lifecycle,accounts]}}
    for (const actor of [administrator,assigned]) {
      assert.ok(isPlatformSuperAdmin(actor))
      assert.ok(Object.values(siteManagement(actor,99)).every(Boolean))
      assert.ok(!Object.values(siteManagement(actor,'0')).some(Boolean))
      assert.ok(!can(actor,'edit',99,'pages') && !can(actor,'publish',99,'pages') && !can(actor,'receive',99,'inquiry'))
    }
    for (const grants of [[],[lifecycle],[accounts],[accounts,{...lifecycle,expiresAt:'2020-01-01T00:00:00Z'}]]) {
      const user = {...assigned,accessPolicy:{...assigned.accessPolicy,grants}}
      assert.equal(isPlatformSuperAdmin(user),false)
      assert.equal(siteManagement(user,9).configure,false)
    }
    assert.equal(siteManagement({...assigned,accessPolicy:{...assigned.accessPolicy,frozen:true}},9).read,false)
    assert.deepEqual(siteManagement({...assigned,role:'site_editor'},9),
      {superAdmin:false,read:true,configure:false,domain:false,certificate:false,deploy:false,switchTraffic:false})
    for (const action of ['domain','certificate','deploy','switchTraffic'] as const) {
      const grant = {...fullGrant('edge','site_access',9),actions:[action]}
      assert.ok(validGrant(grant) && !validGrant({...grant,objectId:1,resource:'sites'}))
      const user = {id:4,role:'site_editor',accessPolicy:{version:1,frozen:false,grants:[grant]}}
      assert.deepEqual(Object.entries(siteManagement(user,9)).filter(([,v]) => v).map(([k]) => k),['read',action])
      assert.ok(!Object.values(siteManagement(user,10)).some(Boolean))
      assert.ok(!can(user,'publish',9,'sites') && !can(user,'configure',9,'sites'))
    }
  })
})
