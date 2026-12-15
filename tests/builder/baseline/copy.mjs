// Internal copy-only fixture. No database argument, no access to the original seed via Payload.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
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

const { getPayload } = await import('payload')
const { default:config } = await import('../../../src/payload.config.ts')
const payload = await getPayload({config})
try {
  const admin = (await payload.find({collection:'users',limit:1})).docs[0]
  assert.equal(admin.role,'super_admin')
  const actor = {user:admin, overrideAccess:false, depth:0}
  const list = async collection => (await payload.find({collection,...actor, pagination:false, limit:0})).docs
  const sites = await list('sites')
  const site = sites.find(s => s.slug === 'g0-carbon').id
  const summary = {
    sites:sites.map(s => ({slug:s.slug, status:s.siteStatus, state:s._status,
      theme:s.theme, modules:s.enabledModules})),
    pages:(await list('pages')).map(p => ({site:p.site, path:p.slug, state:p._status,
      blocks:(p.layout ?? []).map(b => b.blockType)})),
  }
  if (mode === 'about') {
    const article = await payload.create({collection:'pages',...actor,locale:'zh',
      data:{site,title:'关于样本',slug:'about',isHome:false,_status:'published',layout:[
        {blockType:'editorialSplit',heading:'图文基线',body:'仅供隔离测量，不代表企业信息。'},
      ]}})
    summary.about = {slug:article.slug, blocks:article.layout.map(b => b.blockType)}
  } else {
    const roles = ['site_admin','site_editor','business','hr','procurement','compliance']
    for (const role of roles) {
      await payload.create({collection:'users',...actor,data:{role,sites:[site],
        email:role+'@example.invalid',displayName:'合成角色 '+role,password:randomBytes(28).toString('hex')}})
    }
    summary.roles = (await list('users')).map(u => u.role).sort()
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
    const product = (await list('products')).find(p=>p.site===site && p.slug==='g0-sample')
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
    const password = randomBytes(28).toString('hex')
    // Use a synthetic scoped business actor through the existing claim service.
    const business = (await list('users')).find(u=>u.role==='business')
    await payload.update({collection:'users',id:business.id,...actor,data:{password}})
    const {token} = await payload.login({collection:'users',data:{email:business.email,password}})
    const {POST} = await import('../../../src/app/(frontend)/api/inquiries/[id]/claim/route.ts')
    const response = await POST(new Request(env.NEXT_PUBLIC_APP_URL+'/api/inquiries/'+fresh.id+'/claim',{
      method:'POST', headers:{origin:env.NEXT_PUBLIC_APP_URL,'X-Portal-Action':'claim',authorization:'JWT '+token},
    }),{params:Promise.resolve({id:String(fresh.id)})})
    assert.equal(response.status,200)
    const claimed = await payload.findByID({collection:'inquiries',id:fresh.id,...actor})
    assert.equal(claimed.claimedBy,business.id)
    summary.receipts = {historical:old.status, wasClaimed:old.claimedBy != null, current:claimed.status,
      claimedByRole:business.role}
  }
  writeFileSync(join(root,'summary.json'), JSON.stringify(summary), {flag:'wx',mode:0o600})
  console.log('E01_COPY_DONE')
} finally { await payload.destroy() }
