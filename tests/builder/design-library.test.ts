import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Panel } from '../../src/components/site/showcase/Panel'
import { PortalPage } from '../../src/components/site/PortalPage'
import { defaultIntent, planFor } from '../../src/components/admin/builder/starter'
import { templateDraft } from '../../src/components/admin/builder/template-draft'
import type { PageFields } from '../../src/components/admin/builder/contracts'
import { compileSite } from '../../src/lib/builder/compile'
import { canArrange, editableLayout, requireContentOnly } from '../../src/lib/builder/editable-layout'
import { parseSitePlan } from '../../src/lib/builder/site-plan-contract'
import { themeNames } from '../../src/lib/builder/workbench-contract'
import { blockCategories, blockRegistry, editableVariant, newsLayoutFor, pageTemplates, planLayout,
  standardBlockRegistry, standardLayout } from '../../src/lib/design/registry'
import { designThemes, resolveDesign, themePresets } from '../../src/lib/design/resolve'
import { displayOf, groupDisplays, positionsFootage } from '../../src/lib/design/showcase'
import { bulletinColumns } from '../../src/lib/site/bulletins'

const modules = ['products','news','procurement','downloads','inquiries']
const enabledModules = Object.fromEntries(modules.map(key => [key,true]))

test('P03 · five wizard presets compile to their own palettes without changing v1 snapshots', () => {
  assert.deepEqual(Object.keys(themeNames),designThemes)
  assert.equal(designThemes.length,5)
  for (const theme of designThemes) {
    const raw = planFor({...defaultIntent,theme,name:'预设检查',slug:'palette-check'})
    const parsed = parseSitePlan(JSON.stringify(raw))
    assert.ok(parsed.ok)
    const site = compileSite(parsed.plan)
    const design = resolveDesign(site)
    assert.equal(design.kind,'v1')
    assert.equal(design.theme,theme)
    assert.equal(design.themeVersion,5)
    assert.equal(design.surfaces[design.tone].paper,themePresets[theme][design.tone])
    assert.equal(design.shell.density,themePresets[theme].density)
    assert.deepEqual(design.issues,[])
    const previous = resolveDesign({...site,themeVersion:1})
    assert.equal(previous.kind,'v1')
    if (theme === 'enterprise-navy') assert.equal(previous.surfaces.light.paper,'#F7F5EF')
    if (theme === 'modern-chemical') assert.equal(previous.surfaces.light.paper,'#F6FAF9')
    if (theme === 'precision-carbon') assert.equal(design.surfaces.light.paper,'#F6F4EE')
    assert.equal(resolveDesign({...site,themeVersion:6}).kind,'unsupported')
  }
})

test('P03 · contract keys and variants resolve to supported native blocks, placement or shell settings', () => {
  const blocks = Object.values(standardBlockRegistry)
  assert.equal(blocks[0].type,'hero')
  assert.equal(blocks.length,16)
  assert.deepEqual(blockCategories.map(key => blocks.filter(block => block.category === key).length),[2,4,3,2,3,2])
  assert.equal(standardLayout('__proto__','constructor'),undefined)
  for (const block of blocks) {
    assert.equal(standardLayout(block.type,'constructor'),undefined)
    for (const key of Object.keys(block.variants)) {
      const layout = standardLayout(block.type,key)
      assert.ok(layout?.label)
      const runtime = layout.runtime
      if ('blockType' in runtime) {
        assert.ok(editableVariant(runtime.blockType,runtime.variant))
        if (runtime.blockType === 'intro' && runtime.showcase) assert.ok(displayOf(runtime.showcase),block.type)
      } else if ('original' in runtime) assert.ok(Object.hasOwn(blockRegistry,runtime.original))
      else if ('intakePlacement' in runtime) assert.equal(runtime.intakePlacement,'contact')
      else {
        const site = resolveDesign({designVersion:'v1',themeVersion:5,theme:'precision-carbon',shell:runtime})
        assert.equal(site.kind,'v1')
        assert.deepEqual(site.issues,[])
        assert.deepEqual({...site.shell,...runtime},site.shell)
      }
    }
  }
})

test('P03 · ten templates produce editable native layouts with scoped references and explicit module gates', () => {
  assert.deepEqual(pageTemplates.map(t=>t.scene),Array.from({length:10},(_,i)=>'T'+String(i+1).padStart(2,'0')))
  for (const template of pageTemplates) {
    for (const role of template.roles) {
      const fields:PageFields = {title:'页面标题',slug:role,layout:[],leadMode:'none',intakePlacement:'none'}
      const proposal = templateDraft(template,role,fields,modules)
      assert.ok(proposal,template.scene)
      assert.deepEqual(proposal.skipped,[])
      assert.deepEqual(fields.layout,[])
      assert.equal(proposal.next.title,fields.title)
      assert.equal(proposal.next.intakePlacement,role === 'contact' ? 'contact' : 'none')
      const layout = proposal.next.layout.map((row,i)=>({...row,id:String(i+1)}))
      assert.ok(layout.length > 0 && editableLayout(layout))
      assert.doesNotMatch(JSON.stringify(layout),/恒源|瑞来|临邑|波德申|productId|sheetId|targetPageId|mediaId/)
      const spec = layout.find(item => item.showcase?.kind === 'specComparison')
      if (spec?.showcase) {
        assert.equal(proposal.binding,spec.blockKey)
        assert.ok(planLayout({layout,pageRole:role,enabledModules}).issues.some(issue => issue.path.endsWith('/showcase')))
        spec.showcase.specification = {productId:'12',sheetId:'approved',columnIds:['a','b']}
      }
      assert.deepEqual(planLayout({layout,pageRole:role,enabledModules}).issues,[],template.scene)
      const reduced = templateDraft(template,role,fields,[])
      assert.ok(reduced)
      assert.deepEqual(planLayout({layout:reduced.next.layout,pageRole:role,enabledModules:{}}).issues,[],template.scene)
      assert.equal(reduced.next.intakePlacement,'none')
      assert.equal(templateDraft(template,role === 'home' ? 'contact' : 'home',fields,modules),undefined)
    }
  }
})

function layoutFor(scene:string) {
  const template=pageTemplates.find(item=>item.scene===scene)!
  const fields:PageFields={title:'页面标题',slug:'home',layout:[],leadMode:'auto'}
  return templateDraft(template,template.roles[0],fields,modules)!.next.layout
}

test('T01 · cover children switch the full frame and lose controls when only the parent remains',()=>{
  const layout=layoutFor('T01')
  const lead=layout[0]
  const plan=planLayout({layout,pageRole:'home',enabledModules})
  const {groups}=groupDisplays(plan.blocks,key=>key===lead.blockKey ?
    {image:{src:'/first.jpg',alt:'首图'},action:{label:'第一帧目标',href:'/first'}} : {},plan.leadKey)
  const group=groups.get(lead.blockKey)!
  assert.equal(group.items.length,2)
  const render=(selected?:string)=>renderToStaticMarkup(React.createElement(Panel,{...group,lang:'zh',still:true,selected}))
  const first=render()
  assert.equal(first.match(/<h1\b/g)?.length,1)
  assert.match(first,/aria-roledescription="轮播"/)
  assert.match(first,/aria-label="下一帧"/)
  assert.match(first,/href="\/first"/)
  const next=render(group.items[0].key)
  assert.match(next,/<h1[^>]*>产业布局<\/h1>/)
  assert.match(next,/data-photo="no"/)
  assert.doesNotMatch(next,/第一帧目标|first\.jpg/)
  const hidden=planLayout({layout:layout.map(row=>row.showcase?.parent===lead.blockKey ? {...row,hidden:true} : row),pageRole:'home',enabledModules})
  const only=groupDisplays(hidden.blocks,()=>({}),hidden.leadKey).groups.get(lead.blockKey)!
  assert.equal(only.items.length,0)
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(Panel,{...only,lang:'zh'})),/轮播控制|上一帧|下一帧/)
})

test('T08 · local checklist is independent from intake, and a banner only links to a resolved target',()=>{
  const layout=layoutFor('T08')
  const checklist=layout.find(row=>row.showcase?.kind==='localChecklist')!
  const banner=layout.find(row=>row.showcase?.kind==='banner')!
  checklist.body='产品名称\n交付要求\n\n产品名称'
  const plan=planLayout({layout:[checklist,banner],pageRole:'standard',enabledModules:{}})
  assert.deepEqual(plan.issues,[])
  assert.deepEqual(plan.dependencies,[])
  const {groups}=groupDisplays(plan.blocks,key=>key===banner.blockKey ? {action:{label:'进入供应商登记',href:'/supply'}} : {})
  const html=renderToStaticMarkup(React.createElement(Panel,{...groups.get(checklist.blockKey)!,lang:'zh'}))
  assert.equal(html.match(/type="checkbox"/g)?.length,2)
  assert.match(html,/交付要求/)
  assert.doesNotMatch(html,/<form|type="submit"/)
  const cta=groups.get(banner.blockKey)!
  const render=()=>renderToStaticMarkup(React.createElement(Panel,{...cta,lang:'zh'}))
  assert.match(render(),/href="\/supply">进入供应商登记/)
  cta.main.binding={}
  assert.doesNotMatch(render(),/<a\b/)
})

test('T01 / T02 / T03 · news-only layouts retain distinct presentations and require design permission',()=>{
  const site={name:'News',home:'/sites/news',designVersion:'v1' as const,theme:'enterprise-navy' as const,themeVersion:5 as const,enabledModules}
  assert.equal(canArrange({role:'site_editor',id:5,sites:[1]},'1','2'),false)
  assert.equal(canArrange({role:'site_admin',id:5,sites:[1]},'1','2'),true)
  for (const [scene,expected] of [['T01','cards'],['T02','list'],['T03','lead']] as const) {
    const row={...layoutFor(scene).find(b=>b.source==='news')!,id:'record'}
    const layout=newsLayoutFor(row.variant)
    assert.equal(layout,expected)
    assert.ok(editableLayout([row]))
    assert.equal(editableLayout([{...row,source:'pages'}]),undefined)
    assert.doesNotThrow(()=>requireContentOnly([row],[{...row,title:'新标题'}]))
    assert.throws(()=>requireContentOnly([row],[{...row,variant:'gallery'}]))
    const html=renderToStaticMarkup(React.createElement(PortalPage,{site,lang:'zh',
      page:{title:'Home',pageRole:'home',layout:[row]},bindings:{[row.blockKey]:{
        news:{layout},items:[{title:'News headline',href:'/sites/news/story'}],
      }}}))
    assert.ok(html.includes('class="hyn-feed" data-layout="'+expected+'"'))
    assert.equal(html.includes('data-lead="true"'),expected==='lead')
  }
})

test('T03 / T10 · product grids retain their own columns and series codes after covers disappear',()=>{
  const site={name:'Catalogue',home:'/sites/catalogue',designVersion:'v1',theme:'precision-carbon',themeVersion:5,enabledModules}
  const items=Array.from({length:5},(_,i)=>({title:'Product '+i,seriesCode:'SYN-'+i,eyebrow:'Shared category',
    href:'/sites/catalogue/products/item-'+i,image:{src:'/cover-'+i+'.jpg',alt:'Cover '+i}}))
  for (const [scene,variant] of [['T03','precisionTwoCol'],['T10','categoryFourCol']] as const) {
    const row={...layoutFor(scene).find(item=>item.source==='products')!,id:'product-index'}
    assert.equal(row.variant,variant)
    assert.ok(editableLayout([row]))
    assert.equal(editableLayout([{...row,source:'news',catalogView:null}]),undefined)
    const invalid=planLayout({layout:[{...row,source:'news',catalogView:null}],pageRole:'home',enabledModules})
    assert.ok(invalid.issues.some(issue=>issue.code==='BAD_SOURCE'))
    const render=(covers:boolean,layout:string=variant)=>renderToStaticMarkup(React.createElement(PortalPage,{
      site,lang:'zh',page:{title:'Catalogue',pageRole:'home',layout:[{...row,variant:layout}]},
      bindings:{[row.blockKey]:{items:covers?items:items.map(item=>({...item,image:undefined}))}},
    }))
    for (const covers of [true,false]) {
      const html=render(covers)
      assert.ok(html.includes('<ol class="hyp-index" data-layout="'+variant+'">'))
      assert.equal(html.match(/class="hyp-product-visual"/g)?.length,5)
      assert.equal(html.match(/<img\b/g)?.length ?? 0,covers?5:0)
      for (const item of items) {
        assert.ok(html.includes('href="'+item.href+'"'))
        if (!covers) assert.ok(html.includes('class="hyp-product-code">'+item.seriesCode+'<'))
      }
    }
    assert.match(render(true,'gallery'),/<ol class="hyp-index" data-layout="gallery">/)
    const noGallery=render(false,'gallery')
    assert.match(noGallery,/<ol class="hyp-index" data-layout="rows">/)
    assert.doesNotMatch(noGallery,/hyp-product-code|SYN-/)
  }
})

test('T06 / T08 · active tenders and disclosures use separate columns within one limit',()=>{
  const site={name:'Public',home:'/sites/public',designVersion:'v1' as const,theme:'enterprise-navy' as const,themeVersion:5 as const,enabledModules}
  const tenders=[{title:'采购 A',href:'/sites/public/news/a'},{title:'采购 B',href:'/sites/public/news/b'}]
  const notices=[{title:'公示 C',href:'/sites/public/news/c'}]
  const items=bulletinColumns({tenders,notices},2)
  assert.deepEqual(items.map(item=>item.title),['采购 A','公示 C'])
  for (const scene of ['T06','T08']) {
    const row={...layoutFor(scene).find(item=>item.source==='procurement')!,id:'notices'}
    assert.equal(row.variant,'procurementSplit')
    assert.ok(editableLayout([row]))
    assert.equal(editableLayout([{...row,source:'news'}]),undefined)
    const render=(entries:typeof items,variant=row.variant)=>renderToStaticMarkup(React.createElement(PortalPage,
      {site,lang:'zh',page:{title:'公告',pageRole:'standard',layout:[{...row,variant}]},
        bindings:{[row.blockKey]:{items:entries}}}))
    assert.match(render(items),/aria-label="采购招标".*采购 A.*aria-label="信息公示".*公示 C/)
    assert.doesNotMatch(render(items),/采购 B/)
    assert.doesNotMatch(render(bulletinColumns({tenders,notices:[]},5)),/信息公示/)
    assert.doesNotMatch(render(items,'rows'),/hyp-bulletin-columns/)
    assert.doesNotMatch(render([]),/hyp-bulletin-columns/)
  }
})

test('A placed, moved or hidden film archive does not reappear in the historical footer',()=>{
  const site={name:'Public',home:'/sites/public',designVersion:'v1' as const,theme:'enterprise-navy' as const,themeVersion:5 as const,enabledModules}
  const runtime=standardLayout('mediaGallery','footageArchive')!.runtime
  const archive={...runtime,version:1,blockKey:'film-archive',title:'影像集'}
  const note={blockType:'intro',variant:'text',version:1,blockKey:'note',title:'下一章'}
  const render=(layout:unknown[])=>renderToStaticMarkup(React.createElement(PortalPage,
    {site,lang:'zh',page:{title:'首页',pageRole:'home',layout},footageFor:row=>
      React.createElement(row.lead?'h1':'h2',{'data-block-key':row.key},row.title+'已发布影片')},
    positionsFootage(layout)? null:'旧版页尾影像'))
  assert.match(render([archive,note]),/<h1 data-block-key="film-archive">影像集已发布影片.*下一章/)
  assert.match(render([note,archive]),/下一章.*<h2 data-block-key="film-archive">影像集已发布影片/)
  assert.doesNotMatch(render([{...archive,hidden:true},note]),/已发布影片|旧版页尾影像/)
  assert.match(render([note]),/下一章.*旧版页尾影像/)
  const duplicate=planLayout({layout:[archive,{...archive,blockKey:'another-archive'}],pageRole:'home',enabledModules})
  assert.ok(duplicate.issues.some(issue=>issue.path==='/layout/1/showcase'))
})
