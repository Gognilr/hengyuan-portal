import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {editableLayout} from '../../src/lib/builder/editable-layout'
import {planLayout} from '../../src/lib/design/registry'
import {sectionTemplates} from '../../src/lib/design/section-templates'
import {displayOf,groupDisplays,publicDisplay} from '../../src/lib/design/showcase'
import {Editorial} from '../../src/components/site/showcase/Editorial'
import {carbonEdition} from '../../src/seed-data/carbon-edition'

const modules=['news','products','procurement','careers','inquiries']
const enabledModules=Object.fromEntries(modules.map(k=>[k,true]))
test('ordinary reusable layouts and the selected site pack both round trip through the page studio',()=>{
  const templates=sectionTemplates('示例',modules,'contact')
  assert.equal(carbonEdition.length,16)
  assert.equal(new Set(carbonEdition.map(p=>p.slug)).size,16)
  for(const page of [...templates,...carbonEdition]){
    const layout=page.sections.map((s,i)=>({blockKey:s.key,id:String(i+1),version:1,blockType:'intro',
      hidden:false,title:s.title,body:s.body||'',showcase:s.showcase?.kind==='matrix'?{...s.showcase,matrix:{columns:['A','B'],rows:[
        {name:'Test',method:'',unit:'',condition:'',values:['1','2']}]}}:s.showcase,variant:'split',imageSlots:[]}))
    assert.ok(editableLayout(layout),page.title)
    const plan=planLayout({layout,pageRole:'standard',enabledModules})
    assert.deepEqual(plan.issues,[],page.title)
    const {groups,used}=groupDisplays(plan.blocks,()=>({}),plan.leadKey)
    assert.equal(used.size,layout.length)
    const html=Array.from(groups.values()).map(group=>
      renderToStaticMarkup(React.createElement(Editorial,{...group,lang:'zh'}))).join('')
    assert.ok(html.includes('ed-page'),page.title)
    if(!page.slug)assert.doesNotMatch(html,/恒源|临邑|hytcl|@hyshjt/)
  }
})
test('unavailable sources cannot be enabled through editorial variants',()=>{
  assert.ok(!sectionTemplates('',[],'standard').some(t=>t.sections.some(s=>
    ['message','tenders','hiring','notices'].includes(s.showcase?.kind||''))))
  for(const kind of ['hiring','notices','tenders']){
    const layout=[{blockType:'intro',blockKey:'section',title:'列表',showcase:{kind},variant:'split'}]
    assert.ok(planLayout({layout,pageRole:'standard',enabledModules:{}}).issues.some(x=>x.code==='MODULE_OFF'))
  }
  assert.equal(displayOf({kind:'departments',contacts:['report']}),undefined)
  assert.equal(displayOf({kind:'prose',citation:'https://invalid'}),undefined)
  assert.deepEqual(publicDisplay({kind:'prose',citation:'approved-link'}),{kind:'prose'})
  assert.equal(displayOf({kind:'related',destination:'http://invalid'}),undefined)
  assert.deepEqual(publicDisplay({kind:'location',contacts:['office'],article:2}),{kind:'location'})
})
test('comparison values remain scoped to their original columns, independently of products',()=>{
  const row={name:'指标',method:'方法',unit:'单位',condition:'',values:['≤ 1','≥ 2']}
  const matrix={columns:['用途甲','用途乙'],rows:[row]}
  assert.deepEqual(publicDisplay({kind:'matrix',matrix}),{kind:'matrix',matrix})
  assert.equal(displayOf({kind:'prose',matrix}),undefined)
  assert.equal(displayOf({kind:'matrix',matrix:{...matrix,columns:['仅一栏']}}),undefined)
  for(const bad of [{...row,siteId:1},{...row,values:['1']},{...row,values:['1','x\u0000']}]){
    assert.equal(displayOf({kind:'matrix',matrix:{...matrix,rows:[bad]}}),undefined)
  }
})
