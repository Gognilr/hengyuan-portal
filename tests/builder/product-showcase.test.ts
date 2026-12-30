import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import type { SQL } from '@payloadcms/db-sqlite/drizzle'
import { SQLiteSyncDialect } from '@payloadcms/db-sqlite/drizzle/sqlite-core'
import type { PayloadRequest } from 'payload'
import { guardCatalogEntry } from '../../src/lib/site/catalog-guards'
import { selectCatalogue } from '../../src/lib/site/catalogue-contract'
import { validateProductSummary, validDisplayOrder } from '../../src/lib/site/product-display'
import { productShowcase } from '../../src/lib/site/product-showcase'
import { up } from '../../src/migrations/20261230_100000_product_showcase'

const site = {id:7,slug:'demo',siteStatus:'active',_status:'published',enabledModules:{products:true}} as const
const row = (id:number) => ({id,site:7,slug:'demo-'+id,name:'产品'+id,featured:true,
  updatedAt:'v'+id,_status:'published',entryKind:'product',category:31})
const sample = (id:string,image:number) => ({id,name:{zh:'样品'+id,en:''},processing:{zh:'',en:''},
  particleSize:id,batch:'private-batch',source:'private-source',sheetId:'',columnId:'',image,imageRevision:2})

test('display migration preserves live documents and snapshots without opt-in or reordering', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    const dialect = new SQLiteSyncDialect()
    db.exec('CREATE TABLE products(id integer); INSERT INTO products VALUES (1); '+
      'CREATE TABLE _products_v(id integer); INSERT INTO _products_v VALUES (2);')
    await up({db:{run:(q:SQL)=>db.exec(dialect.sqlToQuery(q).sql)}} as unknown as Parameters<typeof up>[0])
    for (const [table,prefix,id] of [['products','',1],['_products_v','version_',2]] as const) {
      const result = db.prepare('SELECT * FROM '+table).get()
      assert.deepEqual({...result},{id,[prefix+'catalogue_order']:null,[prefix+'featured_order']:null,
        [prefix+'catalogue_photo_only']:null})
    }
  } finally { db.close() }
})

test('directory and featured positions are independent, deterministic, and precede the display limit', () => {
  const rows = [{id:1,featured:true},{id:2,featured:false,catalogueOrder:0,featuredOrder:0},
    {id:3,featured:true,catalogueOrder:2,featuredOrder:1},{id:4,featured:true,catalogueOrder:1,featuredOrder:2}]
  assert.deepEqual(selectCatalogue(rows,[],{},'zh').map(r=>r.id),[2,4,3,1])
  assert.deepEqual(selectCatalogue(rows,[],{featuredOnly:true},'zh').map(r=>r.id),[3,4,1])
  assert.deepEqual(selectCatalogue(rows,[],{order:'recommended'},'zh').map(r=>r.id),[3,4,1,2])
  assert.deepEqual(selectCatalogue(rows.slice(0,1),[],{},'zh'),[rows[0]])
  assert.deepEqual(rows.map(r=>r.id),[1,2,3,4])
  for (const bad of [-1,1.1,'1',NaN,Infinity]) assert.equal(validDisplayOrder(bad),false)
})

test('only an explicitly marked product with a verified site image may omit its summary', async () => {
  const data = {site:7,entryKind:'product',cataloguePhotoOnly:true,_status:'published'}
  for (const fields of [{},{...data,cataloguePhotoOnly:false},{...data,entryKind:'service'}]) {
    assert.notEqual(validateProductSummary('',fields),true)
    assert.notEqual(validateProductSummary('  ',fields),true)
  }
  assert.equal(validateProductSummary(undefined,data),true)
  const guard = (extra:object) => guardCatalogEntry({operation:'create',data:{...data,...extra},
    req:{context:{},payload:{find:async()=>({docs:[]})}}} as unknown as Parameters<typeof guardCatalogEntry>[0])
  await assert.rejects(async()=>guard({}),/展示图/)
  await assert.rejects(async()=>guard({image:50}),/图片已更改/)
  await assert.rejects(async()=>guard({catalogueOrder:-1}),/非负整数/)
  await guard({_status:'draft'})
})

test('selection resolves only the chosen original, retains one row per product and excludes foreign or ambiguous records',async()=>{
  const dir = await mkdtemp(join(tmpdir(),'product-showcase-'))
  const previous = process.env.PORTAL_MEDIA_DIR
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=','base64')
  const file = {id:40,site:7,filename:'fixture.png',mimeType:'image/png',filesize:bytes.length,width:1,height:1,
    source:'fixture',license:'test',authorized:true,alt:'样图',revision:2,category:'photo',visibility:'public',
    purpose:'editorial',expiresAt:null,fileDigest:createHash('sha256').update(bytes).digest('hex')}
  await writeFile(join(dir,file.filename),bytes)
  process.env.PORTAL_MEDIA_DIR = dir
  try {
    const publish = (alt:string) => guardCatalogEntry({operation:'create',
      data:{site:7,entryKind:'product',name:'产品图录',cataloguePhotoOnly:true,_status:'published',image:40},
      req:{context:{},locale:'zh',payload:{find:async()=>({docs:[{...file,alt}]})}},
    } as unknown as Parameters<typeof guardCatalogEntry>[0])
    await assert.rejects(async()=>publish(''),/图片说明/)
    assert.equal((await publish(file.alt)).imageRevision,2)
    const products = [{...row(1),catalogueOrder:1,image:41},{...row(2),site:8},{...row(3),entryKind:'service'},
      {...row(4),catalogueOrder:2,featuredOrder:0,image:42,technicalData:{methods:[],sheets:[],references:[],
        samples:[sample('1-2',40),sample('2-3',43)]}},row(5),{...row(6),slug:'demo-5',name:''},
      {...row(7),_status:'draft'}]
    const mediaReads:number[][] = []
    const hydrated:number[][] = []
    const req = {context:{},user:{id:9,role:'site_admin',sites:[7]},
      payload:{find:async (opts:any) => {
        assert.equal(opts.overrideAccess,false)
        if (opts.collection==='media') {
          const ids = opts.where.and[0].id.in
          mediaReads.push(ids)
          return {docs:ids.includes(40)?[file]:[]}
        }
        assert.equal(opts.draft,false)
        assert.equal(opts.fallbackLocale,false)
        assert.equal(opts.context.publicSiteScope,7)
        if (opts.collection==='product-categories') return {docs:[
          {id:31,site:7,slug:'series-a',name:'A'},{id:32,site:8,slug:'foreign',name:'B'}]}
        if (opts.where.id) hydrated.push(opts.where.id.in)
        else if (!opts.select.technicalData) assert.equal(opts.select.image,undefined)
        return {docs:products.filter(p=>!opts.where.id || opts.where.id.in.includes(p.id))}
      }}} as unknown as PayloadRequest
    const media = new Map()
    const picked = await productShowcase(site,'zh',req,media,false,1)
    assert.deepEqual(hydrated,[[4]])
    assert.deepEqual(mediaReads,[[40]])
    assert.deepEqual([...media.keys()],[40])
    assert.equal(picked.records[0].image?.src,'/api/media/file/fixture.png')
    assert.equal(picked.records[0].sample?.particleSize,'1-2')
    assert.equal(picked.records[0].technical?.samples.length,1)
    assert.equal(picked.records[0].href,'')
    assert.doesNotMatch(JSON.stringify(picked),/private-|foreign/)
    const all = await productShowcase(site,'zh',req)
    assert.deepEqual(all.records.map(p=>p.id),[1,4])
    assert.deepEqual(all.featured.map(p=>p.id),[4,1])
    assert.deepEqual(all.categories.map(p=>p.slug),['series-a'])
    assert.equal(all.records[1].technical?.samples.length,2)
    assert.equal((await productShowcase({...site,siteStatus:'paused'},'zh',req)).records.length,0)
    assert.equal((await productShowcase({...site,enabledModules:{products:false}},'zh',req)).records.length,0)
    assert.equal((await productShowcase({...site,siteStatus:'staging'},'zh',{...req,user:null})).records.length,0)
  } finally {
    if (previous===undefined) delete process.env.PORTAL_MEDIA_DIR
    else process.env.PORTAL_MEDIA_DIR=previous
    await unlink(join(dir,file.filename))
    await rmdir(dir)
  }
})
