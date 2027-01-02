import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import type {Payload} from 'payload'
import {planLayout,standardLayout} from '../../src/lib/design/registry'
import {displayOf, publicDisplay} from '../../src/lib/design/showcase'
import {selectedSpecifications,specificationLink} from '../../src/lib/design/portable-sections'
import {specificationProducts} from '../../src/lib/site/section-specifications'
import type {PublicTechnicalSheet} from '../../src/lib/site/materials/technical-contract'
import {PortalPage} from '../../src/components/site/PortalPage'

const ref = {productId:'8',sheetId:'qa-table',columnIds:['right','left']}
const enabledModules = {products:true,downloads:true}
const spec = {kind:'specComparison',specification:ref}
const search = {kind:'resourceSearch',docCategories:['tds','msds']}
const block = {blockType:'intro',version:1,variant:'text',imageSlots:[],hidden:false}
const layout = [
  {...block,blockKey:'lead',title:'Network',variant:'locations',
    locations:[{key:'left',title:{zh:'North'}},{key:'right',title:{zh:'South'}}]},
  {...block,blockKey:'quality',title:'Technical summary',showcase:spec},
  {...block,blockKey:'documents',title:'Public documents',showcase:search},
]
const sheet:PublicTechnicalSheet = {
  id:'qa-table',version:'V2',title:'Parameters',
  columns:['left','right','extra'].map(id=>({kind:'grade',target:id,id,label:'Name '+id})),
  rows:Array.from({length:7},(_,i)=>({id:'row-'+i,summary:false,name:'Test '+i,cells:[
    {columnId:'left',unit:'s',raw:'3',operator:'=',lower:'3',upper:'',precision:'0',methodId:'m',
      method:'method',version:'v1',scope:'',specimen:'',condition:'',pending:false},
  ]})),
}

test('P04 independently composed sections validate their own module and binding',()=>{
  const plan=planLayout({layout,pageRole:'home',enabledModules})
  assert.deepEqual(plan.issues,[])
  assert.deepEqual(plan.dependencies,['products','downloads'])
  assert.equal(plan.leadKey,'lead')
  assert.ok(standardLayout('hero','dualLocations'))
  for (const variant of ['dualUsageCards','fullMatrixLink']) assert.ok(standardLayout('specComparison',variant))
  for (const variant of ['quickSearchBar','categoryEntryCards']) assert.ok(standardLayout('resourceSearch',variant))
  assert.equal(planLayout({layout,pageRole:'home',enabledModules:{}}).issues.filter(i=>i.code==='MODULE_OFF').length,2)
  for (const columnIds of [[],['x'],['x','x'],['a','b','c','d','e'],[' ','a']]) {
    assert.equal(displayOf({...spec,specification:{...ref,columnIds}}),undefined)
  }
  assert.equal(displayOf({...search,docCategories:['private']}),undefined)
  assert.equal(displayOf({...search,docCategories:[]}),undefined)
  assert.equal(displayOf({...search,sectionVariant:'dualUsageCards'}),undefined)
  assert.equal(displayOf({...spec,sectionVariant:'categoryEntryCards'}),undefined)
  assert.equal(displayOf({...spec,specification:{...ref,productId:'8.0'}}),undefined)
  assert.equal(displayOf({...spec,specification:{...ref,source:'unreviewed'}}),undefined)
  assert.equal(displayOf({...spec,kind:'cover'}),undefined)
  assert.deepEqual(publicDisplay(spec),{kind:'specComparison'})
  assert.ok(planLayout({layout:[{...layout[1],showcase:{kind:'specComparison'}}],pageRole:'home',enabledModules}).issues.length)
})

test('localized labels may change, selected IDs and empty cells do not',()=>{
  const projected=selectedSpecifications(ref,[sheet])!
  assert.deepEqual(projected.columns.map(col=>col.id),ref.columnIds)
  assert.equal(projected.rows.length,6)
  assert.equal(selectedSpecifications({...ref,sheetId:'gone'},[sheet]),undefined)
  assert.equal(selectedSpecifications(ref,[{...sheet,columns:sheet.columns.slice(1)}])?.columns.length,1)
  const page={title:'Home',pageRole:'home' as const,layout:layout.map(b=>({...b,...('showcase' in b && {showcase:publicDisplay(b.showcase)})}))}
  const site={name:'Fourth',home:'/sites/fourth',designVersion:'v1' as const,theme:'enterprise-navy' as const,themeVersion:1 as const,enabledModules}
  const html=renderToStaticMarkup(React.createElement(PortalPage,{site,lang:'zh',page,bindings:{
    quality:{specification:{name:'Product',sheet:projected,href:'/sites/fourth/products/coke'}},
    documents:{documentLibrary:'/sites/fourth/downloads'},
  }}))
  assert.match(html,/data-primary-lead="true"/)
  assert.match(html,/data-column-id="right">—<\/td>/)
  assert.match(html,/data-column-id="left"><bdi>3<\/bdi> s/)
  assert.doesNotMatch(html,/Name extra|Test 6|productId/)
  assert.match(html,/href="\/sites\/fourth\/products\/coke\?sheet=qa-table&amp;column=right&amp;column=left#technical-sheet"/)
  assert.equal(specificationLink('/sites/fourth/products/coke?lang=en',sheet,2),
    '/sites/fourth/products/coke?lang=en&sheet=qa-table&column=extra#technical-sheet')
  assert.match(html,/action="\/sites\/fourth\/downloads"/)
  assert.match(html,/href="\/sites\/fourth\/downloads\?type=tds"/)
  const removed=renderToStaticMarkup(React.createElement(PortalPage,{site,lang:'zh',page}))
  assert.doesNotMatch(removed,/Test 0|<table|<form|\/downloads\?type|Technical summary/)
})

test('foreign, unpublished, ambiguous or changed archive rows cannot supply technical data',async()=>{
  const product={id:8,slug:'item',site:4,_status:'published',updatedAt:'one',name:'Product'}
  for (const rows of [[{...product,site:5}],[{...product,_status:'draft'}],[product,{...product,id:9}],[product]]) {
    let calls=0
    const payload={find:async (opts:{overrideAccess:boolean;draft:boolean;context:{publicSiteScope:number}})=>{
      assert.equal(opts.overrideAccess,false)
      assert.equal(opts.context.publicSiteScope,4)
      assert.equal(opts.draft,false)
      return {docs:++calls===1 ? rows : [{...product,updatedAt:'two'}]}
    }} as unknown as Payload
    assert.deepEqual(await specificationProducts(payload,4,'zh',new Set([8])),[])
    assert.equal(calls,rows[0]===product && rows.length===1 ? 2 : 1)
  }
})

test('honors and the product finder are live sections and do not substitute data when a source is off',()=>{
  const honors=standardLayout('honorsCredentials','certBadgeStrip')!.runtime
  const finder=standardLayout('productCatalog','usageFinder')!.runtime
  const page={title:'Library',pageRole:'standard' as const,layout:[
    {...block,...honors,blockKey:'honors',title:'Accreditation'},
    {...block,...finder,blockKey:'find',title:'Product finder'},
  ]}
  const site={name:'Fourth',home:'/sites/fourth',designVersion:'v1' as const,theme:'enterprise-navy' as const,
    themeVersion:1 as const,enabledModules:{products:true,certificates:true}}
  assert.deepEqual(planLayout({...page,enabledModules:site.enabledModules}).issues,[])
  assert.equal(displayOf({kind:'honorsCredentials',categories:[]}),undefined)
  assert.equal(displayOf({kind:'honorsCredentials',categories:['private']}),undefined)
  const html=renderToStaticMarkup(React.createElement(PortalPage,{site,lang:'zh',page,bindings:{
    honors:{credentials:[{id:1,category:'system',title:'Test certificate',certCode:'QA-01',issuer:'Issuer',
      holder:'Fourth',scope:'test',issuedAt:'2026-01-01',validUntil:'2028-01-01',term:'current'}]},
    find:{finder:{action:'/sites/fourth/products',fields:[{name:'use',label:'Use',options:[{value:'id-1',label:'Application'}]}]}},
  }}))
  assert.match(html,/data-layout="certBadgeStrip"/)
  assert.match(html,/Test certificate/)
  assert.match(html,/action="\/sites\/fourth\/products"/)
  assert.match(html,/name="use"/)
  assert.match(html,/value="id-1"/)
  const empty=renderToStaticMarkup(React.createElement(PortalPage,{site,lang:'zh',page}))
  assert.doesNotMatch(empty,/Test certificate|Accreditation|Product finder|<form/)
})
