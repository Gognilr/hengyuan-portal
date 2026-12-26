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
const {createLocalReq,getPayload}=await import('payload')
const {default:config}=await import('../../src/payload.config')
const p=await getPayload({config})
const pdf=await readFile(join(d,'source.pdf'))
const sha=createHash('sha256').update(pdf).digest('hex')
// Registered originals require a live studio site and its own upload, edit and publish grants.
const {initializeFirstAdmin}=await import('../../src/lib/builder/first-user')
const {runBuilderCommand}=await import('../../src/lib/builder/commands')
const {id,positive,record}=await import('../../src/lib/builder/command-utils')
const setup={email:'originals@fixture.invalid',password:crypto.randomUUID()}
const founder=await initializeFirstAdmin(p,{...setup,displayName:'T1 synthetic publisher'})
const {token}=await p.login({collection:'users',data:setup})
assert.ok(token)
const {user}=await p.auth({headers:new Headers({authorization:'JWT '+token})})
assert.ok(user && user.id===founder)
const local=()=>createLocalReq({user,locale:'zh',fallbackLocale:false},p)
async function session() {
  const bootstrap=await runBuilderCommand(await local(),'GET',['sites'],null,null)
  assert.equal(bootstrap.status,200)
  return bootstrap.body.sessionScope
}
let binding=await session()
async function command(path:string[],input:object,status=200) {
  const reply=await runBuilderCommand(await local(),'POST',path,input,binding)
  assert.equal(reply.status,status)
  return record(reply.body)
}
const created=await command(['sites'],{requestId:'t1-site-create',plan:{
  schemaVersion:'1.0',
  site:{name:'Fixture',shortName:'Fixture',slug:'t1-fixture',starterKey:'blank',primaryLocale:'zh',
    locales:['zh'],theme:'industrial-blue-dark',catalogMode:'standard',
    modules:['products','downloads','investorRelations','procurement','prices']},
  pages:[{key:'home',slug:'home',role:'home',title:'合成站点',leadMode:'auto',
    blocks:[{key:'intro',type:'intro',variant:'text',title:'合成资料',body:'仅供隔离测试。'}]}],
  navigation:[],
}},201)
const siteId=id(created.siteId)
// Creating the site bound new grants to the founder, invalidating the old scope.
binding=await session()
const first={scope:'first',locales:['zh'],targets:[{kind:'site',id:siteId},{kind:'page',id:id(record(created.pageIds).home)}]}
const checked=await command(['sites',siteId,'check'],first)
assert.equal(checked.canPublish,true,JSON.stringify(checked.issues))
await command(['sites',siteId,'publish'],{...first,revisionSet:checked.revisionSet,requestId:'t1-site-publish'})
const site=await p.findByID({collection:'sites',id:Number(siteId),draft:false,depth:0,overrideAccess:false})
assert.equal(site.slug,'t1-fixture')
assert.equal(site.siteStatus,'active')
assert.equal(site._status,'published')
const m=await p.create({collection:'media',data:{site:site.id,purpose:'editorial',visibility:'private',alt:'synthetic'} as any,filePath:join(d,'source.pdf')})
const originalApproval={mediaId:m.id,sha256:sha,revision:'R1-test',issuedAt:'2023-01-01'}
const product=await p.create({collection:'products',data:{site:site.id,name:'Synthetic product',slug:'p-test',seriesCode:'S1',summary:'synthetic',_status:'published',tdsFile:m.id,originalApproval} as any})
// The document copy is separately registered. The other three owners retain their original attachment.
const documents=['sites',siteId,'documents']
const upload=new FormData()
upload.set('requestId','t1-document-upload')
upload.set('alt','合成产品手册')
upload.set('file',new Blob([new Uint8Array(pdf)],{type:'application/pdf'}),'source.pdf')
const fileId=positive((await command([...documents,'upload'],upload)).mediaId)
assert.notEqual(fileId,m.id)
const doc=await command(documents,{action:'save',id:null,previousId:null,revision:0,requestId:'t1-document-save',
  draft:{docCode:'TEST',category:'tds',title:'Synthetic',titleEn:'',summary:'合成产品手册摘要',summaryEn:'',
    version:'R1-test',languageTag:'zh',fileId,sourceRef:'T1 synthetic PDF',license:'T1 fixture download',
    accessMode:'download',issuedAt:'2023-01-01T00:00:00.000Z',expiresAt:null,
    applicability:[{productId:product.id,formKey:null}]}})
const documentId=positive(doc.id)
const documentRoute=await import('../../src/app/(frontend)/api/documents/[id]/download/route')
const documentQuery='&version=R1-test&lang=zh&product='+product.id
const getDocument=(extra:string)=>documentRoute.GET(
  new Request('http://fixture.invalid/api?site='+site.slug+extra),{params:Promise.resolve({id:String(documentId)})})
assert.equal((await getDocument(documentQuery)).status,404)
const approved=await command(documents,{action:'approve',id:documentId,revision:positive(doc.revision),
  confirmed:true,digest:sha,requestId:'t1-document-approve'})
assert.equal(approved.id,documentId)
assert.equal(approved.revision,positive(doc.revision)+1)
assert.equal((await p.find({collection:'media',overrideAccess:false,depth:0,where:{id:{equals:fileId}}})).totalDocs,0)
assert.equal((await getDocument('&version=R2-test&lang=zh&product='+product.id)).status,404)
assert.equal((await getDocument('&version=R1-test&lang=en&product='+product.id)).status,404)
assert.equal((await getDocument(documentQuery+'&form=other')).status,404)
const report=await p.create({collection:'ir-reports',data:{site:site.id,category:'periodic',reportCode:'TEST',publishedAt:'2023-01-01',title:'Synthetic',file:m.id,originalApproval} as any})
const post=await p.create({collection:'posts',data:{site:site.id,category:'procurement',slug:'notice-test',title:'Synthetic',summary:'synthetic',content:'synthetic',publishedAt:'2023-01-01',_status:'published',attachments:[{title:'test',file:m.id,originalApproval}]} as any})
const paths = [
  ['products',product.slug,await import('../../src/app/(frontend)/api/tds/[slug]/route'),'slug',''],
  ['documents',documentId,documentRoute,'id',documentQuery],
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
// The historical ID-only URL still denotes this exact approved edition.
const historical=await getDocument('')
assert.equal(historical.status,200)
assert.deepEqual(Buffer.from(await historical.arrayBuffer()),pdf)
await command(documents,{action:'withdraw',id:documentId,revision:positive(approved.revision),
  requestId:'t1-document-withdraw',reason:'撤回合成资料版次'})
assert.equal((await getDocument(documentQuery)).status,410)
assert.equal((await getDocument('')).status,410)
await p.update({collection:'products',id:product.id,data:{originalApproval:{...originalApproval,sha256:''}} as any})
const [,key,route,param]=paths[0]
assert.equal((await route.GET(new Request('http://fixture.invalid/api?site='+site.slug),{params:Promise.resolve({[param]:String(key)} as any)})).status,404)
console.log('Withdrawn TDS unavailable')
const {currentAccount}=await import('../../src/access/current')
const {can}=await import('../../src/access/policy')
const publisher=await currentAccount(await local())
assert.ok(publisher && publisher.id===founder && publisher.accessPolicy)
assert.ok(can(publisher,'edit',site.id,'prices'))
assert.ok(can(publisher,'publish',site.id,'prices'))
const quote = {site:site.id,product:product.id,gradeName:'Synthetic',gradeCode:'ZZ-1',price:93,sourceRef:'T1-A',currency:'CNY',unitCode:'t',tradeTerm:'FOB',quotedAt:'2022-01-01',validUntil:'2030-01-01',publicationState:'approved'} as const
const write = (extra:{sourceRef?:string;quotedAt?:string;price?:number;publicationState?:'approved'|'pending'})=>
  p.create({collection:'prices',user:publisher,overrideAccess:false,data:{...quote,...extra}})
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
const anon=await p.find({collection:'prices',user:null,overrideAccess:false,depth:0})
assert.equal(anon.totalDocs,2)
assert.deepEqual(anon.docs.map(row=>row.sourceRef).sort(),['T1-A','T1-B'])
console.log('Single, pending, and comparable approved pricing verified through real SQLite query and real renderer')
await p.destroy()
process.exit(0)
