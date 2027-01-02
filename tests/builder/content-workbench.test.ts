import assert from 'node:assert/strict'
import test from 'node:test'
import { visibleContentGroups } from '../../src/components/admin/builder/content-modules'
import { actionsFor } from '../../src/components/admin/builder/workbench-actions'
import type { WorkbenchSite } from '../../src/components/admin/builder/workbench-view'

const site: WorkbenchSite = {
  id: '14', name: '合成站点', slug: 'fixture', themeLabel: '', state: 'active',
  published: true, listed: true, locales: ['zh'], updatedAt: '', permissionLabel: '',
  studio: true, favorite: false, favoriteVersion: 0, hasDrafts: false,
  permissions: {
    edit: false, preview: false, configure: false, publish: false,
    singlePage: false, history: false, upload: false, copy: false,
  },
  native: {},
}

test('仅显示当前站点获准的内容模块，公开网站入口本身不开放编辑', () => {
  const other = { ...site, id: '15', overviewOnly: true, studio: false }
  const cannotOpen = () => assert.fail('不应打开编辑器')
  const { actions } = actionsFor(other, cannotOpen, cannotOpen)
  assert.deepEqual([...actions.keys()], ['visit'])
  assert.deepEqual(visibleContentGroups(actions), [])

  const { actions: catalogue } = actionsFor({ ...site, native: { productCategories: true } }, cannotOpen, cannotOpen)
  assert.deepEqual(visibleContentGroups(catalogue).flatMap(group =>
    group.links.flatMap(link => link.actions.map(action => action.key))), ['productCategories'])
})

test('产品、分类和招聘进入当前站点的内容编辑区', () => {
  const opened: string[][] = []
  const { actions } = actionsFor({ ...site, native: { products: true, productCategories: true, jobs: true } },
    () => assert.fail('不应进入页面编辑器'),
    (target, kind) => opened.push([target.id, kind]),
    undefined, () => assert.fail('不应进入集合后台'))

  for (const group of visibleContentGroups(actions)) {
    for (const link of group.links) for (const action of link.actions) action.run()
  }
  assert.deepEqual(opened, [['14', 'products'], ['14', 'productCategories'], ['14', 'jobs']])
})
