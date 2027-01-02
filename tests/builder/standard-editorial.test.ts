import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {PortalPage} from '../../src/components/site/PortalPage'
import {Panel} from '../../src/components/site/showcase/Panel'
import {templateDraft} from '../../src/components/admin/builder/template-draft'
import {pageTemplates,planLayout,standardLayout} from '../../src/lib/design/registry'
import {displayOf,publicDisplay,type DisplayRow,type Showcase} from '../../src/lib/design/showcase'
import type {BlockBinding} from '../../src/lib/design/public-model'

function layout(type:string,variant:string) {
  const runtime=standardLayout(type,variant)?.runtime
  assert.ok(runtime && 'blockType' in runtime && runtime.blockType==='intro')
  const view=displayOf(runtime.showcase)
  assert.equal(view?.sectionVariant,variant)
  return view!
}
function template(scene:string,variant:string) {
  const page=pageTemplates.find(t=>t.scene===scene)!
  const draft=templateDraft(page,page.roles[0],{title:'页面',slug:'demo',layout:[],leadMode:'auto'},[])
  const row=draft?.next.layout.find(block=>block.showcase?.sectionVariant===variant)
  assert.ok(row)
  return {view:row.showcase!,children:draft!.next.layout.filter(block=>block.showcase?.parent===row.blockKey)}
}
const image={src:'/media/approved.jpg',alt:'核准图片'}
const child=(key:string):DisplayRow=>({key,title:key,body:key+'正文',lead:false,binding:{image,action:{href:'/read/'+key,label:'阅读'}},view:{kind:'item',parent:'main'}})
const render=(view:Showcase,binding:BlockBinding={},items:DisplayRow[]=[],options:{preview?:boolean;selected?:string}={})=>
  renderToStaticMarkup(React.createElement(Panel,{main:{key:'main',title:'主标题',body:'正文',lead:false,view,binding},items,lang:'zh',...options}))

test('editorialSplit places the figure on the requested side and drops absent or ineligible media',()=>{
  const left=template('T04','mediaLeft').view
  const right=template('T05','mediaRight').view
  assert.deepEqual(template('T02','mediaRight').view,right)
  for(const view of [left,right]) {
    const html=render({...view,caption:'说明'},{image})
    assert.equal(html.indexOf('ed-art')<html.indexOf('ed-reading'),view===left)
    assert.match(html,/<figcaption>说明/)
    for(const missing of [undefined,{src:'/bad',alt:''},{src:'https://unapproved.invalid/a',alt:'图'}]) {
      const fallback=render(view,{image:missing})
      assert.match(fallback,/data-layout="textColumn"/)
      assert.doesNotMatch(fallback,/ed-art|ed-lab|<img/)
    }
    assert.equal(displayOf({...view,facts:['a','b','c','d','e']}),undefined)
  }
  assert.equal(displayOf({...left,kind:'chapter'}),undefined)
  assert.match(render({kind:'overview'},{image}),/ed-wide ed-office/)
  assert.match(render({kind:'chapter'}),/ed-lab/)
})

test('T01 and T06 use a single accessible horizontal selection, switching to equal cards below three',()=>{
  for(const scene of ['T01','T06']) {
    const {view,children}=template(scene,'horizontalAccordion')
    const rows=children.map(row=>child(row.blockKey))
    const html=render({...view,initial:2},{},rows)
    assert.match(html,/class="ed-accordion"/)
    assert.equal(html.match(/aria-controls=/g)?.length,rows.length)
    assert.equal(html.match(/aria-expanded="true"/g)?.length,1)
    assert.match(html,new RegExp('aria-expanded="true"><span data-field="title">'+rows[1].title))
    assert.match(render(view,{},rows,{selected:rows[2].key}),new RegExp('aria-expanded="true"><span data-field="title">'+rows[2].title))
    const two=render(view,{},rows.slice(0,2))
    assert.match(two,/class="ed-pairs"/)
    assert.equal(two.match(/<article/g)?.length,2)
    assert.doesNotMatch(two,/<details|aria-expanded/)
    assert.match(render({kind:'disclosure'},{},rows),/<details/)
    assert.doesNotMatch(render(view),/ed-page/)
  }
})

test('capacityBars preserves approved precision and scopes each scale and radar to comparable metrics',()=>{
  const view=layout('statsMetrics','capacityBars')
  const block={blockType:'intro',blockKey:'scale',version:1,variant:'split',title:'产能',showcase:view}
  assert.ok(planLayout({layout:[block],pageRole:'standard'}).issues.some(x=>x.path.endsWith('/showcase')))
  const bound={...view,facts:['a','b','c','d']}
  assert.deepEqual(planLayout({layout:[{...block,showcase:bound}],pageRole:'standard'}).issues,[])
  assert.deepEqual(publicDisplay(bound),view)
  const highlights=['250.00','1,000','500','10000'].map((value,i)=>({
    key:bound.facts[i],title:'指标'+i,value,unit:i===3?'千瓦':'吨',prefix:'',suffix:'',scope:'同一口径',display:value+(i===3?'千瓦':'吨'),
  }))
  const chart=render(view,{highlights})
  assert.equal(chart.match(/class="ed-ruler"/g)?.length,4)
  assert.equal(chart.match(/class="ed-radar"/g)?.length,1)
  assert.match(chart,/width:25%/)
  assert.match(chart,/250\.00/)
  assert.match(chart,/1,000/)
  assert.doesNotMatch(render(view,{highlights:highlights.slice(1)}),/ed-radar/)
  assert.doesNotMatch(render(view),/ed-page/)
  assert.match(render(view,{},[],{preview:true}),/当前无已发布数据/)
  assert.doesNotMatch(render({kind:'capacities'},{highlights}),/ed-ruler|ed-radar/)
  assert.equal(displayOf({...view,kind:'related'}),undefined)
})

test('memberDirectory filters approved page units, supports manual reading cards and preserves old related links',()=>{
  const enterprise=template('T04','memberDirectory').view
  const manual=template('T09','memberDirectory').view
  assert.equal(enterprise.sourceMode,'enterpriseUnits')
  assert.equal(manual.sourceMode,'manual')
  const members=['东部','西部'].map((location,i)=>({id:i+1,title:'成员'+i,body:'单位简介',detail:'/units/'+i,location,
    category:'domestic' as const,group:'产业组',unitType:'单位',businesses:[]}))
  const html=render(enterprise,{members})
  assert.match(html,/aria-label="按地区筛选"/)
  assert.match(html,/aria-label="按业务筛选"/)
  assert.match(html,/id="unit-1"/)
  assert.match(html,/href="\/units\/1"/)
  assert.doesNotMatch(render(enterprise,{members},[],{preview:true}),/href=/)
  assert.doesNotMatch(render(enterprise),/ed-page/)
  const cards=render(manual,{members},[child('one')])
  assert.match(cards,/type="search"/)
  assert.match(cards,/one正文/)
  assert.doesNotMatch(cards,/单位简介/)
  assert.equal(displayOf({kind:'related',sourceMode:'enterpriseUnits'}),undefined)
  assert.equal(displayOf({...manual,sourceMode:'unverified'}),undefined)
  assert.match(render({kind:'related'},{},[child('one')]),/ed-related/)
})

test('an empty first section yields its heading to the page, but the editor can still select it',()=>{
  const site={name:'站点',home:'/sites/public',designVersion:'v1' as const,theme:'enterprise-navy' as const,
    themeVersion:5 as const,enabledModules:{products:true,downloads:true,certificates:true}}
  for (const [type,variant] of [
    ['industryShowcase','memberDirectory'],['industryShowcase','horizontalAccordion'],['statsMetrics','capacityBars'],
    ['resourceSearch','quickSearchBar'],['honorsCredentials','certBadgeStrip'],['specComparison','dualUsageCards'],
    ['productCatalog','usageFinder'],
  ]) {
    const runtime=standardLayout(type,variant)!.runtime
    const row={...runtime,blockKey:'first',title:'区段标题',version:1}
    const page={title:'页面标题',pageRole:'standard' as const,leadMode:'auto' as const,layout:[row]}
    const display=(displayMode:'live'|'preview')=>renderToStaticMarkup(React.createElement(PortalPage,
      {site:{...site,displayMode},page,lang:'zh'}))
    const live=display('live')
    assert.equal(live.match(/<h1\b/g)?.length,1,variant)
    assert.match(live,/<h1[^>]*>页面标题<\/h1>/,variant)
    assert.doesNotMatch(live,/>区段标题</,variant)
    const preview=display('preview')
    assert.equal(preview.match(/<h1\b/g)?.length,1,variant)
    assert.match(preview,/<h1[^>]*>区段标题<\/h1>/,variant)
  }
})
