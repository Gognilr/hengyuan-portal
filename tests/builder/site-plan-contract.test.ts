import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  parseSitePlan, SITE_PLAN_MAX_BYTES, type SitePlanV1,
} from '../../src/lib/builder/site-plan-contract'

const read = (file: string) => readFileSync('docs/v2/plan/data/' + file, 'utf8')
const example = read('site-plan.example.json')
const invalid: { cases: { id: string; pointer: string; value: unknown; expect: string }[] } =
  JSON.parse(read('invalid-cases.json'))

type Change = [string, unknown]
function changed(...changes: Change[]) {
  const plan: SitePlanV1 = JSON.parse(example)
  for (const [path, value] of changes) {
    const keys = path.split('/').slice(1)
    const target = keys.slice(0, -1).reduce<object>((obj, key) => Reflect.get(obj, key), plan)
    Reflect.set(target, keys.at(-1)!, value)
  }
  return JSON.stringify(plan)
}

function rejects(raw: string | Uint8Array, code: string, path?: string) {
  const result = parseSitePlan(raw)
  assert.equal(result.ok, false)
  assert.equal(result.issues.length, 1)
  const [first] = result.issues
  assert.equal(first.code, code)
  assert.equal(first.severity, 'error')
  if (path !== undefined) assert.equal(first.path, path)
  assert.equal('plan' in result, false)
}

test('P06 example and API-01 agree without writing a draft', () => {
  const api = JSON.parse(read('api-examples.json')).cases[0]
  assert.equal(api.caseId, 'API-01')
  const parsed = parseSitePlan(example)
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.plan, api.request.plan)
  assert.deepEqual({ issues: parsed.issues, summary: parsed.summary }, api.result)
})

for (const sample of invalid.cases) {
  test('SitePlan v1 ' + sample.id + ': ' + sample.expect, () => {
    const path = sample.id === 'N15' ? sample.pointer + '/source' : sample.pointer
    rejects(changed([sample.pointer, sample.value]), sample.expect, path)
  })
}

test('strict input, byte limit inclusive, code points not UTF-16 units', () => {
  const bytes = Buffer.from(example)
  const limit = Buffer.concat([bytes, Buffer.alloc(SITE_PLAN_MAX_BYTES - bytes.length, 32)])
  assert.equal(parseSitePlan(limit).ok, true)
  rejects(Buffer.concat([limit, Buffer.of(32)]), 'FORMAT', '')
  rejects(limit.toString() + ' ', 'FORMAT', '')
  rejects(Buffer.of(0xc0, 0x80), 'FORMAT', '')
  rejects('{', 'FORMAT', '')
  assert.ok(parseSitePlan(changed(['/site/name', '🌞'.repeat(80)])).ok)
  rejects(changed(['/site/name', '🌞'.repeat(81)]), 'FORMAT', '/site/name')
})

test('decoded duplicate members, nested array positions and JSON Pointer escaping', () => {
  const json = changed(['/site/name', '包含 "title": 和 {,[]\\} 的字符串'])
  assert.ok(parseSitePlan(json).ok)
  const repeated = json.replace('"key":"story"', '"k\\u0065y":"other","key":"story"')
  rejects(repeated, 'FORMAT', '/pages/1/blocks/0/key')
  rejects('{"a~/b":0,"a~/b":1}', 'FORMAT', '/a~0~1b')
  rejects(changed(['/site/toString', 'value']), 'FORMAT', '/site/toString')
})

test('structural errors take precedence and every semantic pass covers the complete plan', () => {
  const faults: [string, Change][] = [
    ['FORMAT', ['/site/unknown', 'x']],
    ['HOME_COUNT', ['/pages/0/role', 'standard']],
    ['DUPLICATE_KEY', ['/pages/2/key', 'work']],
    ['PATH_TAKEN', ['/pages/2/slug', 'news']],
    ['RESERVED_PATH', ['/pages/1/slug', 'news']],
    ['BAD_TARGET', ['/navigation/2/children', [{ label: '链接', to: 'missing' }]]],
    ['BAD_REFERENCE', ['/pages/0/blocks/0/target', 'missing']],
    ['MODULE_OFF', ['/pages/2/leadMode', 'finder']],
    ['MEDIA_SCOPE', ['/pages/0/blocks/0/mediaKey', 'image']],
  ]
  for (const [i, [code]] of faults.entries()) {
    rejects(changed(...faults.slice(i).map(([, change]) => change)), code)
  }
})

test('strict paths, independent page keys and page-scoped block keys', () => {
  for (const slug of ['a//b', 'a/b/c/d/e', 'a--b', 'a/' + 'b'.repeat(49), 'Home', 'a/./b']) {
    rejects(changed(['/pages/1/slug', slug]), 'FORMAT', '/pages/1/slug')
  }
  rejects(changed(['/pages/1/slug', 'products/archive']), 'RESERVED_PATH', '/pages/1/slug')
  rejects(changed(['/pages/1/slug', 'home']), 'HOME_COUNT')
  assert.ok(parseSitePlan(changed(
    ['/pages/1/slug', 'a/b/c/' + 'd'.repeat(48)], ['/pages/1/blocks/0/key', 'lead'],
    ['/navigation/1/children', [{ label: '项目', to: 'work' }]],
  )).ok)
})

test('manual and dynamic lists, module independence and non-transferable media grants', () => {
  const path = '/pages/0/blocks/1'
  const fields = { key: 'list', type: 'contentList', variant: 'rows', title: '列表', limit: 2 }
  rejects(changed([path, { ...fields, source: 'manual' }]), 'FORMAT', path + '/items')
  rejects(changed([path + '/source', 'pages']), 'FORMAT', path + '/items')
  rejects(changed(['/site/modules', ['bilingual']]), 'FORMAT')
  assert.ok(parseSitePlan(changed(['/site/locales', ['zh', 'en']], ['/site/modules', ['prices']])).ok)
  for (const source of ['news', 'products', 'procurement']) {
    const list: Change = [path, { ...fields, source }]
    rejects(changed(list), 'MODULE_OFF', path + '/source')
    assert.ok(parseSitePlan(changed(list, ['/site/modules', [source]])).ok)
  }
  const image = changed([path, {
    key: 'image', type: 'mediaFigure', variant: 'wide', mediaKey: 'photo', alt: '样图',
  }])
  assert.ok(parseSitePlan(image, new Set(['photo'])).ok)
  rejects(image, 'MEDIA_SCOPE', path + '/mediaKey')
})
