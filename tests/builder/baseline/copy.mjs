// Internal copy-only fixture. No database argument, no access to the original seed via Payload.
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const mode = process.argv[2]
const env = process.env
const root = realpathSync(env.PORTAL_DEMO_DIR)
const container = dirname(root)
const db = join(root, 'hengyuan-demo.sqlite')
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex')
assert.ok(['about','z2'].includes(mode) && basename(root) === mode && env.PORTAL_DEMO_DIR === root)
assert.ok(dirname(container) === realpathSync(tmpdir()) && /^hy-e01-[a-z\d_-]{8}$/.test(basename(container)))
for (const dir of [container, root]) {
  const s = lstatSync(dir)
  assert.ok(s.isDirectory() && s.uid === process.getuid() && !(s.mode & 0o077))
}
assert.equal(env.PORTAL_PROFILE, 'demo')
assert.equal(env.NODE_ENV, 'production')
assert.equal(env.NEXT_PUBLIC_APP_URL, 'http://127.0.0.1:3000')
assert.equal(env.DATABASE_URI, pathToFileURL(db).href)
assert.equal(env.PORTAL_MEDIA_DIR, join(root, 'media'))
assert.ok(lstatSync(db).isFile() && lstatSync(db).nlink === 1 && digest(db) === env.E01_COPY_SHA)
const input = new DatabaseSync(db, { readOnly:true })
try {
  assert.deepEqual(input.prepare('SELECT slug FROM sites ORDER BY slug').all().map(s => s.slug), ['g0-carbon','g0-materials'])
  assert.deepEqual(input.prepare('SELECT email FROM users').all().map(s => s.email), ['g0-admin@example.invalid'])
} finally { input.close() }

const { createLocalReq, getPayload } = await import('payload')
const { default:config } = await import('../../../src/payload.config.ts')
const { accountView, changeAccount } = await import('../../../src/access/accounts.ts')
const payload = await getPayload({config})
try {
  async function login(data) {
    const {token} = await payload.login({collection:'users',data})
    assert.ok(token)
    const {user} = await payload.auth({headers:new Headers({authorization:'JWT '+token})})
    assert.ok(user?._sid && user.email===data.email)
    return {token,actor:{user,overrideAccess:false,depth:0}}
  }
  const {actor:admin} = await login({email:'g0-admin@example.invalid',password:env.PORTAL_DEMO_ADMIN_PASSWORD})
  delete env.PORTAL_DEMO_ADMIN_PASSWORD
  const local = () => createLocalReq({user:admin.user},payload)
  const directory = async () => accountView(await local())
  const initial = await directory()
  assert.equal(initial.actorId,admin.user.id)
  assert.equal(initial.accounts.length,1)
  assert.equal(initial.accounts[0].legacyRole,'super_admin')
  assert.ok(initial.manage && initial.security)
  const list = async (collection,as) => (await payload.find({collection,...as,pagination:false,limit:0})).docs
  // The active platform administrator sees the full inventory without per-site grants.
  const managed = await list('sites',admin)
  assert.deepEqual(managed.map(s=>s.id).sort(),initial.sites.map(s=>s.id).sort())
  const visitor = {overrideAccess:false,depth:0}
  const sites = await list('sites',visitor)
  assert.deepEqual(sites.map(s=>s.slug).sort(),['g0-carbon','g0-materials'])
  assert.deepEqual(sites.map(s=>s.id).sort(),initial.sites.map(s=>s.id).sort())
  const site = sites.find(s => s.slug === 'g0-carbon').id
  const summary = {
    sites:sites.map(s => ({slug:s.slug, status:s.siteStatus, state:s._status,
      theme:s.theme, modules:s.enabledModules})),
    pages:(await list('pages',visitor)).map(p => ({site:p.site, path:p.slug, state:p._status,
      blocks:(p.layout ?? []).map(b => b.blockType)})),
  }
  assert.deepEqual(summary.pages.map(p=>p.site).sort(),sites.map(s=>s.id).sort())
  // An invitation has no effective role. Bind each duty through the live
  // administrator's versioned account service, then log in as the grantee.
  async function invite(role, grants) {
    const data = {email:role+'@example.invalid',password:randomBytes(28).toString('hex')}
    const invited = await payload.create({collection:'users',...admin,
      data:{...data,displayName:'合成角色 '+role,role,sites:[site]}})
    const snapshot = async () => {
      const view = await directory()
      const row = view.accounts.find(u=>u.id===invited.id)
      assert.ok(row && row.email===data.email && !row.legacyRole && !row.frozen)
      return {row,sessionScope:view.sessionScope}
    }
    let current = await snapshot()
    assert.equal(current.row.version,1)
    assert.deepEqual(current.row.grants,[])
    if (role === 'site_admin') {
      const {actor:unassigned} = await login(data)
      await assert.rejects(list('sites',unassigned),{status:403})
      await assert.rejects(list('inquiries',unassigned),{status:403})
    }
    const expected = []
    for (const fields of grants) {
      const grant = {site,...fields}
      await changeAccount(await local(),{sessionScope:current.sessionScope,action:'bind',grant,
        target:invited.id,version:current.row.version,requestId:randomUUID(),reason:'E01 隔离站点角色样本'})
      expected.push(grant)
      current = await snapshot()
      assert.equal(current.row.version,expected.length+1)
      assert.deepEqual(current.row.grants.map(({id,...scope})=>{assert.ok(id);return scope}),expected)
    }
    const principal = await login(data)
    assert.equal(principal.actor.user.id,invited.id)
    assert.equal(current.row.grants[0].duty,role)
    return {...principal,role:current.row.grants[0].duty}
  }
  const manager = await invite('site_admin',[
    {duty:'site_admin',actions:['read','configure']},
    {duty:'site_editor',resource:'pages',actions:['read','edit']},
    {duty:'publisher',resource:'pages',actions:['publish']},
    ...(mode==='z2' ? [
      {duty:'site_editor',resource:'posts',actions:['read','edit']},
      {duty:'site_editor',resource:'products',actions:['read','edit']},
      {duty:'publisher',resource:'products',actions:['publish']},
      {duty:'uploader',actions:['read','upload']},
    ] : []),
  ])
  const {actor} = manager
  assert.deepEqual((await list('sites',actor)).map(s=>s.id),[site])
  assert.deepEqual((await list('pages',actor)).map(p=>p.site),[site])
  if (mode === 'about') {
    const article = await payload.create({collection:'pages',...actor,locale:'zh',
      data:{site,title:'关于样本',slug:'about',isHome:false,_status:'published',layout:[
        {blockType:'editorialSplit',heading:'图文基线',body:'仅供隔离测量，不代表企业信息。'},
      ]}})
    summary.about = {slug:article.slug, blocks:article.layout.map(b => b.blockType)}
  } else {
    const roles = ['site_admin','site_editor','business','hr','procurement','compliance']
    const business = await invite('business',[{duty:'business',actions:['receive','claim','process','attachment']}])
    const members = [manager,business]
    for (const duty of ['site_editor','hr','procurement','compliance']) {
      members.push(await invite(duty,duty==='site_editor'
        ? ['pages','posts','products'].map(resource=>({duty,resource,actions:['read','edit','preview']}))
        : [{duty,actions:duty==='procurement' ? ['receive','process','attachment']
          : ['receive','process','claim','attachment']}]))
    }
    const final = await directory()
    assert.deepEqual(final.accounts.map(u=>u.id).sort(),[admin.user.id,...members.map(m=>m.actor.user.id)].sort())
    summary.roles = final.accounts.map(u=>u.legacyRole ?? u.grants[0].duty).sort()
    assert.deepEqual(summary.roles,[...roles,'super_admin'].sort())
    await payload.create({collection:'posts',...actor,draft:true,data:{site,title:'合成草稿',
      category:'company_news',slug:'synthetic-draft',summary:'仅供测试',content:'草稿，不公开。',
      _status:'draft',publishedAt:'2026-01-01T00:00:00Z'}})
    const legacy = await payload.create({collection:'pages',...actor,locale:'zh',
      data:{site,title:'原始版本',slug:'legacy',isHome:false,_status:'published',
        layout:[{blockType:'ctaBanner', heading:'历史入口', primaryLabel:'了解', primaryHref:'/products'}]}})
    await payload.update({collection:'pages',...actor,id:legacy.id,locale:'zh',
      data:{title:'第二版本',_status:'published'}})
    const history = await payload.findVersions({collection:'pages',...actor,locale:'zh',
      where:{parent:{equals:legacy.id}},limit:20})
    summary.versions = history.docs.map(({id,version}) => ({id, title:version.title,
      path:version.slug, state:version._status, layout:version.layout?.map(b=>({type:b.blockType,id:b.id}))}))
    assert.ok(['原始版本','第二版本'].every(t=>summary.versions.some(v=>v.title===t &&
      v.layout?.some(b=>b.type==='ctaBanner' && b.id===legacy.layout[0].id))))
    const pdf = join(root,'source.pdf')
    const hash = digest(pdf)
    const original = await payload.create({collection:'media',...actor,filePath:pdf,
      data:{site,alt:'合成原件',visibility:'private',purpose:'editorial'}})
    const {downloadOriginal} = await import('../../../src/lib/trust/download.ts')
    const read = () => downloadOriginal(new Request(env.NEXT_PUBLIC_APP_URL+
      '/fixture?site=g0-carbon'),'products','g0-sample')
    const product = (await list('products',actor)).find(p=>p.site===site && p.slug==='g0-sample')
    const revise = data=>payload.update({collection:'products',id:product.id,...actor,
      data:{...data,_status:'published'}})
    await revise({tdsFile:original.id})
    const pending = await read()
    assert.equal(pending.status,404)
    await revise({originalApproval:{mediaId:original.id,revision:'E01-R1',
      issuedAt:'2026-01-02T00:00:00Z',sha256:hash}})
    const approved = await read()
    assert.equal(approved.status,200)
    assert.equal(createHash('sha256').update(Buffer.from(await approved.arrayBuffer())).digest('hex'),hash)
    summary.media = {site,product:product.id,id:original.id,sha256:hash,
      pending:pending.status,approved:approved.status}
    const receipt = status => payload.create({collection:'inquiries',data:{site,status,category:'inquiry',
      receiptNo:'',contactName:'合成样本',phone:'00000000000',message:'隔离测试'}})
    const old = await receipt('processing')
    const fresh = await receipt('new')
    assert.deepEqual((await list('inquiries',admin)).map(row=>row.id).sort(),[old.id,fresh.id].sort())
    await assert.rejects(list('inquiries',actor),{status:403})
    const {token} = business
    const {POST} = await import('../../../src/app/(frontend)/api/inquiries/[id]/claim/route.ts')
    const response = await POST(new Request(env.NEXT_PUBLIC_APP_URL+'/api/inquiries/'+fresh.id+'/claim',{
      method:'POST', headers:{origin:env.NEXT_PUBLIC_APP_URL,'X-Portal-Action':'claim',authorization:'JWT '+token},
    }),{params:Promise.resolve({id:String(fresh.id)})})
    assert.equal(response.status,200)
    const claimed = await payload.findByID({collection:'inquiries',id:fresh.id,...business.actor})
    assert.equal(claimed.claimedBy,business.actor.user.id)
    assert.equal(claimed.status,'processing')
    const historical = await payload.findByID({collection:'inquiries',id:old.id,...business.actor})
    assert.equal(historical.status,'processing')
    assert.equal(historical.claimedBy,null)
    summary.receipts = {historical:old.status, wasClaimed:old.claimedBy != null, current:claimed.status,
      claimedByRole:business.role}
  }
  writeFileSync(join(root,'summary.json'), JSON.stringify(summary), {flag:'wx',mode:0o600})
  console.log('E01_COPY_DONE')
} finally { await payload.destroy() }
