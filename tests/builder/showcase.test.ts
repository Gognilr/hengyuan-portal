import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PortalPage } from '../../src/components/site/PortalPage'
import { displayOf, groupDisplays, pickKeys } from '../../src/lib/design/showcase'
import { industryTemplate } from '../../src/lib/design/industry-template'
import { planLayout } from '../../src/lib/design/registry'
import { parseContacts } from '../../src/lib/intake/rules'
import { editableLayout, requireContentOnly } from '../../src/lib/builder/editable-layout'

const modules=['news','products','procurement']
const enabledModules=Object.fromEntries(modules.map(k=>[k,true]))
const layoutFor=(brand?:'carbon',enabled=modules)=>industryTemplate('Test',enabled,brand).sections.map((s,i)=>({
  id:String(i+1),version:1,hidden:false,blockKey:s.key,title:s.title,...(s.news ?
    {blockType:'contentList',variant:'gallery',source:'news',limit:s.news} :
    {blockType:'intro',variant:'split',body:s.body??'',imageSlots:[],showcase:s.showcase}),
}))
const plan=(layout:readonly unknown[])=>planLayout({layout,pageRole:'home',enabledModules})

test('one native page composition and inspector round trip on two brands',()=>{
  for(const brand of ['carbon',undefined] as const) {
    const layout=layoutFor(brand)
    assert.ok(layout.length<=24)
    assert.ok(editableLayout(layout))
    const {blocks,issues,leadKey}=plan(layout)
    assert.deepEqual(issues,[])
    const {groups,used}=groupDisplays(blocks,()=>({}),leadKey)
    assert.equal(groups.size,8)
    assert.equal(used.size,layout.length)
    assert.equal(groups.get('industry-process')?.items.length,brand?5:0)
    const html=renderToStaticMarkup(React.createElement(PortalPage,{
      lang:'zh',site:{name:'Test',home:'/sites/test',fullCover:true,displayMode:'preview',enabledModules,
        identity:brand?{key:brand}:undefined,designVersion:'v1',theme:'enterprise-navy',themeVersion:1},
      page:{layout,pageRole:'home',title:'Test'},
    }))
    assert.equal(html.match(/<h1\b/g)?.length,1)
    assert.equal(html.match(/class="hy-display"/g)?.length,8)
    assert.equal(html.includes('structure.png'),!!brand)
    assert.doesNotMatch(html,/30 万吨|300,000/)
    if (!brand) assert.doesNotMatch(html,/恒源|针状焦|油浆/)
  }
  const noModules=layoutFor(undefined,[])
  assert.ok(!noModules.some(b=>['industry-samples','industry-news','industry-supply'].includes(b.blockKey)))
})

test('references are selected in page order, withdrawals disappear, children follow the parent',()=>{
  const layout=layoutFor('carbon')
  const rows=[{key:'a',value:'100'},{key:'b',value:'200'}]
  assert.deepEqual(pickKeys(['b','retired','a'],rows),[rows[1],rows[0]])
  assert.deepEqual(pickKeys(['a'],[{key:'a',value:'125'}]),[{key:'a',value:'125'}])
  assert.deepEqual(pickKeys(['a'],[]),[])
  const hidden=layout.map(b=>b.blockKey==='industry-gallery'?{...b,hidden:true}:b)
  assert.ok(!plan(hidden).blocks.some(b=>b.key.startsWith('industry-gallery')))
  assert.ok(plan(layout.filter(b=>b.blockKey!=='industry-gallery')).issues.some(i=>i.code==='BAD_REFERENCE'))
  assert.throws(()=>requireContentOnly(layout,layout.map(b=>b.blockKey==='industry-cover' ?
    {...b,showcase:{kind:'figures',facts:['a']}}:b)))
})

test('only named references, approved contact formats and bounded product limits are accepted',()=>{
  for (const view of [{kind:'cover',external:'https://example.invalid'},{kind:'cover',article:0},
    {kind:'item',parent:'a/b'},{kind:'contact',contacts:['complaint']},{kind:'contact',contacts:['report']},
    {kind:'samples',sampleLimit:13},{kind:'samples',sampleLimit:0},{kind:'figures',facts:['a','a']},
    {kind:'feature',facts:['prototype']},{kind:'item'},{kind:'cover',splitAt:0}]) assert.equal(displayOf(view),undefined)
  const row={key:'service',department:'Test',purpose:'Details',phone:'555 0100',fax:'555 0101',
    address:'',email:'',external:'',hours:'',locale:'zh',verified:true}
  assert.equal(parseContacts([row])[0].fax,row.fax)
  assert.throws(()=>parseContacts([{...row,fax:'invalid'}]))
})
