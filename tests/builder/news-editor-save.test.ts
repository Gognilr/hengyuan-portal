import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newNews, newsSummaryText, type NewsEntry } from '../../src/lib/builder/news-contract'
import { matchesInput, saveFailure } from '../../src/components/admin/builder/news-save'

test('新闻编辑区分地址重复、版本冲突、明确拒绝和未确认结果', () => {
  assert.equal(saveFailure({status:409,body:{code:'PATH_TAKEN'}}),'failed')
  assert.equal(saveFailure({status:409,body:{code:'STALE'}}),'conflict')
  assert.equal(saveFailure({status:409,body:{code:'KEY_REUSED'}}),'unverified')
  assert.equal(saveFailure({status:422,body:{code:'INVALID_PLAN'}}),'failed')
  for (const status of [0,200,202,408,429,500]) assert.equal(saveFailure({status,body:null}),'unknown')
})

test('新稿容许首次生成地址和默认摘要，同版回读不能悄悄丢掉正文、封面或译文术语', () => {
  const draft = {...newNews(),title:' 测试稿 ',content:'甲\n乙',cover:{id:3,revision:2}}
  const base = {siteRevision:1,postId:null,baseRevision:0}
  const command = {...base,action:'save' as const,draft}
  const normalized = {...draft,title:'测试稿',slug:'news-test',summary:newsSummaryText(draft)}
  const row:Pick<NewsEntry,'draft'|'terms'|'translation'> = {draft:normalized,terms:[]}
  assert.ok(matchesInput(command,row))
  assert.ok(!matchesInput(command,{...row,draft:{...normalized,content:'甲'}}))
  assert.ok(!matchesInput(command,{...row,draft:{...normalized,cover:{id:3,revision:3}}}))
  const translation = {title:'Story',content:'ABC',summary:'ABC',source:'Example'}
  const translate = {...base,postId:'32',action:'translate' as const,translation,terms:['ABC']}
  assert.ok(!matchesInput(translate,{...row,translation}))
  assert.ok(matchesInput(translate,{...row,translation,terms:['ABC']}))
})
