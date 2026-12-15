import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { planOffline, type LayoutReference } from '../../src/lib/builder/offline/planner'
import { previewProjectGallery, type ReviewContext } from '../../src/lib/builder/offline/revision'

const brief = { name: '虚构青瓷工作室', slug: 'kiln-studio', brief: '先展示项目，再提供联系入口，无图' }

test('四种起步均生成相互独立的同内容主题对照，不需要客户、图片或外部业务资料', () => {
  const pages = {
    blank: ['home'],
    brand: ['home', 'about', 'contact'],
    services: ['home', 'work', 'contact'],
    catalog: ['home', 'contact'],
  }
  for (const [starterKey, expected] of Object.entries(pages)) {
    const input = { ...brief, starterKey, requirements: ['no-image'] }
    const result = planOffline(input)
    assert.deepEqual(result, planOffline(input))
    assert(result.state === 'review')
    assert.equal(result.estimatedCost, 0)
    assert.equal(result.candidates.length, 2)
    const [first, second] = result.candidates
    assert.deepEqual(first.plan.pages.map(page => page.key), expected)
    assert.deepEqual(first.plan.navigation.map(item => item.to), expected)
    assert.deepEqual(first.plan.site.modules, starterKey === 'catalog' ? ['products'] : [])
    assert.equal(first.plan.site.starterKey, starterKey)
    assert.equal(first.plan.schemaVersion, '1.0')
    assert.equal(first.plan.pages.filter(page => page.role === 'home').length, 1)
    assert.equal(first.plan.pages[0].leadMode === 'finder', starterKey === 'catalog')
    assert.equal(first.plan.pages[0].blocks.length === 0, starterKey === 'blank')
    assert.equal(first.plan.pages[0].blocks.some(block =>
      block.type === 'contentList' && block.source === 'products'), starterKey === 'catalog')
    assert.doesNotMatch(JSON.stringify(first.plan), /https?:|mediaKey|mediaFigure|@|_status|listed|published/)
    assert(first.unverified.includes('/site/name'))
    for (const page of first.plan.pages.slice(1)) {
      assert(page.blocks.some(block => block.type === 'richText' && block.body.startsWith('待核')))
    }
    assert.notEqual(first.plan.site.theme, second.plan.site.theme)
    assert.deepEqual(second.diff, [{ path: '/site/theme', before: first.plan.site.theme, after: second.plan.site.theme }])
    const comparison = structuredClone(second.plan)
    comparison.site.theme = first.plan.site.theme
    assert.deepEqual(comparison, first.plan)
    second.plan.pages[0].title = '改动另一个方案'
    assert.equal(first.plan.pages[0].title, input.name)
  }
})

test('未知能力、模板、无明确意图和格式错误不降级成默认站点', () => {
  const cases = [
    [{ starterKey: 'open' }, 'CHOOSE_STARTER'],
    [{ starterKey: 'constructor' }, 'CHOOSE_STARTER'],
    [{ brief: '我想建站' }, 'CHOOSE_STARTER'],
    [{ brief: '展示项目与产品目录' }, 'CHOOSE_STARTER'],
    [{ requirements: ['checkout'] }, 'UNSUPPORTED'],
    [{ requirements: ['products'] }, 'UNSUPPORTED'],
    [{ theme: 'invented' }, 'CHOOSE_THEME'],
    [{ name: '   ' }, 'FORMAT'],
    [{ slug: '../site' }, 'FORMAT'],
    [{ shortName: '字'.repeat(33) }, 'FORMAT'],
  ] as const
  for (const [change, code] of cases) {
    const result = planOffline({ ...brief, ...change })
    assert(result.state === 'waiting')
    assert.equal(result.issues[0].code, code)
    assert.deepEqual(result.candidates, [])
  }
  const inferred = planOffline({ ...brief, name: '🪴'.repeat(40) })
  assert(inferred.state === 'review')
  assert.equal(inferred.candidates[0].plan.site.starterKey, 'services')
  assert.equal(inferred.candidates[0].plan.site.shortName, '🪴'.repeat(32))
})

test('未授权、撤销、过期、重复或设备不符时，不读描述；仅接纳受控布局枚举', () => {
  const grant: LayoutReference = {
    key: 'layout-one', active: true, scope: 'layout', device: 'mobile', expiresAt: 3000,
    layout: { tone: 'dark', index: 'gallery' },
  }
  const request = { ...brief, referenceKey: grant.key }
  const context = { device: 'mobile' as const, now: 1000, grants: [grant] }
  const denied = { ...grant, get layout(): never { throw new Error('不应读取未授权描述') } }
  const revoked = { ...grant, active: false, get layout(): never { throw new Error('撤权后不应读取') } }
  for (const ctx of [
    undefined,
    { ...context, grants: [revoked] },
    { ...context, now: 3000, grants: [denied] },
    { ...context, device: 'desktop' as const, grants: [denied] },
    { ...context, grants: [grant, denied] },
  ]) {
    const result = planOffline(request, ctx)
    assert(result.state === 'waiting')
    assert.equal(result.issues[0].code, 'REFERENCE_SCOPE')
  }
  const proposal = planOffline(request, context)
  assert(proposal.state === 'review')
  assert.equal(proposal.candidates[0].plan.site.theme, 'industrial-blue-dark')
  assert.equal(proposal.candidates[0].plan.pages[0].blocks[1].variant, 'gallery')
  assert.equal(proposal.rationale.layoutSource, grant.key)
  assert(!JSON.stringify(proposal.candidates).includes(grant.key))
})

test('API-11/12 固定夹具：只预览允许的变体，不写回、不丢失其他字段', () => {
  const data = new URL('../../docs/v2/plan/data/', import.meta.url)
  const example = JSON.parse(readFileSync(new URL('site-plan.example.json', data), 'utf8'))
  const api = JSON.parse(readFileSync(new URL('api-examples.json', data), 'utf8'))
  const preview = api.cases.find((item: { caseId: string }) => item.caseId === 'API-11')
  const select = api.cases.find((item: { caseId: string }) => item.caseId === 'API-12').request
  const { target, allowPaths } = preview.request
  const scope: ReviewContext = {
    actorId: 'editor', siteId: target.siteId, pageId: target.pageId, revision: target.baseRevision,
    allowPaths, now: 1000, canEdit: true, layout: example.pages[0].blocks,
  }
  const original = structuredClone(scope)
  const { candidateId, diff } = preview.result
  const extra = { path: '/telephone', before: '', after: '不允许改动' }
  assert.deepEqual(previewProjectGallery(scope, candidateId, [...diff, extra]), {
    state: 'rejected', code: 'SCOPE_VIOLATION', status: 422,
  })
  const candidate = previewProjectGallery(scope, candidateId, diff)
  assert(candidate.state === 'review')
  assert.deepEqual(candidate.result, preview.result)
  candidate.result.diff[0].after = 'tampered'
  const next = candidate.previewSelection(scope, select)
  assert(next.state === 'review')
  const expected = structuredClone(scope.layout)
  expected[1].variant = 'gallery'
  assert.deepEqual(next.layout, expected)
  assert.deepEqual(candidate.previewSelection(scope, { ...select, selectedPaths: [...allowPaths, '/title'] }), {
    state: 'rejected', code: 'SCOPE_VIOLATION', status: 422,
  })
  for (const [change, code] of [
    [{ actorId: 'other' }, 'SCOPE_VIOLATION'],
    [{ siteId: 'other' }, 'SCOPE_VIOLATION'],
    [{ pageId: 'other' }, 'SCOPE_VIOLATION'],
    [{ canEdit: false }, 'SCOPE_VIOLATION'],
    [{ allowPaths: [] }, 'SCOPE_VIOLATION'],
    [{ now: scope.now + 900000 }, 'CANDIDATE_EXPIRED'],
    [{ revision: scope.revision + 1 }, 'STALE'],
    [{ layout: [...scope.layout].reverse() }, 'STALE'],
  ] as const) {
    const result = candidate.previewSelection({ ...scope, ...change }, select)
    assert(result.state === 'rejected')
    assert.equal(result.code, code)
  }
  assert.deepEqual(scope, original)
})
