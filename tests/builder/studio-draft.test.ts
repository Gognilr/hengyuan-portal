import assert from 'node:assert/strict'
import test from 'node:test'
import type { BuilderRequest, BuilderTransport, PageSnapshot } from '../../src/components/admin/builder/contracts'
import { DraftQueue } from '../../src/components/admin/builder/draft-queue'

const page: PageSnapshot = {
  id:'42', siteId:'7', revision:3, locale:'zh', editableLayout:true,
  fields:{title:'首页', slug:'home', leadMode:'auto', layout:[]},
}

function editor(request: BuilderTransport) {
  let id = 0
  const queue = new DraftQueue(page, {
    session:{role:'site_editor', account:'editor', scopeKey:'scope', onAccessLost:() => assert.fail()},
    request,
  }, async () => 'denied', () => 'request-' + (++id))
  const close = queue.activate()
  return { queue, close }
}

test('页面输入、撤销重做和输入法结束均不写入，显式保存只提交一次并携带站点、页面和修订号', async t => {
  t.mock.timers.enable({apis:['setTimeout']})
  const sent: BuilderRequest[] = []
  const { queue, close } = editor(async command => {
    sent.push(command)
    return {status:200, body:{revision:4, issues:[]}}
  })
  t.after(close)
  queue.edit({...page.fields, title:'产品与服务'})
  t.mock.timers.tick(3100)
  assert.deepEqual(sent, [])
  queue.history('undo')
  queue.history('redo')
  queue.compose(true)
  assert.equal(await queue.save(), false)
  queue.compose(false)
  t.mock.timers.tick(3100)
  assert.deepEqual(sent, [])
  assert.equal(await queue.save(), true)
  assert.equal(await queue.save(), true)
  assert.deepEqual(sent, [{
    method:'PATCH', path:'/api/builder/v1/sites/7/draft',
    body:{pageId:'42', locale:'zh', requestId:'request-1', baseRevision:3, changes:{title:'产品与服务'}},
  }])
  assert.equal(queue.current().phase, 'clean')
})

test('保存结果未知时仅显式重试原请求，后续输入保留到下一次保存', async t => {
  t.mock.timers.enable({apis:['setTimeout']})
  const sent: BuilderRequest[] = []
  const { queue, close } = editor(async command => {
    sent.push(command)
    if (sent.length === 1) throw new Error('offline')
    return {status:200, body:{revision:sent.length + 2, issues:[]}}
  })
  t.after(close)
  queue.edit({...page.fields, title:'产品'})
  assert.equal(await queue.save(), false)
  assert.equal(queue.current().phase, 'retry')
  queue.edit({...page.fields, title:'产品目录'})
  assert.equal(await queue.save(), false)
  assert.deepEqual(sent[0], sent[1])
  assert.equal(queue.current().phase, 'dirty')
  t.mock.timers.tick(3100)
  assert.equal(sent.length, 2)
  assert.equal(await queue.save(), true)
  assert.deepEqual(sent[2].body, {pageId:'42', locale:'zh', requestId:'request-2', baseRevision:4, changes:{title:'产品目录'}})
})
