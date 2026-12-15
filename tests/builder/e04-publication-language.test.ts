import assert from 'node:assert/strict'
import test from 'node:test'
import {
  firstPageLanguageIssues, hasVisiblePublicationText, siteLanguageIssues,
} from '../../src/lib/builder/publication-language'

test('E4 diagnostics identify independent site and nested nav labels in the requested locale', () => {
  const localized = {
    name:' ',shortName:null,
    navigation:[
      { targetKind:'page',pageId:10,label:'Home',badge:null,children:[
        { targetKind:'page',pageId:11,label:'',description:null },
      ] },
      { targetKind:'page',pageId:12,label:null },
    ],
  }
  assert.deepEqual(siteLanguageIssues(localized,'en',true).map(i=>i.path),[
    '/site/name','/site/shortName','/site/navigation/0/children/0/label','/site/navigation/1/label',
  ])
  for (const issue of siteLanguageIssues(localized,'en',true)) {
    assert.equal(issue.code,'MISSING_TRANSLATION')
    assert.equal(issue.severity,'error')
    assert.match(issue.message,/英文/)
  }
  assert.deepEqual(siteLanguageIssues(localized,'en',false).map(i=>i.path),['/site/name','/site/shortName'])
})

test('E4 does not turn present source text into a translation or infer a translation by similarity', () => {
  const en = { name:null,shortName:'Unified Brand',navigation:[{label:null}] }
  const zh = { name:'示例站点',shortName:'Unified Brand',navigation:[{label:'首页'}] }
  assert.deepEqual(siteLanguageIssues(zh,'zh',true),[])
  assert.deepEqual(siteLanguageIssues(en,'en',true).map(i=>i.path),['/site/name','/site/navigation/0/label'])
  assert.equal(en.name,null)
  assert.equal(en.navigation[0].label,null)
  // Identical proper names deliberately supplied in both locales are valid.
  assert.deepEqual(siteLanguageIssues({ name:'Unified Brand',shortName:'Unified Brand' },'en',true),[])
})

test('E4 first publication pinpoints required native block translations, skips optional and hidden fields', () => {
  const page = {
    title: null, pageHero:{summary:null}, seo:{metaTitle:null},
    layout:[
      { blockType:'intro',title:'Overview',body:null },
      { blockType:'richText',title:null,body:{root:{type:'root',children:[]}} },
      { blockType:'mediaFigure',alt:'\u200B',body:null },
      { blockType:'contentList',title:'Related pages',source:'manual',items:[{label:'',pageId:4}] },
      { blockType:'contactInfo',title:'Contact',body:null },
      { blockType:'contactInfo',title:null,body:null,hidden:true },
      { blockType:'legacyWidget',title:null },
    ],
  }
  assert.deepEqual(firstPageLanguageIssues(page,'en').map(i=>i.path),[
    '/title','/layout/1/body','/layout/2/alt','/layout/3/items/0/label','/layout/4/body',
  ])
  const completed = { title:'Title',layout:[
    {blockType:'intro',title:'Overview',body:null},
    {blockType:'richText',body:{root:{type:'root',children:[{type:'paragraph',children:[{type:'text',text:'Read this'}]}]}}},
    {blockType:'mediaFigure',alt:'Chart'},
    {blockType:'contentList',title:'Related pages',source:'manual',items:[{label:'Learn more',pageId:3}]},
    {blockType:'contactInfo',title:'Contact',body:'Approved text'},
  ] }
  assert.deepEqual(firstPageLanguageIssues(completed,'en'),[])
  assert.equal(firstPageLanguageIssues({title:''},'zh')[0]?.code,'MISSING_REQUIRED_TEXT')
})

test('E4 neither whitespace nor invisible text is accepted as a completed required field', () => {
  for (const value of [undefined,null,42,'','\r\n\t \u00a0','\u200b\u200e\u2060\ufeff\u202e','\x00\x1f']) {
    assert.equal(hasVisiblePublicationText(value),false)
  }
  assert.ok(hasVisiblePublicationText('示例站点'))
  assert.ok(hasVisiblePublicationText(' Example Site '))
  assert.equal(siteLanguageIssues({name:'\u200B',shortName:'\u00A0'},'en',true).length,2)
})
