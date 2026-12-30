// Only the sealed local three-site test sample. Never target the mounted instance.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { copyFileSync, constants, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex')
export function copyFixture(run, dir) {
  const receipt = JSON.parse(readFileSync(join(run,'receipt.json'),'utf8'))
  assert.equal(receipt.backup.manifest_sha256,'196ec06d8de89adc290ae571d1efc18240771e166b57db368f2dd9ebab1acbd4')
  assert.equal(receipt.rollback_verified,true)
  const source = join(run,'candidate.sqlite')
  const target = join(dir,'edition.sqlite')
  assert.ok(lstatSync(source).isFile())
  copyFileSync(source,target,constants.COPYFILE_EXCL)
  assert.equal(sha(target),receipt.candidate.file_sha256)
  const media = join(run,'media')
  mkdirSync(join(dir,'media'),{mode:0o700})
  const names = readdirSync(media)
  assert.equal(names.length,receipt.media.quarantined_originals)
  for (const name of names) {
    const src=join(media,name), dest=join(dir,'media',name)
    assert.ok(lstatSync(src).isFile())
    copyFileSync(src,dest,constants.COPYFILE_EXCL)
    assert.equal(sha(dest),sha(join(run,'restored','private-media',name)))
  }
}

export async function testOperator() {
  assert.ok(!process.stdin.isTTY)
  let data=''
  process.stdin.setEncoding('utf8')
  for await(const chunk of process.stdin) {
    data+=chunk
    assert.ok(data.length<=4096)
  }
  const {email,password}=JSON.parse(data.trim())
  return {email,password}
}

export async function existingSite(send,slug) {
  const {sites}=await send('sites')
  assert.deepEqual(sites.map(s=>s.slug).sort(),['hyshjt','hytcl','sdrlxc'])
  const site=sites.find(s=>s.slug===slug)
  assert.ok(site?.published && site.state==='active')
  return {siteId:site.id,pageIds:{}}
}

export async function preparePages({get,post,patch,board,plan,ids,release}) {
  const before=await board()
  assert.ok(before.pages.length===8 && before.pages.every(p=>!p.draft))
  const intake=await get('intake-settings')
  assert.deepEqual([intake.routes.length,intake.contacts.length],[0,0])
  const review=await get('settings')
  assert.deepEqual(review.current,review.draft)
  // Rehearse the approved Chinese release. The English rows stay in storage.
  await post('settings',{section:'modules',baseRevision:review.revision,changes:{
    modules:plan.site.modules,locales:plan.site.locales,catalogMode:plan.site.catalogMode}},'PATCH')
  if(review.current.profile.zh.shortName!==plan.site.shortName) {
    await post('settings',{section:'profile',locale:'zh',baseRevision:(await get('settings')).revision,
      changes:{shortName:plan.site.shortName}},'PATCH')
  }
  const {blockers,current,draft,locales,dependencies,revision}=await get('settings')
  assert.deepEqual(blockers,[])
  await post('settings-publish',{baseRevision:revision,current,draft,locales,dependencies})
  for(const page of plan.pages) {
    const old=before.pages.find(p=>p.slug===page.slug)
    if(old) {
      assert.equal(old.role,page.role)
      ids[page.slug]=old.id
      continue
    }
    const created=await post('pages',{baseRevision:(await board()).site.revision,slug:page.slug,title:page.title})
    const id=created.pageIds.page
    const state=await get('pages/'+id+'/zh')
    await postPage(id,state,page)
    await release('page',[{kind:'page',id}])
    ids[page.slug]=id
  }
  async function postPage(id,state,page) {
    await patch('pages/'+id+'/draft',{requestId:randomUUID(),locale:'zh',baseRevision:state.revision,
      imageBasis:state.imageBasis,changes:{pageRole:page.role,leadMode:page.leadMode,
        layout:[{blockKey:'heading',blockType:'intro',title:page.title,version:1,hidden:false,variant:'text'}]}},'PATCH')
  }
}

export async function retirePreviousPages(board,send) {
  // The previous privacy page describes the retired local-only basket. The
  // old responsibility page links into that previous site composition.
  for(const confirmSlug of ['privacy','responsibility']) {
    const {site,pages}=await board()
    const page=pages.find(p=>p.slug===confirmSlug)
    assert.ok(page && !page.inNavigation && !page.draft)
    await send('pages/'+page.id+'/unpublish',{requestId:randomUUID(),siteId:site.id,
      siteRevision:site.revision,baseRevision:page.revision,confirmSlug})
  }
  assert.equal((await board()).pages.filter(p=>!p.draft).length,17)
  console.log('RETIRED',2)
}

export function matchArticle(entries,title) {
  const matches=entries.filter(e=>e.live?.title===title && !e.pending && !e.withdrawn)
  assert.equal(matches.length,1,'unmatched or pending article')
  return matches[0]
}

const normalized = s => s.normalize('NFKC').trim()
async function rows(db,request,site,collection) {
  return (await db.find({collection,req:await request(),overrideAccess:false,locale:'zh',fallbackLocale:false,
    where:{site:{equals:site}},depth:0,pagination:false,limit:0})).docs
}
export async function inventory(db,request,id,catalog) {
  const groups=await rows(db,request,id,'product-categories')
  assert.deepEqual(Object.fromEntries(groups.map(g=>[g.slug,g.name])),catalog.groups)
  const categories=Object.fromEntries(groups.map(g=>[g.slug,g.id]))
  const current=await rows(db,request,id,'products')
  const products=new Map()
  for(const row of current) {
    assert.equal(row._status,'published')
    const matches=catalog.products.filter(p=>normalized(p.name)===normalized(row.name))
    if(!matches.length) continue
    assert.ok(matches.length===1 && !products.has(matches[0].id))
    products.set(matches[0].id,row)
  }
  assert.equal(products.size,11)
  const archived=current.filter(p=>![...products.values()].includes(p))
  assert.deepEqual(archived.map(p=>p.slug).sort(),['anode-coke','electrode-coke'])
  for(const row of archived) {
    await db.update({collection:'products',id:row.id,req:await request(),overrideAccess:false,
      overrideLock:false,locale:'zh',depth:0,draft:false,data:{_status:'draft'}})
  }
  console.log('INVENTORY',products.size,'preserved,',archived.length,'withdrawn,',catalog.products.length-products.size,'new')
  return {products,categories}
}

export async function verify({db,request,id,catalog,news,ids,products,postIds,dir}) {
  const productRows=await rows(db,request,id,'products')
  const live=productRows.filter(r=>r._status==='published').sort((a,b)=>a.catalogueOrder-b.catalogueOrder)
  assert.deepEqual(live.map(p=>p.name),catalog.products.map(p=>p.name))
  assert.deepEqual(productRows.filter(r=>r._status==='draft').map(p=>p.slug).sort(),['anode-coke','electrode-coke'])
  const stories=await rows(db,request,id,'posts')
  assert.equal(stories.length,news.length)
  const paths={}
  for(const key of Object.keys(ids)) paths[key]=key==='home'?'':key
  paths.products='products'
  paths.news='news'
  for(const p of catalog.products) paths['products/'+p.id]='products/'+live.find(r=>r.id===products[p.id]).slug
  for(const n of news) {
    const row=stories.find(r=>r.id===postIds[n.slug])
    assert.ok(row?._status==='published' && row.title===n.title)
    paths['news/report-'+n.slug]='news/'+row.slug
  }
  assert.equal(new Set(Object.values(paths)).size,48)
  writeFileSync(join(dir,'paths.json'),JSON.stringify(paths,null,2),{flag:'wx',mode:0o600})
}
