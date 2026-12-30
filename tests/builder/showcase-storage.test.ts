import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import type { Showcase } from '../../src/lib/design/showcase'
import { checkTarget, sqliteFixture } from './sqlite-fixture'

type Locale = 'zh' | 'en'
type Row = { id:string; blockKey:string; title?:string; body?:string; showcase?:Showcase | null }
type Studio = { revision:number; imageBasis:string; editableLayout:boolean; canArrange:boolean;
  fields:{ title:string; layout:Row[] } }

// Exercise the real tenant, page editor and publication routes in-process.
// The owner process is short-lived so Windows can release every SQLite handle.
await sqliteFixture(import.meta.url,'e05',async (dir,attach) => {
  assert.ok(!Object.keys(process.env).some(k => /^(PORTAL_|PAYLOAD_|NEXT_PUBLIC_|DATABASE_URI$)/.test(k)))
  assert.ok(!readdirSync('.').some(name => name.startsWith('.env') && name !== '.env.example'))
  const origin = 'https://layout.example.invalid'
  Object.assign(process.env,{
    NODE_ENV:'production',PORTAL_PROFILE:'production',PORTAL_BUILDER_V1:'1',
    NEXT_PUBLIC_APP_URL:origin,NEXT_TELEMETRY_DISABLED:'1',PAYLOAD_SECRET:randomBytes(32).toString('hex'),
    DATABASE_URI:'file:'+join(dir,'e05.sqlite'),PORTAL_MEDIA_DIR:join(dir,'media'),
  })
  checkTarget(dir,'e05.sqlite','media')
  const init = spawnSync(process.execPath,['--import','tsx','scripts/init-production.ts'],{
    encoding:'utf8',env:process.env,timeout:120_000,
  })
  assert.equal(init.status,0,'Isolated migration failed: '+(init.stderr || init.signal || init.status))
  assert.match(init.stdout,/PORTAL_INIT_COMPLETE/)
  const { getPayload } = await import('payload')
  const { default:config } = await import('../../src/payload.config')
  const db = await getPayload({config})
  attach(db)
  const { sql } = await import('@payloadcms/db-sqlite')
  for (const table of ['pages_blocks_intro_locales','_pages_v_blocks_intro_locales']) {
    const columns = await db.db.drizzle.all<{name:string;type:string}>(sql`SELECT name,type FROM pragma_table_info(${table})`)
    assert.equal(columns.find(c=>c.name==='showcase')?.type.toLowerCase(),'text')
  }
  const { initializeFirstAdmin } = await import('../../src/lib/builder/first-user')
  const http = await import('../../src/app/(frontend)/api/builder/v1/[...segments]/route')
  const { getPublicSitePage } = await import('../../src/lib/site/queries')
  const email = 'editor@example.invalid', password = randomBytes(28).toString('hex')
  await initializeFirstAdmin(db,{email,password,displayName:'隔离测试人员'})
  const {token} = await db.login({collection:'users',data:{email,password}})
  assert.ok(token)
  let session = ''
  async function send(method:'GET'|'POST'|'PATCH',path:string,data?:object,status=200) {
    const response = await http[method](new Request(origin+'/api/builder/v1/'+path,{
      method,headers:{origin,authorization:'JWT '+token,...(method==='GET' && path==='sites'
        ? {} : {'x-builder-session':session}),'content-type':'application/json','x-portal-action':'builder'},
      ...(data && {body:JSON.stringify(data)}),
    }),{params:Promise.resolve({segments:path.split('/')})})
    const body = await response.json()
    assert.equal(response.status,status,method+' '+path+' '+JSON.stringify({code:body.code,issues:body.issues}))
    return body
  }
  async function refresh() {
    session = (await send('GET','sites')).sessionScope
    assert.ok(session)
  }
  await refresh()
  for (const bilingual of [false,true]) {
    const slug = bilingual ? 'layout-dual' : 'layout-single'
    const locales:Locale[] = bilingual ? ['zh','en'] : ['zh']
    const created = await send('POST','sites',{requestId:randomUUID(),plan:{
      schemaVersion:'1.0',site:{name:'版式测试 '+slug,shortName:'版式测试',slug,primaryLocale:'zh',locales,
        starterKey:'blank',theme:'enterprise-navy',catalogMode:'standard',modules:[]},
      pages:[{key:'home',slug:'home',role:'home',leadMode:'story',title:'测试首页',
        blocks:[{key:'lead',type:'intro',variant:'text',title:'测试标题',body:'测试内容'}]}],
      navigation:[],
    }},201)
    await refresh()
    const page:string = created.pageIds.home, site:string = created.siteId
    const root = 'sites/'+site+'/'
    const read = async (locale:Locale):Promise<Studio> => {
      const doc:Studio = await send('GET',root+'pages/'+page+'/'+locale)
      assert.ok(doc.canArrange && doc.editableLayout)
      assert.equal(doc.fields.layout[0].blockKey,'lead')
      return doc
    }
    async function edit(locale:Locale,patch:Partial<Row>,status=200) {
      const {revision,imageBasis,fields} = await read(locale)
      const row = {...fields.layout[0],...patch}
      const saved = await send('PATCH','pages/'+page+'/draft',{requestId:randomUUID(),locale,
        baseRevision:revision,imageBasis,changes:{title:fields.title || 'Test page',layout:[row]}},status)
      if (status===200) assert.equal(saved.revision,revision+1)
      return saved
    }
    async function publish(first:boolean) {
      const targets = [...(first ? [{kind:'site',id:site}] : []),{kind:'page',id:page}]
      const plan = {scope:first?'first':'page',targets,locales}
      const check = await send('POST',root+'check',plan)
      assert.equal(check.canPublish,true,JSON.stringify(check.issues))
      await send('POST',root+'publish',{...plan,requestId:randomUUID(),locales:check.affectedLocales,revisionSet:check.revisionSet})
    }
    async function published(locale:Locale,expected:Showcase | null) {
      const visitor = await getPublicSitePage(slug,'home',locale)
      assert.ok(visitor && visitor.publicPageId===+page)
      const row = visitor.page.layout[0] as Row
      assert.equal(row.blockKey,'lead')
      assert.deepEqual(row.showcase ?? null,expected)
      const [saved] = await db.db.drizzle.all<{showcase:string | null}>(sql`
        SELECT l.showcase FROM pages_blocks_intro b JOIN pages_blocks_intro_locales l ON l._parent_id=b.id
        WHERE b._parent_id=${+page} AND b.block_key='lead' AND l._locale=${locale}`)
      assert.ok(saved)
      assert.deepEqual(saved.showcase===null ? null : JSON.parse(saved.showcase),expected)
    }
    const zh:Showcase = {kind:'cover',eyebrow:'中文',button:'查看',splitAt:2}
    const en:Showcase = {kind:'cover',eyebrow:'English',button:'Explore',splitAt:4}
    const changed:Showcase = {kind:'feature',caption:'更新后的说明',initial:1}
    assert.equal((await read('zh')).fields.layout[0].showcase,undefined)
    await edit('zh',{showcase:zh})
    assert.deepEqual((await read('zh')).fields.layout[0].showcase,zh)
    if (bilingual) {
      await send('PATCH',root+'draft',{requestId:randomUUID(),baseRevision:created.revision,locale:'en',
        changes:{name:'Example site',shortName:'Example'}})
      assert.equal((await read('en')).fields.layout[0].showcase,undefined)
      await edit('en',{title:'Test heading',body:'Test content',showcase:en})
      assert.deepEqual((await read('zh')).fields.layout[0].showcase,zh)
      assert.deepEqual((await read('en')).fields.layout[0].showcase,en)
    }
    await publish(true)
    await published('zh',zh)
    if (bilingual) await published('en',en)
    const stamps = await db.db.drizzle.all<{id:number;lang:string;showcase:string}>(sql`
      SELECT v.id,l._locale AS lang,l.showcase FROM _pages_v v
      JOIN _pages_v_blocks_intro b ON b._parent_id=v.id
      JOIN _pages_v_blocks_intro_locales l ON l._parent_id=b.id
      WHERE v.parent_id=${+page} AND v.version__status='published' AND b.block_key='lead' ORDER BY v.id DESC`)
    assert.ok(stamps.length)
    for (const locale of locales) {
      const stamp = stamps.find(s=>s.id===stamps[0].id && s.lang===locale)
      assert.ok(stamp)
      assert.deepEqual(JSON.parse(stamp.showcase),locale==='zh'?zh:en)
    }
    const versionId = String(stamps[0].id)
    const before = await read('zh')
    const bad = await edit('zh',{showcase:{kind:'contact',contacts:['complaint']}},422)
    assert.equal(bad.code,'INVALID_PLAN')
    assert.equal((await read('zh')).revision,before.revision)
    await edit('zh',{showcase:changed})
    await published('zh',zh)
    if (bilingual) assert.deepEqual((await read('en')).fields.layout[0].showcase,en)
    await publish(false)
    await published('zh',changed)
    const current = await read('zh')
    const restore = await send('POST',root+'restore',{requestId:randomUUID(),scope:'page',objectId:page,
      versionId,baseRevision:current.revision},bilingual ? 409 : 200)
    if (bilingual) {
      // The existing bilingual recovery contract refuses historical layout changes.
      assert.equal(restore.code,'STALE')
      assert.equal(restore.issues[0]?.path,'/scope')
      assert.equal((await read('zh')).revision,current.revision)
      assert.deepEqual((await read('zh')).fields.layout[0].showcase,changed)
      await edit('en',{showcase:null})
      assert.equal((await read('en')).fields.layout[0].showcase,undefined)
      assert.deepEqual((await read('zh')).fields.layout[0].showcase,changed)
      await published('en',en)
      await publish(false)
      await published('en',null)
      await published('zh',changed)
    } else {
      assert.deepEqual((await read('zh')).fields.layout[0].showcase,zh)
      await published('zh',changed)
      // Older clients may omit the new field when only editing the copy.
      await edit('zh',{showcase:undefined,body:'仅更新正文'})
      assert.deepEqual((await read('zh')).fields.layout[0].showcase,zh)
      await publish(false)
      await published('zh',zh)
    }
  }
},run => test('通用页面版式经真实迁移、草稿、发布、恢复，中文与英文独立保存',{timeout:180_000},run))
