/** Integration fixture for the S1+T1 tree. Every invocation creates its own empty database. */
import { mkdtemp,readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const d=await mkdtemp(join(tmpdir(),'hy-t1-route-'))
process.env.DATABASE_URI='file:'+join(d,'fixture.sqlite')
process.env.PORTAL_MEDIA_DIR=join(d,'media')
process.env.PAYLOAD_SECRET='synthetic-only-'+crypto.randomUUID()
execFileSync('python',['tests/t1/make-pdf.py',d])
const {getPayload}=await import('payload')
const {default:config}=await import('../../src/payload.config')
const p=await getPayload({config})
const pdf=await readFile(join(d,'source.pdf'))
const sha=createHash('sha256').update(pdf).digest('hex')
const site=await p.create({collection:'sites',data:{name:'Fixture',shortName:'Fixture',slug:'t1-fixture',domain:'t1.invalid',theme:'industrial-blue-dark',siteStatus:'active',_status:'published',enabledModules:{investorRelations:true}}})
const m=await p.create({collection:'media',data:{site:site.id,purpose:'editorial',visibility:'private',alt:'synthetic'} as any,filePath:join(d,'source.pdf')})
const originalApproval={mediaId:m.id,sha256:sha,revision:'R1-test',issuedAt:'2023-01-01'}
const product=await p.create({collection:'products',data:{site:site.id,name:'Synthetic product',slug:'p-test',seriesCode:'S1',summary:'synthetic',_status:'published',tdsFile:m.id,originalApproval} as any})
const doc=await p.create({collection:'documents',data:{site:site.id,docCode:'TEST',category:'tds',title:'Synthetic',file:m.id,originalApproval} as any})
const report=await p.create({collection:'ir-reports',data:{site:site.id,category:'periodic',reportCode:'TEST',publishedAt:'2023-01-01',title:'Synthetic',file:m.id,originalApproval} as any})
const post=await p.create({collection:'posts',data:{site:site.id,category:'procurement',slug:'notice-test',title:'Synthetic',summary:'synthetic',content:'synthetic',publishedAt:'2023-01-01',_status:'published',attachments:[{title:'test',file:m.id,originalApproval}]} as any})
const paths = [
  ['products',product.slug,await import('../../src/app/(frontend)/api/tds/[slug]/route'),'slug',''],
  ['documents',doc.id,await import('../../src/app/(frontend)/api/documents/[id]/download/route'),'id',''],
  ['ir',report.id,await import('../../src/app/(frontend)/api/ir-pdf/[id]/route'),'id',''],
  ['posts',post.slug,await import('../../src/app/(frontend)/api/notice-pdf/[slug]/route'),'slug','&attachment='+post.attachments![0].id],
] as const
for(const [name,key,route,param,extra] of paths) {
 const go=async(siteParam:string)=>route.GET(new Request('http://fixture.invalid/api?site='+siteParam+extra),{params:Promise.resolve({[param]:String(key)} as any)})
 const r=await go(site.slug)
 assert.equal(r.status,200,name)
 assert.deepEqual(Buffer.from(await r.arrayBuffer()),pdf)
 assert.equal((await go('other')).status,404)
 console.log(name+': actual GET served exact original, wrong site denied')
}
await p.update({collection:'products',id:product.id,data:{originalApproval:{...originalApproval,sha256:''}} as any})
const [,key,route,param]=paths[0]
assert.equal((await route.GET(new Request('http://fixture.invalid/api?site='+site.slug),{params:Promise.resolve({[param]:String(key)} as any)})).status,404)
console.log('Withdrawn TDS unavailable')
const admin = {id:999,collection:'users',role:'super_admin'}
const quote = {site:site.id,product:product.id,gradeName:'Synthetic',gradeCode:'ZZ-1',price:93,sourceRef:'T1-A',currency:'CNY',unitCode:'t',tradeTerm:'FOB',quotedAt:'2022-01-01',validUntil:'2030-01-01',publicationState:'approved'}
const write = (extra:Record<string,unknown>)=>p.create({collection:'prices',user:admin,data:{...quote,...extra} as any})
await write({})
const {getSitePrices}=await import('../../src/lib/portal-data')
const render = async()=>{
 const { renderToStaticMarkup }=await import('react-dom/server')
 const {createElement}=await import('react')
 const {PriceTrendChart}=await import('../../src/components/IndustrialCharts')
 const list=await getSitePrices(site.id)
 return renderToStaticMarkup(createElement(PriceTrendChart,{prices:[...list.active,...list.archived],lang:'en',theme:'industrial-blue-dark'}))
}
assert.match(await render(),/Insufficient/)
await write({sourceRef:'DRAFT',publicationState:'pending',price:1000})
assert.match(await render(),/Insufficient/)
await write({sourceRef:'T1-B',quotedAt:'2022-02-14',price:91})
const html=await render()
for(const q of ['T1-A','T1-B','2022-01-01','2022-02-14','>93<','>91<']) assert.ok(html.includes(q),q)
assert.ok(!html.includes('DRAFT'))
const anon=await p.find({collection:'prices',overrideAccess:false,depth:0})
assert.equal(anon.totalDocs,2)
console.log('Single, pending, and comparable approved pricing verified through real SQLite query and real renderer')
await p.destroy()
process.exit(0)
