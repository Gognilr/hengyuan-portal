import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PayloadRequest } from 'payload'
import { validateIndustryPage,validateProductFacts } from '../../src/lib/site/industry-guards'

const request = { payloadAPI:'REST' } as PayloadRequest
const issue = {site:23,slug:'journal/spring',featureKind:'journalIssue',issueYear:2026,issueNumber:1}
test('journal fields and tours stay on their own routes; no implicit year, index or renaming',async()=>{
  await validateIndustryPage(request,issue)
  for (const change of [{slug:'spring'}, {slug:'journal/a/b'}, {issueYear:1.4},
    {issueNumber:0}, {featureKind:'application'}, {tourStops:[{key:'one',sortOrder:1}]}]) {
    await assert.rejects(validateIndustryPage(request,{...issue,...change}))
  }
  const point={id:'a',key:'one',sortOrder:0}
  const tour={site:23,slug:'tour',tourStops:[point]}
  await validateIndustryPage(request,tour)
  await assert.rejects(validateIndustryPage(request,{...tour,tourStops:[point,point]}))
  await assert.rejects(validateIndustryPage(request,{...tour,tourStops:[{...point,key:'two'}]},tour))
})
test('industry media require same-site verifiable editorial images',async()=>{
  const media={id:1,site:23,visibility:'public',purpose:'editorial',category:'photo',mimeType:'image/webp'}
  const req=(m:object)=>({payload:{find:async()=>({docs:[m]})}} as unknown as PayloadRequest)
  await validateIndustryPage(req(media),{...issue,coverMedia:1})
  for(const patch of [{id:2},{site:45},{site:null},{category:'notice'},{purpose:'private'},{mimeType:'application/pdf'}]){
    await assert.rejects(validateIndustryPage(req({...media,...patch}),{...issue,coverMedia:1}))
  }
})

type Row=Record<string,unknown>
const write=(data:Row,originalDoc?:Row)=>validateProductFacts({
  req:request,data,originalDoc,operation:originalDoc?'update':'create',
} as Parameters<typeof validateProductFacts>[0])
const grades=[{gradeCode:'A'},{gradeCode:'B'}]
const cell={gradeCode:'A',value:'0'}
const keyed={id:'a',valueMode:'gradeEntries',gradeEntries:[cell]}
const old={id:'a',gradeValues:[{value:'0'},{value:'≤ 5'}]}
test('keyed matrices preserve textual zero, reject unverified supply and prevent silent legacy reassignment',()=>{
  const product={site:23,grades,specMatrix:[keyed]}
  assert.equal(write(product),product)
  assert.throws(()=>write({...product,supplyState:'available'}))
  assert.throws(()=>write({...product,site:45},product))
  for(const gradeEntries of [[cell,cell],[{gradeCode:'B',value:''}],[{gradeCode:'C',value:'1'}]]){
    assert.throws(()=>write({...product,specMatrix:[{...keyed,gradeEntries}]}))
  }
  const legacy={...product,specMatrix:[old]}
  assert.throws(()=>write(legacy))
  assert.throws(()=>write(product,legacy))
  assert.throws(()=>write({grades:[...grades].reverse()},legacy))
  assert.throws(()=>write({specMatrix:[]},legacy))
  assert.throws(()=>write({specMatrix:[{...old,gradeValues:[{value:'2'}]}]},legacy))
  assert.equal(write(legacy,legacy),legacy)
})
