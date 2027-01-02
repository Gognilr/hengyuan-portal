// Run with node --import tsx --test tests/builder/qianyu-workspace.test.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { createElement as element } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'

// Only the component markup matters here. Production CSS is checked in the browser.
const css = registerHooks({
  load(url, context, next) {
    if (url.endsWith('.module.css')) return { format: 'module', source: 'export default {}', shortCircuit: true }
    return next(url, context)
  },
})
const { SiteWorkspace, pendingQueue } = await import('../../src/components/admin/builder/SiteWorkspace.tsx')
const { RecoveryBanner } = await import('../../src/components/admin/ui/RecoveryBanner.tsx')
const { ReviewRoleBadge } = await import('../../src/components/admin/ui/StatusBadge.tsx')
const { actionsFor } = await import('../../src/components/admin/builder/workbench-actions.ts')
css.deregister()

const noop = () => {}
test('P02 shows only the current site’s unconfirmed receipts, and hides zero', () => {
  const site = { id: '8', slug: 'demo', name: '隔离站', state: 'staging', studio: true, permissions: {} }
  const view = { publication: noop, content: noop, account: 'demo', data: { sites: [site] } }
  const workspace = ids => render(element(SiteWorkspace, {
    site, view, actions: new Map(), go: noop, onPage: noop,
    session: { publications: { list: () => ids.map(siteId => ({ siteId })) } },
  }))
  assert.doesNotMatch(workspace([]), /未确认发布回执/)
  assert.doesNotMatch(workspace(['9']), /未确认发布回执/)
  assert.match(workspace(['8', '9']), /未确认发布回执 1 笔/)
})

test('P02 opens site translation only with configuration rights and an English locale', () => {
  const opened = []
  function action(locales, configure) {
    const site = { id: '2', studio: true, locales, native: {}, permissions: { configure } }
    return actionsFor(site, (...args) => opened.push(args), noop).actions.get('translation')
  }
  assert.equal(action(['zh'], true), undefined)
  assert.equal(action(['zh', 'en'], false), undefined)
  action(['zh', 'en'], true).run()
  assert.deepEqual(opened, [['2', 'translation', 'en']])
})

test('P02 counts actionable open and assigned records once, including after a read-only page', async () => {
  const calls = []
  const row = (id, actionable, mine = false) => ({
    id, actionable, mine, receipt: 'receipt-' + id, subject: '咨询', state: mine ? 'working' : 'new',
    createdAt: '2026-12-01T00:00:00Z', reminder: false, notification: 'legacy', expiresAt: null,
  })
  const request = async ({ path, body: { filter, page } }) => {
    assert.match(path, /\/sites\/8\/intake-desk\/inquiry\/list$/)
    calls.push([filter, page])
    const rows = filter === 'mine' ? [row(2, true, true), row(4, true, true), row(5, false, true)]
      : page === 1 ? [row(1, false)] : [row(2, true), row(3, true)]
    return { status: 200, body: { kind: 'intake-list', siteId: '8', queue: 'inquiry',
      rows, more: filter === 'open' && page === 1 } }
  }
  const result = await pendingQueue({ request, site: { id: '8' } }, 'inquiry', new AbortController().signal)
  assert.deepEqual(calls, [['open', 1], ['open', 2], ['mine', 1]])
  assert.deepEqual(result.map(({ item }) => [item.id, item.mine]), [[2, true], [3, false], [4, true]])
})

test('business entries honor site grants and keep native collections scoped to the selected site', () => {
  const opened = []
  const actions = native => actionsFor({ id: '8', studio: true, native, permissions: {}, locales: ['zh'] },
    noop, (site, section) => opened.push([site.id, section]), noop,
    (path, siteId) => opened.push([siteId, path])).actions
  const none = actions({})
  const granted = actions({ jobs: true, redirects: true, irReports: true })
  for (const key of ['jobs', 'redirects', 'irReports']) {
    assert.equal(none.has(key), false)
    granted.get(key).run()
  }
  assert.deepEqual(opened, [
    ['8', 'jobs'],
    ['8', '/admin/collections/redirects?where[site][equals]=8'],
    ['8', '/admin/collections/ir-reports?where[site][equals]=8'],
  ])
})

test('a conflict offers compare and reload, never replay', () => {
  const html = render(element(RecoveryBanner, { kind: 'conflict', compare: noop, discardAndReload: noop }))
  assert.match(html, /比较最新版本/)
  assert.match(html, /放弃本地输入并重载/)
  assert.doesNotMatch(html, /重试/)
})

test('unknown results may only retry with the original request id', () => {
  for (const kind of ['timeout', 'server-error']) {
    const calls = []
    const props = { kind, requestId: 'original-id', retry: id => calls.push(id) }
    const banner = RecoveryBanner(props)
    const action = banner.props.children.props.children.find(node => node.type === 'button')
    action.props.onClick()
    assert.deepEqual(calls, ['original-id'])
    assert.doesNotMatch(render(element(RecoveryBanner, { ...props, requestId: '' })), /重试/)
  }
})

test('review badges identify who needs to act', () => {
  const states = { submitted: '我提交 · 待核', returned: '退回 · 待我改', reviewer: '待我核对' }
  for (const [role, label] of Object.entries(states)) {
    assert.ok(render(element(ReviewRoleBadge, { role })).includes(label))
  }
})
