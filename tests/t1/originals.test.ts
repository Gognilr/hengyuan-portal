import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {serveOriginal} from '../../src/lib/trust/original-response'
import {hasOriginal,quoteHistories} from '../../src/lib/trust/records'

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
const a={id:1,site:1,product:9,publicationState:'approved',sourceRef:'PUB-A',gradeCode:'G-1',currency:'CNY',unitCode:'t',price:93,quotedAt:'2020-01-01',tradeTerm:'FOB'}
const b={...a,id:2,price:91,sourceRef:'PUB-B',quotedAt:'2020-03-06'}
test('use comparable, separately attested, dated observations only',()=>{
 assert.deepEqual(quoteHistories([b,a]).map(rs=>rs.map(r=>[r.sourceRef,r.price])),[[['PUB-A',93],['PUB-B',91]]])
 assert.deepEqual(quoteHistories([a]),[])
 for(const changes of [{site:2},{product:7},{gradeCode:'G-2'},{currency:'USD'},{unitCode:'kg'},{tradeTerm:'CIF'},{sourceRef:''},{sourceRef:a.sourceRef},{publicationState:'pending'},{quotedAt:a.quotedAt},{quotedAt:'2099-01-01'}]) assert.deepEqual(quoteHistories([a,{...b,...changes}]),[])
})
