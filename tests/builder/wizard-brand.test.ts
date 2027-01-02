import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { parseSitePlan } from '../../src/lib/builder/site-plan-contract'
import { compileSite } from '../../src/lib/builder/compile'
import { defaultIntent, planFor } from '../../src/components/admin/builder/starter'

const seed = {...defaultIntent, name:'向导隔离测试', slug:'wizard-check'}
const brand = {primary:'#0B2D5B',accent:'#E86A17'}
const shell = {header:'top',footer:'directory',density:'compact'} as const

test('site creation compiles approved brand and shell, preserving the previous default plan', () => {
  const plain = planFor(seed)
  assert.equal(compileSite(plain).colorMode,'inherit')
  assert.equal(Object.hasOwn(plain.site,'shell'),false)
  assert.equal(Object.hasOwn(plain.site,'brand'),false)
  const parsed = parseSitePlan(JSON.stringify(planFor({...seed, brand, shell})))
  assert.ok(parsed.ok)
  const site = compileSite(parsed.plan)
  assert.equal(site.colorMode,'custom')
  assert.equal(site.brandPrimary,brand.primary)
  assert.equal(site.brandAccent,brand.accent)
  assert.deepEqual(site.shell,shell)
  assert.equal(site.siteStatus,'staging')
  assert.equal(site._status,'draft')
  assert.equal(site.listed,false)
})

test('server plan check rejects low contrast, malformed colors and unrecognized shell settings', () => {
  for (const proposed of [{...brand, primary:'#EEEEEE'}, {...brand, accent:'#abc'}, {...brand, primary:'invalid'}, {primary:brand.primary}]) {
    const plain=planFor(seed)
    const parsed = parseSitePlan(JSON.stringify({...plain,site:{...plain.site,brand:proposed}}))
    assert.ok(!parsed.ok)
    assert.match(parsed.issues[0].path,/^\/site\/brand\//)
  }
  const invalid=planFor({...seed,shell})
  assert.equal(parseSitePlan(JSON.stringify({...invalid,site:{...invalid.site,shell:{...shell,header:'bad'}}})).ok,false)
})
