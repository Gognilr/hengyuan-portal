import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PortalPage } from '../../src/components/site/PortalPage'
import { catalogue } from '../../src/components/site/Catalogue'
import { hasCatalogueLookup } from '../../src/components/site/operation-paths'
import { templateDraft } from '../../src/components/admin/builder/template-draft'
import { pageTemplates, planLayout, standardLayout } from '../../src/lib/design/registry'
import { displayFor, usesContacts } from '../../src/lib/design/showcase'
import { projectApplications } from '../../src/lib/site/applications'
import { ApplicationDetail, selectionPage } from '../../src/components/site/ruilai-d/Applications'
import { RuilaiDetail } from '../../src/components/site/ruilai-d/Detail'
import { applicationPair, carbonUse, facetUse, sheetLink } from '../../src/components/site/carbon-d/detail-model'
import { categoryRequirements } from '../../src/components/site/carbon-d/catalogue-model'
import { carbonApplicationScene, carbonProductUse, carbonShortcut } from '../../src/lib/site/carbon-content'
import { carbonReference } from '../../src/lib/site/materials/carbon-reference'
import { technicalTables } from '../../src/lib/site/materials/technical-projection'
import { ruilaiApplicationSections } from '../../src/lib/site/ruilai-application'
import { ruilaiR14Product, ruilaiSolidForm } from '../../src/lib/site/ruilai-r14'
import { sdrlxcSeed } from '../../src/seed-data/sdrlxc'
import { headlineParts } from '../../src/lib/site/editorial-lines'
import { investorHeading, investorOverview } from '../../src/lib/site/investor-relations'
import { disclosureCopy, ruilaiDisclosureDraft, ruilaiDisclosureOrigin } from '../../src/lib/site/ruilai-procurement-disclosure'

test('T01 full-cover product lookups resolve the form, usage ID and keyword even without global search',()=>{
  const site = {id:5,slug:'test',name:'企业',home:'/sites/test',siteStatus:'active',_status:'published',
    designVersion:'v1',theme:'modern-chemical',themeVersion:5,fullCover:true,
    enabledModules:{products:true,news:true,search:false,prices:false}}
  const path = site.home+'/products'
  const fields = {title:'主页',slug:'home',layout:[],leadMode:'auto' as const}
  const draft = templateDraft(pageTemplates.find(t=>t.scene==='T01')!,'home',fields,['products','news'])!
  const layout = [...draft.next.layout,{...standardLayout('productCatalog','usageFinder')!.runtime,
    blockKey:'finder',version:1,title:'用途快查'}]
  const page = {pageRole:'home' as const,title:fields.title,layout}
  const plan = planLayout({...page,enabledModules:site.enabledModules})
  assert.deepEqual(plan.issues,[])
  assert.equal(displayFor(plan.blocks[0])?.kind,'cover')
  const products = [
    {id:10,slug:'alpha',name:'材料甲',site:5,_status:'published',applications:[{id:'local-key',label:'铸造'}],
      forms:[{key:'lot',name:'专用交付形态'}]},
    {id:11,slug:'beta',name:'材料乙',site:5,_status:'published',applications:[{id:'other-key',label:'装配'}]},
  ]
  const graph = projectApplications({site,locale:'zh',products,pages:[{id:37,site:5,_status:'published',
    title:'应用页',slug:'applications/lot',featureKind:'application',relatedProducts:[10],
    applicationForms:[{productId:10,formKey:'lot'}]}]})
  const targets = graph.products.map(p=>({...p,substance:undefined}))
  const directory = (sp:Record<string,string>)=>catalogue(5,[],products,path,sp,targets,'zh')
  const options = directory({}).selectedOptions
  const html = renderToStaticMarkup(<PortalPage site={site} lang="zh" page={page} bindings={{
    finder:{finder:{action:path,fields:[{name:'use',label:'用途',options}]}}
  }}/>)
  for (const attr of ['action="/sites/test/products"','name="q"','name="use"','value="page:37"','value="local-key"']) {
    assert.ok(html.includes(attr),attr)
  }
  const names = (sp:Record<string,string>)=>{
    assert.ok(hasCatalogueLookup(sp))
    return directory(sp).result.docs.map(row=>row.name)
  }
  assert.deepEqual(names({use:'page:37'}),['专用交付形态'])
  assert.deepEqual(names({use:'local-key'}),['材料甲'])
  assert.deepEqual(names({q:'材料乙'}),['材料乙'])
  assert.deepEqual(names({use:'local-key',q:'材料乙'}),[])
  assert.deepEqual(names({use:'page:432'}),[])
  assert.equal(hasCatalogueLookup({category:'a',size:'0.5',use:'',q:' '}),false)
})

test('T07 separates headquarters, approved channels and departments while preserving old contact blocks',()=>{
  const fields = {title:'联系',slug:'contact',layout:[],leadMode:'auto' as const}
  const layout = templateDraft(pageTemplates.find(t=>t.scene==='T07')!,'contact',fields,['inquiries'])!.next.layout
  const site = {name:'企业',home:'/sites/test',designVersion:'v1',theme:'modern-chemical',themeVersion:5,fullCover:true,
    contact:{address:'总部地址',phone:'0534-001'},channels:{groups:[],sidebar:[],footer:[],
      contact:[{platform:'运营平台',name:'官方服务号',account:'official-channel',until:'2099-01-01T00:00:00Z'}]}}
  const departments = [{key:'sales',department:'商务部门',purpose:'业务咨询',phone:'0534-099',address:'',hours:'',email:'',external:''}]
  const page = {pageRole:'contact' as const,title:fields.title,layout}
  assert.deepEqual(planLayout(page).issues,[])
  assert.equal(usesContacts(layout[0].showcase?.kind),false)
  assert.equal(usesContacts(layout[1].showcase?.kind),true)
  const bindings = Object.fromEntries(layout.map(row=>[row.blockKey,{departments}]))
  const html = renderToStaticMarkup(<PortalPage site={site} lang="zh" page={page} bindings={bindings}/>)
  const visible = html.replace(/<[^>]+>/g,'')
  for (const text of ['商务部门','0534-099','官方服务号']) assert.equal(visible.split(text).length-1,1,text)
  assert.ok(visible.indexOf('总部地址')>=0 && visible.indexOf('总部地址')<visible.indexOf('官方服务号'))
  assert.ok(visible.indexOf('官方服务号')<visible.indexOf('商务部门'))
  const legacy = {...layout[0],blockKey:'legacy',showcase:{kind:'contact'}}
  const old = renderToStaticMarkup(<PortalPage site={site} lang="zh" page={{...page,layout:[legacy]}}
    bindings={{legacy:{departments}}}/>)
  assert.equal(usesContacts('contact'),true)
  assert.match(old,/商务部门/)
  assert.match(old,/0534-099/)
  assert.match(old,/官方服务号/)
})

test('IR uses the published site, language and live filings without exposing archive summaries',()=>{
  const site = {name:'示例企业',shortName:'示例',overview:'企业介绍',contact:{phone:'000-123',address:'编辑地址'},
    navigation:[{href:'/ir',label:'投资者',children:[
      {href:'/ir',label:'隐藏标题',hidden:true},{href:'/ir',label:'投资者专栏',description:'已发布的栏目介绍'},
    ]}]}
  assert.deepEqual(investorHeading(site,'zh'),{label:'投资者专栏',summary:'已发布的栏目介绍'})
  const active = {category:'hrc_filing' as const,title:'本期公开报告',summary:'摘要',exchangeTag:'市场 A',publishedAt:'2023-01-01'}
  const bulletin = {revision:1,until:'2024-01-01T00:00:00.000Z',attachmentsUntil:'',archive:'title',withdrawn:false,
    originId:null,originCode:'',correctionOf:null,correction:''}
  const cards = investorOverview(site,[{...active,title:'旧版',summary:'不再公开',bulletin},
    {...active,title:'已撤回',bulletin:{...bulletin,withdrawn:true}},active],'zh')
  assert.deepEqual(cards[0],{kind:'exchange',label:active.exchangeTag,title:active.title,summary:active.summary})
  assert.equal(cards.at(-1)?.title,site.contact.phone)
  assert.doesNotMatch(JSON.stringify(cards),/旧版|不再公开|已撤回/)
  assert.deepEqual(investorOverview({...site,designVersion:'v1'},[active],'zh'),[])
  assert.equal(investorHeading({...site,designVersion:'v1'},'en').label,'Investor relations')
})

test('carbon assignments survive title changes and do not bind unrelated records with the same display label',()=>{
  const renamed = {title:'新应用标题',href:'/sites/company/applications/steel?lang=en'}
  assert.equal(carbonApplicationScene(renamed.href),'steel')
  assert.equal(carbonApplicationScene('/sites/company/applications/other'),undefined)
  const product = {slug:'anode-grade-needle-coke',name:'新产品名称'}
  assert.equal(carbonProductUse(product),'anode')
  assert.equal(carbonShortcut({...product,seriesCode:'HY-FJ-ANODE'}),undefined)
  const unrelated = {slug:'other',name:'负极焦'}
  assert.equal(carbonProductUse(unrelated),undefined)
  const columns = [
    {id:'2',kind:'application' as const,target:'nipple',label:'修订后的用途乙'},
    {id:'1',kind:'application' as const,target:'electrode',label:'修订后的用途甲'},
  ]
  assert.deepEqual(applicationPair({id:'sheet',title:'指标',version:'1',columns,rows:[]}),[columns[1],columns[0]])
})

test('R14 comparison links and facets survive renamed, reordered local application IDs',()=>{
  const original = [{id:'id-1',label:{zh:'电极用',en:''}},{id:'id-2',label:{zh:'接头用',en:''}}]
  const draft = carbonReference(original,false)!
  draft.sheets[0].active = true
  draft.sheets[0].columns.reverse()
  const published = (labels:string[])=>technicalTables({technicalData:draft,
    applications:original.map(({id},i)=>({id,label:labels[i]}))},'zh')[0]
  const before = published(['电极用','接头用'])
  const after = published(['改后甲','改后乙'])
  assert.deepEqual(applicationPair(after).map(c=>c.target),['id-1','id-2'])
  assert.equal(sheetLink('/p',before,applicationPair(before)),sheetLink('/p',after,applicationPair(after)))
  const technical = {sheets:[after],samples:[]}
  assert.equal(carbonUse('id-1',technical),'electrode')
  assert.equal(facetUse('id-2',[{id:3,revision:'2',name:'产品',slug:'p',href:'/p',technical}]),'nipple')
  const columns = before.columns.map(({id,target,kind,label})=>({id,target,kind,label}))
  const sheet = {...before,columns}
  const samples = draft.samples.map(({id,sheetId,columnId,particleSize})=>
    ({id,sheetId,columnId,particleSize,name:'样品',processing:''}))
  assert.deepEqual(applicationPair(sheet),[])
  assert.deepEqual(applicationPair(sheet,samples).map(c=>c.target),['id-1','id-2'])
  assert.deepEqual(applicationPair({...sheet,id:'other'},samples),[])
  assert.deepEqual(applicationPair(sheet,samples.map(row=>({...row,columnId:'id-1'}))),[])
})

test('category requirements are scoped to the listed products and skip services',()=>{
  const product = {name:'产品',category:{slug:'zzj2',id:1},highlights:[{title:'编辑项目',detail:'核对批次说明'}]}
  assert.deepEqual(categoryRequirements([product,{...product,entryKind:'service'},
    {...product,category:{slug:'other',id:2}}],'zzj2'),[['编辑项目','核对批次说明']])
})

test('Ruilai keeps the R14 short name and introduction only on unchanged original fields',()=>{
  const original = sdrlxcSeed.products.find(row=>row.slug==='maleic-anhydride')!
  const first = {...original,...original.zh}
  assert.deepEqual(ruilaiR14Product(first,'zh'),{classicName:true,summary:undefined,subtitle:undefined,highlights:undefined})
  const changed = ruilaiR14Product({...first,name:'新名',summary:'编辑摘要',highlights:[{title:'查验',detail:'新说明'}]},'zh')
  assert.deepEqual(changed,{classicName:false,summary:'编辑摘要',subtitle:undefined,highlights:[{title:'查验',detail:'新说明'}]})
  assert.equal(ruilaiR14Product({...first,seriesCode:'different'},'zh').classicName,false)
  const key = 'f-'+'a'.repeat(24)
  assert.deepEqual(ruilaiSolidForm([{key:'solid',name:'新名称'}]),['solid','新名称'])
  assert.deepEqual(ruilaiSolidForm([{key,name:'固酐'}]),[key,'固酐'])
  assert.equal(ruilaiSolidForm([{key,name:'未确定形态'}]),undefined)
  assert.equal(ruilaiSolidForm([{key:'liquid',name:'固酐'}]),undefined)
  assert.equal(ruilaiSolidForm([{key,name:'固酐'},{key:'f-'+'b'.repeat(24),name:'固态顺酐'}]),undefined)
})

test('Ruilai renders each application block once inside the brand frame and retains unrelated modules',()=>{
  const block = (blockKey:string,kind:string,title:string,body:string,parent?:string)=>
    ({blockKey,blockType:'intro',version:1,variant:'text',title,body,showcase:{kind,...(parent && {parent})}})
  const layout = [
    block('opening','cover','发布主标题','主视觉说明'),block('story','feature','应用段落','编辑正文'),
    block('fact','item','材料名称','材料说明','story'),block('method','chapter','原料说明','来源说明'),
    block('route','sequence','发布路径','路径说明'),block('first','item','步骤','具体原料','route'),
    block('faq','disclosure','问答',''),block('question','item','如何核对？','按合同核对','faq'),
    {...block('hidden','item','隐藏标题','隐藏正文','route'),hidden:true},
    {blockType:'intro',blockKey:'more',version:1,variant:'text',title:'保留区块',body:'独立模块'},
  ]
  const sections = ruilaiApplicationSections({pageRole:'feature',locale:'zh',layout})
  assert.equal(sections?.lead?.title,'发布主标题')
  const home = '/sites/test',wind = home+'/applications/wind'
  const use = {id:1,slug:'applications/wind',href:wind,title:'应用名称'}
  const guide = {id:2,slug:'applications/sample',href:home+'/applications/sample',title:'选型问题'}
  const other = {id:3,slug:'applications/general',href:home+'/applications/general',title:'一般应用'}
  const links = {home,wind,uses:[use,guide,other]}
  const site = {name:'站点',home,theme:'modern-chemical',themeVersion:1,designVersion:'v1',fullCover:true,
    identity:{key:'ruilai' as const},ruilaiLinks:links}
  function render(row:typeof use) {
    const html = renderToStaticMarkup(<PortalPage lang="zh" site={site} page={{pageRole:'feature',title:row.title,layout}}
      ruilaiBody={<ApplicationDetail lang="zh" links={links} application={{...row,sections,body:'应用正文',products:[]}}/>}>
      <p>附加内容</p>
    </PortalPage>)
    assert.equal(html.match(/<h1\b/g)?.length,1)
    assert.ok(html.includes('class="rd-site"'))
    const visible = html.replace(/<[^>]+>/g,'')
    for (const text of ['发布主标题','主视觉说明','编辑正文','应用正文','来源说明','发布路径','具体原料',
      '问答','如何核对？','按合同核对','保留区块','附加内容']) {
      assert.equal(visible.split(text).length-1,1,row.slug+' / '+text)
    }
    if (row!==other) assert.equal(visible.split('材料说明').length-1,1)
    else assert.ok(html.includes('data-block-key="fact"'))
    assert.ok(!html.includes('隐藏正文'))
    return html
  }
  const film = render(use)
  for (const text of ['发布主标题','主视觉说明','编辑正文','应用正文','材料说明','原料说明','发布路径','具体原料']) {
    assert.ok(film.includes(text),text)
  }
  assert.doesNotMatch(film,/隐藏正文|不饱和聚酯树脂/)
  const selection = render(guide)
  assert.match(selection,/如何核对？/)
  assert.match(selection,/按合同核对/)
  assert.doesNotMatch(selection,/先确认计量基础/)
  assert.ok(render(other).includes('一般应用'))
})

test('product stories use the linked published application and product checklist',()=>{
  const home = '/sites/test', href = home+'/products/maleic-anhydride', wind = home+'/applications/wind'
  const app = {id:2,title:'核准故事',slug:'applications/wind',href:wind,summary:'核准简介'}
  const html = renderToStaticMarkup(<RuilaiDetail links={{home,maleic:href,wind,uses:[app]}} lang="zh"
    slug="maleic-anhydride" back={home+'/products'} highlights={[{title:'确认项目',detail:'确认说明'}]}
    industry={{product:{id:1,title:'产品名称',href,applications:[app],supplyState:'unverified'},
      grades:[],table:{state:'no-grades',columns:[],rows:[]},delivery:undefined,technical:undefined}}>
    <span>公开资料</span>
  </RuilaiDetail>)
  for (const text of ['核准故事','核准简介','确认项目','确认说明']) assert.ok(html.includes(text),text)
  assert.doesNotMatch(html,/交付形态请单独确认|到风的形状/)
})

test('Ruilai selection uses the published page slug, including when a different page copies its title',()=>{
  const home = '/sites/test'
  const guide = {id:1,title:'已编辑标题',summary:'已编辑摘要',slug:'applications/sample',href:home+'/applications/sample'}
  const other = {...guide,id:2,slug:'applications/other',href:home+'/applications/other'}
  const links = {home,uses:[other,guide]}
  assert.equal(selectionPage(links,'sample'),guide)
  assert.equal(selectionPage(links,'unknown'),undefined)
  assert.equal(selectionPage({...links,uses:[guide,{...guide,id:3}]},'sample'),undefined)
  const render = (row:typeof guide)=>renderToStaticMarkup(<ApplicationDetail links={links} lang="zh"
    application={{...row,products:[],body:'页面正文'}}/>)
  const html = render(guide)
  assert.match(html,/tx-diaghead/)
  assert.match(html,/<h1[^>]*>已编辑标题/)
  assert.match(html,/已编辑摘要/)
  assert.match(html,/页面正文/)
  assert.doesNotMatch(render(other),/tx-diaghead/)
})

test('Ruilai product detail prefers the published name and summary without inferring production from another form',()=>{
  const home = '/sites/test',href = home+'/products/maleic-anhydride'
  const html = renderToStaticMarkup(<RuilaiDetail links={{home,maleic:href,solid:href+'?form=solid'}} lang="zh"
    slug="maleic-anhydride" back={home+'/products'} summary="本版产品简介" picture={null}
    industry={{product:{id:1,title:'已改名的产品',href,applications:[],supplyState:'unverified'},
      grades:[],table:{state:'no-grades',columns:[],rows:[]},delivery:undefined,technical:undefined}}>
    <span>公开资料</span>
  </RuilaiDetail>)
  assert.match(html,/<h1[^>]*>已改名的产品/)
  assert.match(html,/本版产品简介/)
  assert.doesNotMatch(html,/已产出固酐|固酐已产出/)
})

test('disclosure layout uses the record identity and dates, keeping amended text and headings intact',()=>{
  const row = {...ruilaiDisclosureDraft,category:'disclosure'}
  assert.equal(ruilaiDisclosureOrigin({...row,title:'编辑后的公示'}),true)
  assert.equal(ruilaiDisclosureOrigin({...row,slug:'other'}),false)
  const result = disclosureCopy('阶段记录\n2025.01.01　已公告　有效说明\n2025.02.30　无效　保留为正文')
  assert.equal(result.heading,'阶段记录')
  assert.deepEqual(result.steps,[{date:'2025.01.01',stage:'已公告',description:'有效说明'}])
  assert.deepEqual(result.paragraphs,['2025.02.30　无效　保留为正文'])
  assert.deepEqual(headlineParts('自定义\n换行',4),['自定义','换行'])
  assert.deepEqual(headlineParts('新版中文标题',4),['新版中文','标题'])
  assert.deepEqual(headlineParts('Unbroken',4,1),['Unbroken'])
})
