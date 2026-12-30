import assert from 'node:assert/strict'
import test from 'node:test'
import { displayOf, publicDisplay } from '../../src/lib/design/showcase'

test('the public page keeps presentation fields without editor reference lists or article IDs',()=>{
  const saved={kind:'contact',article:73,contacts:['service'],facts:['investment'],caption:'公开说明'}
  const projected=publicDisplay(saved)
  assert.deepEqual(projected,{kind:'contact',caption:'公开说明'})
  assert.ok(displayOf(projected))
  assert.deepEqual(saved.contacts,['service'])
  assert.equal(saved.article,73)
  assert.equal(publicDisplay({kind:'cover',extra:'ignored'}),undefined)
})

test('a cover with a linked story uses the bound label and never falls back to a scroll prompt',()=>{
  const cover={kind:'cover',button:'查看报道',splitAt:2}
  assert.deepEqual(publicDisplay({...cover,article:31}),{kind:'cover',splitAt:2})
  assert.deepEqual(publicDisplay(cover),cover)
})
