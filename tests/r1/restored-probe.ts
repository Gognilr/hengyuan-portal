import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {getPayload} from 'payload'
import config from '../../src/payload.config'
import {getSitePrices} from '../../src/lib/portal-data'
import {GET as original} from '../../src/app/(frontend)/api/tds/[slug]/route'
const p=await getPayload({config})
try {
  const sites=await p.find({collection:'sites',depth:0,overrideAccess:false,limit:5})
  assert.equal(sites.totalDocs,2)
  const all=await p.find({collection:'inquiries',depth:0,limit:5});assert.equal(all.totalDocs,2)
  for (const site of sites.docs){
    const actor=(await p.find({collection:'users',where:{email:{equals:site.slug+'@example.invalid'}},depth:0})).docs[0]
    assert.equal(actor.role,'site_editor')
    const own=await p.find({collection:'products',user:actor,overrideAccess:false,depth:0,limit:10})
    assert.equal(own.totalDocs,1);assert.equal(own.docs[0].site,site.id);assert.equal(own.docs[0].tdsVersion,'LEGACY-DISPLAY-2')
    try {
      const hidden=await p.find({collection:'inquiries',user:actor,overrideAccess:false,depth:0,limit:10})
      assert.equal(hidden.totalDocs,0)
    } catch(e:any){assert.equal(e.status,403)}
    await assert.rejects(p.find({collection:'prices',user:null,overrideAccess:false,depth:0,
      where:{site:{equals:site.id}}}),{status:403})
    assert.deepEqual(await getSitePrices(site.id,'zh'),{active:[],archived:[]},
      'migration must not expose legacy current or historical prices for '+site.slug)
    const doc=own.docs[0];const dl=await original(new Request('http://fixture.invalid/api?site='+site.slug),
        {params:Promise.resolve({slug:doc.slug})})
    assert.equal(dl.status,404,'legacy files are not approved by migration')
    const media=await p.findByID({collection:'media',id:doc.tdsFile as number,depth:0})
    assert.equal(media.visibility,'private');assert.equal(media.site,null)
    assert.ok((await readFile(join(process.env.PORTAL_MEDIA_DIR!,media.filename!),'utf8')).includes('R1_SYNTHETIC_DOCUMENT_'+site.slug))
  }
  console.log('R1_RESTORED_APPLICATION_OK: verified 2 tenants, editorial roles, preserved leads, private bytes and withheld originals/quotes')
} finally {await p.destroy()}
