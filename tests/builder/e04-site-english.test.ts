import assert from 'node:assert/strict'
import test from 'node:test'
import { CommandError } from '../../src/lib/builder/command-utils'
import {
  matchesSiteEnglishDraft, planSiteEnglishChange, projectSiteTranslation,
} from '../../src/lib/builder/site-english-draft'

const child = {
  id:'child-1',pageId:43,href:'/work/example',targetKind:'page',
  label:{zh:'示例',en:null},description:{zh:'说明',en:'Original note'},
}
const home = { id:'home-1',pageId:41,href:'/',targetKind:'page',label:{zh:'首页',en:'Home'},children:[] }
const work = {
  id:'work-2',pageId:42,href:'/work',targetKind:'page',label:{zh:'项目',en:null},
  badge:{zh:'试行',en:'Pilot'},children:[child],
}
const all = {
  id:7,_status:'draft',updatedAt:'before',name:{zh:'示例企业',en:null},shortName:{zh:'示例',en:null},
  slug:'fixture',enabledModules:{bilingual:true},navigation:[home,work],
  seo:{metaDescription:{zh:'只读字段',en:'Keep this other English field'}},
}
const en = {
  ...all,name:null,shortName:null,
  navigation:[{...home,label:'Home'},{...work,label:null,badge:'Pilot',
    children:[{...child,label:null,description:'Original note'}]}],
}

test('E4 site English projection has no fallback or protected content/relationships beyond stable navigation identity', () => {
  const keys = new Set([41,42,43])
  assert.deepEqual(projectSiteTranslation(all,'en',6,keys),{
    locale:'en',revision:6,name:'',shortName:'',navigation:[
      {id:'home-1',pageId:41,label:'Home',children:[]},
      {id:'work-2',pageId:42,label:'',children:[{id:'child-1',pageId:43,label:''}]},
    ],
  })
  const zh = projectSiteTranslation(all,'zh',6,keys)
  assert.equal(zh.name,'示例企业')
  assert.equal(zh.navigation?.[1].children[0].label,'示例')
  const filtered = projectSiteTranslation(all,'en',6,new Set([41,42]))
  assert.equal(filtered.navigation,undefined)
  assert.equal(projectSiteTranslation({...all,navigation:[home,{...home,pageId:42}]},'en',6,keys).navigation,undefined)
})

test('E4 site English save only changes the supplied labels/names, preserving exact navigation structure and all other text', () => {
  const patch = planSiteEnglishChange(all,en,{
    name:' Example Company ',shortName:'Example',
    navigation:[{id:'home-1',children:[]},{id:'work-2',label:'Projects',children:[{id:'child-1',label:'Sample'}]}],
  })
  assert.deepEqual(patch.changes,{
    name:'Example Company',shortName:'Example',
    navigation:[en.navigation[0],{...en.navigation[1],label:'Projects',
      children:[{...en.navigation[1].children[0],label:'Sample'}]}],
  })
  const actual = {
    ...all,name:{zh:'示例企业',en:'Example Company'},shortName:{zh:'示例',en:'Example'},
    navigation:[home,{...work,label:{zh:'项目',en:'Projects'},children:[{...child,label:{zh:'示例',en:'Sample'}}]}],
    updatedAt:'later',
  }
  assert.equal(matchesSiteEnglishDraft(actual,patch.expected),true)
  assert.equal(matchesSiteEnglishDraft({...actual,_status:'published'},patch.expected),false)
  assert.equal(matchesSiteEnglishDraft({...actual,name:{...actual.name,zh:'改了中文'}},patch.expected),false)
  assert.equal(matchesSiteEnglishDraft({...actual,navigation:[...actual.navigation].reverse()},patch.expected),false)
  assert.equal(matchesSiteEnglishDraft({...actual,navigation:[home,{...actual.navigation[1],pageId:17}]},patch.expected),false)
  assert.equal(matchesSiteEnglishDraft({...actual,seo:null},patch.expected),false)
  assert.equal(matchesSiteEnglishDraft({...actual,enabledModules:{bilingual:false}},patch.expected),false)
  assert.equal(all.name.en,null)
  assert.equal(work.children[0].label.en,null)
})

test('E4 site English allows a name-only or partial labels draft without clearing another English value', () => {
  const names = planSiteEnglishChange(all,en,{name:'Example'})
  assert.deepEqual(names.changes,{name:'Example'})
  const labels = planSiteEnglishChange(all,en,{
    navigation:[{id:'home-1',children:[]},{id:'work-2',children:[{id:'child-1',label:'Sample'}]}],
  })
  assert.deepEqual(labels.changes,{navigation:[en.navigation[0],{...en.navigation[1],
    children:[{...en.navigation[1].children[0],label:'Sample'}]}]})
  assert.ok(matchesSiteEnglishDraft({...all,navigation:[home,{...work,children:[{...child,
    label:{zh:'示例',en:'Sample'}}]}]},labels.expected))
})

test('E4 site English binds badges and descriptions to their own levels and rejects shared edits or forged structure', () => {
  const canonical = [{id:'home-1',children:[]},{id:'work-2',children:[{id:'child-1'}]}]
  const editChild = (fields: Record<string,unknown>) => ({
    navigation:[canonical[0],{...canonical[1],children:[{id:'child-1',...fields}]}],
  })
  const original = structuredClone(all)
  const originalEn = structuredClone(en)
  const badge = planSiteEnglishChange(all,en,{
    navigation:[{...canonical[0],badge:'New campaign'},canonical[1]],
  })
  assert.deepEqual(badge.changes,{navigation:[{...en.navigation[0],badge:'New campaign'},en.navigation[1]]})
  assert.ok(matchesSiteEnglishDraft({...all,navigation:[{...home,badge:{en:'New campaign'}},work]},badge.expected,all))

  const note = planSiteEnglishChange(all,en,editChild({description:'Override'}))
  assert.deepEqual(note.changes,{navigation:[en.navigation[0],{...en.navigation[1],
    children:[{...en.navigation[1].children[0],description:'Override'}]}]})
  const translatedChild = {...child,description:{zh:'说明',en:'Override'}}
  const translatedWork = {...work,children:[translatedChild]}
  const saved = {...all,updatedAt:'later',navigation:[home,translatedWork]}
  assert.ok(matchesSiteEnglishDraft(saved,note.expected,all))
  assert.equal(matchesSiteEnglishDraft(all,note.expected,all),false)
  for (const changed of [
    {...translatedWork,badge:{zh:'试行',en:'Other'}},
    {...translatedWork,children:[{...translatedChild,description:{zh:'改动中文',en:'Override'}}]},
    {...translatedWork,children:[{...translatedChild,id:'other-child'}]},
    {...translatedWork,children:[{...translatedChild,pageId:41}]},
  ]) assert.equal(matchesSiteEnglishDraft({...saved,navigation:[home,changed]},note.expected,all),false)

  const revised = planSiteEnglishChange(all,en,{navigation:[canonical[0],{...canonical[1],badge:'Released'}]})
  assert.deepEqual(revised.changes,{navigation:[en.navigation[0],{...en.navigation[1],badge:'Released'}]})
  const withBadge = {...work,badge:{zh:'试行',en:'Released'}}
  assert.ok(matchesSiteEnglishDraft({...all,navigation:[home,withBadge]},revised.expected,all))
  assert.equal(matchesSiteEnglishDraft({...all,navigation:[home,{...withBadge,badge:{zh:'替换',en:'Released'}}]},
    revised.expected,all),false)
  assert.deepEqual(all,original)
  assert.deepEqual(en,originalEn)

  for (const invalid of [
    {slug:'replacement'}, {name:{zh:'替换'}},{name:'\u200B'},{name:''},{name:'a\u202Eevil'},{shortName:'x'.repeat(33)},
    {navigation:[...canonical].reverse()},{navigation:[canonical[0]]},
    {navigation:[{...canonical[0],pageId:8},canonical[1]]},
    {navigation:[{...canonical[0],href:'/hidden'},canonical[1]]},
    {navigation:[{...canonical[0],description:'Override'},canonical[1]]},
    {navigation:[{...canonical[0],badge:{zh:'替换',en:'New campaign'}},canonical[1]]},
    {navigation:[{...canonical[0],badge:'x'.repeat(25)},canonical[1]]},
    {navigation:[{...canonical[0],hidden:true,badge:'New campaign'},canonical[1]]},
    {navigation:[canonical[0],{...canonical[1],children:[{id:'forged',label:'Fake'}]}]},
    editChild({badge:'New campaign'}),
    editChild({description:{zh:'替换',en:'Override'}}),
    editChild({description:'x'.repeat(241)}),
    editChild({description:'Override',pageId:41}),
    editChild({description:'Override',id:'forged'}),
    {name:null}, {navigation:canonical},
  ]) assert.throws(()=>planSiteEnglishChange(all,en,invalid),CommandError)
})

test('E4 site English does not attempt a write when all-locale source data is ambiguous', () => {
  assert.throws(()=>planSiteEnglishChange({...all,name:'not localized'},en,{name:'Example'}),CommandError)
  assert.throws(()=>planSiteEnglishChange(all,{...en,navigation:[...en.navigation].reverse()},{
    navigation:[{id:'home-1',label:'Start',children:[]},{id:'work-2',children:[{id:'child-1'}]}],
  }),CommandError)
})
