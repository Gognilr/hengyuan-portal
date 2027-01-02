import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readNews, statusOf } from '../../src/components/admin/builder/news-reader'
import { defaultNewsRules, newNews, type NewsEntry, type NewsLibrary } from '../../src/lib/builder/news-contract'

const story: NewsEntry = {
  id:'7', revision:3, draft:{...newNews(), title:'新闻草稿', publishedAt:'2026-12-16'},
  terms:[], published:[], submitted:[], attachments:[], translationState:'missing', canPublishEnglish:false,
  withdrawn:false, pending:true, edit:true, translate:false, publish:true, withdraw:false, restore:false,
}
const library: NewsLibrary = {
  siteId:'1', siteRevision:1, entries:[story], covers:[], rules:defaultNewsRules, rulesRevision:0,
  bilingual:true, create:false, design:false, publishRules:false, glossary:[],
}
const schedule = {runAt:'2026-12-17T01:00:00.000Z', baseRevision:2}

test('新闻排期保留锁定版本，不能通过刊发日期猜测排期或改写稿件状态', () => {
  assert.ok(readNews(library,'1'))
  assert.equal(story.schedule,undefined)
  const latest = {...story,schedule}
  assert.ok(readNews({...library,entries:[latest]},'1'))
  assert.equal(statusOf(latest),'草稿')
  assert.notEqual(latest.schedule.baseRevision,latest.revision)
  assert.equal(statusOf({...latest,pending:false,published:['zh']}),'已发布')
})

test('列表拒收不具备发布权限的排期、无时区的时间和无效版本', () => {
  const accepts = (value: unknown, publish=true) =>
    readNews({...library,entries:[{...story,schedule:value,publish}]},'1')
  assert.equal(accepts(schedule,false),false)
  assert.equal(accepts(undefined,false),true)
  for (const invalid of [null,{}, {runAt:schedule.runAt}, {baseRevision:1},
    {...schedule,runAt:'2026-12-17T09:00'}, {...schedule,runAt:'invalidZ'},
    {...schedule,baseRevision:0}, {...schedule,baseRevision:'2'}]) {
    assert.equal(accepts(invalid),false)
  }
})
