import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {serveOriginal} from '../../src/lib/trust/original-response'
import {hasOriginal,quoteHistories} from '../../src/lib/trust/records'
import {quoteIssue,quoteStatus,type PublicQuote} from '../../src/lib/trust/quotes'

test('original bytes preserved and all seventy rows, symbols and units survive extraction',async()=>{
 const d=await mkdtemp(join(tmpdir(),'t1-pdf-'))
 try {
  execFileSync('python',['tests/t1/make-pdf.py',d])
  const src=await readFile(join(d,'source.pdf'))
  const media={id:17,site:1,purpose:'editorial',visibility:'private',mimeType:'application/pdf',filename:'source.pdf'}
  const approval={mediaId:17,revision:'A2',issuedAt:'2020-01-12',sha256:createHash('sha256').update(src).digest('hex')}
  const response=await serveOriginal({originalApproval:approval},17,media,1,d)
  assert.equal(response.status,200)
  const bytes=Buffer.from(await response.arrayBuffer())
  assert.deepEqual(bytes,src)
  await writeFile(join(d,'served.pdf'),bytes)
  const lines=execFileSync('pdftotext',['-layout',join(d,'served.pdf'),'-'],{encoding:'utf8'}).split(/[\n\f]/).map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean)
  assert.equal(lines.length,70)
  assert.deepEqual(lines,(await readFile(join(d,'expected.txt'),'utf8')).trimEnd().split('\n'))
  for(const changed of [{site:9},{purpose:'career'},{id:22},{visibility:'public'},{filename:'missing.pdf'},{mimeType:'image/png'}])
    assert.equal((await serveOriginal({originalApproval:approval},17,{...media,...changed},1,d)).status,404)
  assert.equal((await serveOriginal({originalApproval:approval},23,media,1,d)).status,404)
  assert.equal((await serveOriginal({originalApproval:{...approval,sha256:'f'.repeat(64)}},17,media,1,d)).status,404)
  for(const k of Object.keys(approval)) assert.equal(hasOriginal({...approval,[k]:null}),false)
 } finally {await rm(d,{recursive:true,force:true})}
})
test('use comparable, separately attested, dated observations only',()=>{
 const now=Date.parse('2020-03-10T00:00:00.000Z')
 const a:PublicQuote={
  id:1,site:1,product:9,productRevision:'2019-12-01T00:00:00.000Z',formKey:'powder',
  gradeCode:'G-1',gradeName:'Grade 1',currency:'CNY',unitCode:'t',price:93,sourceRef:'PUB-A',
  quoteKind:'List',taxBasis:'Tax included',deliveryPlace:'Port A',deliveryTerm:'FOB',
  publicationState:'approved',archived:false,historyPublic:true,
  quotedAt:'2020-01-01T00:00:00.000Z',validUntil:'2020-03-06T00:00:00.000Z',
 }
 const b:PublicQuote={...a,id:2,price:91,sourceRef:'PUB-B',historyPublic:false,
  quotedAt:a.validUntil,validUntil:'2020-04-01T00:00:00.000Z'}
 const start=Date.parse(b.quotedAt)
 assert.equal(quoteStatus(a,start-1),'current')
 assert.equal(quoteStatus(a,start),'history')
 assert.equal(quoteStatus(b,start-1),undefined)
 assert.equal(quoteStatus(b,start),'current')
 assert.equal(quoteStatus(b,Date.parse(b.validUntil)),undefined)
 assert.deepEqual(quoteHistories([b,a],now).map(rs=>rs.map(r=>[r.sourceRef,r.price])),[[['PUB-A',93],['PUB-B',91]]])
 assert.deepEqual(quoteHistories([a],now),[])
 assert.deepEqual(quoteHistories([b],now),[])
 assert.deepEqual(quoteHistories([a,b],start-1),[])
 assert.deepEqual(quoteHistories([a,b],Date.parse(b.validUntil)),[])
 assert.deepEqual(quoteHistories([{...a,historyPublic:false},b],now),[])
 assert.equal(quoteStatus({...b,publicationState:'pending'},now),undefined)
 const incompatible:Partial<PublicQuote>[]=[
  {site:2},{product:7},{formKey:'granules'},{formKey:''},{gradeCode:'G-2'},{currency:'USD'},
  {unitCode:'kg'},{taxBasis:'Tax excluded'},{deliveryPlace:'Port B'},{deliveryTerm:'CIF'},{quoteKind:'Spot'},
  {sourceRef:a.sourceRef},{sourceRef:'ｐｕｂ-ａ'},{quotedAt:a.quotedAt},{quotedAt:'2020-03-05T23:59:59.999Z'},
 ]
 for(const changes of incompatible) {
  const other={...b,...changes}
  assert.equal(quoteStatus(other,now),'current')
  assert.deepEqual(quoteHistories([a,other],now),[])
 }
 const demonstration={...b,quotedAt:'2099-01-01T00:00:00.000Z',validUntil:'2099-02-01T00:00:00.000Z'}
 assert.ok(quoteIssue(demonstration))
 for(const other of [demonstration,{...b,sourceRef:''},{...b,price:0},{...b,archived:true},
  {...b,validUntil:new Date(now).toISOString()},{...b,quotedAt:'2020-03-11T00:00:00.000Z'}]) {
  assert.equal(quoteStatus(other,now),undefined)
  assert.deepEqual(quoteHistories([a,other],now),[])
 }
})
