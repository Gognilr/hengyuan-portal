import { test } from 'node:test'
import assert from 'node:assert/strict'
import {materialFilter,applications,applicationFacets,facetLabel,materialHref,gradeChoices,gradeValue,publicMaterial,type Material} from '../../src/components/pilot/materials'
import {pendingLink,pendingFilter,pendingWork} from '../../src/components/admin/pendingInquiries'
const m:Material={id:17,slug:'synthetic',seriesCode:'G',name:'样品',applications:[{id:'1',label:'A&B'}],
  grades:[{gradeCode:'G1'},{gradeCode:'G2'}],specMatrix:[{indicator:'指标',unit:'μm',gradeValues:[{value:'0'},{value:'≤ 5'}]}]}
test('catalogue filters, deep-link encoding, exact order and literal values',()=>{
 assert.deepEqual(applicationFacets([m,m]),[{key:'1',label:'A&B'}]);assert.equal(facetLabel([{...m,applications:[{id:'1',label:'另一种语言'}]}],'1'),'另一种语言')
 assert.deepEqual(applications([m,m]),['A&B']);assert.equal(materialFilter([m],'A&B','g2').length,1);assert.equal(materialFilter([m],'X','g2').length,0)
 assert.deepEqual(gradeChoices(m,['G2','G2','unknown','G1']),['G2','G1'])
 assert.equal(gradeValue(m,m.specMatrix![0],'G1'),'0');assert.equal(gradeValue(m,m.specMatrix![0],'G2'),'≤ 5');assert.equal(gradeValue(m,m.specMatrix![0],'?'),null)
 const q=new URL(materialHref('hytcl',m,'en','A&B','+ μm'),'https://example.invalid').searchParams
 assert.deepEqual([...q],[['lang','en'],['use','A&B'],['q','+ μm']])
 assert.equal('restricted' in publicMaterial({...m,restricted:42} as Material),false)
})
test('dashboard: the oldest of 51 is pending; totals, scoped bucket, and drilldown agree',async()=>{
 const docs=Array.from({length:51},(_,i)=>({id:i+1,status:i===0?'new':'resolved',site:1,category:'inquiry'}))
 const matches=(r:any,w:any):boolean=>Object.entries(w).every(([k,v]:[string,any])=>k==='and'?v.every((a:any)=>matches(r,a)):v.in?v.in.includes(r[k]):r[k]===v.equals)
 const rows=(x:any)=>{assert.equal(x.overrideAccess,false);assert.equal(x.user.id,2);return docs.filter(r=>matches(r,x.where))}
 const payload={count:async(x:any)=>({totalDocs:rows(x).length}),find:async(x:any)=>({docs:rows(x).slice(0,x.limit)})} as any
 const stats=await pendingWork(payload,{id:2} as any,[{id:1},{id:2}],true)
 assert.equal(stats.total,1);assert.deepEqual(stats.byCategory,[1,0,0]);assert.equal(stats.bySite.get('1'),1);assert.equal(stats.bySite.get('2'),0);assert.deepEqual(stats.latest.map((r:any)=>r.id),[1])
 assert.deepEqual(pendingFilter(1).and?.[0],{status:{in:['new','processing']}})
 const qs=new URL(pendingLink(1),'https://example.invalid').searchParams
 assert.equal(qs.get('where[status][in][0]'),'new');assert.equal(qs.get('where[status][in][1]'),'processing');assert.equal(qs.get('where[site][equals]'),'1')
 assert.equal((await pendingWork({} as any,{} as any,[],false)).total,0)
})
