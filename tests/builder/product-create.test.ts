import assert from 'node:assert/strict'
import { test } from 'node:test'
import { docAccessOperation, type Collection, type Field, type PayloadRequest } from 'payload'
import { Products } from '../../src/collections/Products'
import { categoryReminders, productListQuery } from '../../src/collections/product-list'

const list = '/admin/collections/products'
const collection = { config: { ...Products, fields: [] } } as unknown as Collection
const grants = [
  { id: 'one', duty: 'site_editor', resource: 'products', actions: ['read', 'edit'], site: 11 },
  { id: 'two', duty: 'site_editor', resource: 'products', actions: ['read', 'edit'], site: 22 },
  { id: 'read', duty: 'site_editor', resource: 'products', actions: ['read'], site: 33 },
  { id: 'record', duty: 'site_editor', resource: 'products', actions: ['edit'], site: 44, objectId: 3 },
]
function request(path: string, site?: string, permissions = grants) {
  const searchParams = new URLSearchParams()
  if (site) searchParams.set('where[site][equals]', site)
  const actor = { id: 17, collection: 'users' }
  const policy = JSON.stringify({ version: 1, frozen: false, grants: permissions })
  return {
    pathname: path, searchParams, locale: 'zh', payloadAPI: 'local', user: actor, context: {},
    payload: { db: { count: async () => ({ totalDocs: 1 }), countVersions: async () => ({ totalDocs: 1 }),
      findOne: async ({ collection }: { collection: string }) =>
      collection === 'users' ? actor : collection === 'account-policies' ? { policy } : null } },
  } as unknown as PayloadRequest
}
const probe = async (req: PayloadRequest) => docAccessOperation({
  collection, data: { _status: 'draft' }, req,
})
const listPermission = (req: PayloadRequest) =>
  Products.access!.create!({ req, collectionConfig: collection.config })

test('a multi-site editor can open the same new-product form that the list offers', async () => {
  assert.equal(await listPermission(request(list, '22')), true)
  const permissions = await probe(request(list + '/create', '22'))
  const where = await Products.access!.read!({ req: request(list, '22') })
  assert.deepEqual(permissions.read, { permission: true, where })
  assert.equal(permissions.create, true)
  assert.equal((await probe(request(list + '/create'))).create, true)
})

test('site context never falls back to an unrelated writable site', async () => {
  for (const site of ['33', '44', '55', 'invalid']) {
    assert.equal(await listPermission(request(list, site)), false)
    assert.ok(!(await probe(request(list + '/create', site))).create)
  }
  const mixed = [grants[0], grants[2]]
  assert.ok(!(await probe(request(list + '/create', '33', mixed))).create)
  assert.equal(await listPermission(request(list, '11', [])), false)
})

test('a site selected through native filters has the same create policy as a studio link', async () => {
  const filtered = request(list)
  filtered.searchParams.set('where[or][0][and][0][site][equals]', '33')
  assert.equal(await listPermission(filtered), false)
  filtered.searchParams.set('where[or][0][and][0][site][equals]', '22')
  assert.equal(await listPermission(filtered), true)
  filtered.searchParams.append('where[or][1][and][0][site][equals]', '11')
  assert.equal(await listPermission(filtered), false)
})

test('ordinary product rows use the same listing filters as category reminders', () => {
  const req = request(list, '22')
  req.searchParams.set('search', '样品')
  req.searchParams.set('sort', 'name')
  req.searchParams.set('page', '2')
  req.searchParams.set('ignored', '1')
  const args = { collectionSlug: 'products', defaultURL: list + '/9', doc: { id: 9 }, req, viewType: 'list' as const }
  assert.equal(Products.admin?.formatDocURL?.(args), list + '/9?' + productListQuery(req.searchParams, 'zh'))
  assert.equal(Products.admin?.formatDocURL?.({ ...args, req: request('/admin') }), list + '/9')
})

test('a saved product returns to its own site when the native redirect drops the list query', () => {
  const redirected = new URLSearchParams('locale=zh&draft=true')
  const key = 'where[site][equals]'
  assert.equal(productListQuery(redirected, 'zh', 4).get(key), '4')
  assert.equal(productListQuery(redirected, 'zh', { id: 4 }).get(key), '4')
  assert.equal(productListQuery(redirected, 'zh', 'invalid').has(key), false)
  assert.equal(productListQuery(redirected, 'zh').has(key), false)
  const scoped = new URLSearchParams('where[or][0][and][0][site][equals]=22&page=3')
  assert.equal(productListQuery(scoped, 'zh', 4).toString(), productListQuery(scoped, 'zh').toString())
})

test('uncategorized records link directly to the current language and preserve the return filters', () => {
  const params = new URLSearchParams('where[site][equals]=22&search=anode&page=2&sort=name&limit=10&locale=zh&ignored=0')
  const query = productListQuery(params, 'en')
  const docs = [{ id: 3, name: 'Anode', category: null }, { id: 4, name: 'Graphite', category: 18 },
    { id: 5, name: 'Partial data' }]
  const rows = categoryReminders(docs, query)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].label, 'Anode #3')
  const url = new URL(rows[0].href, 'https://example.invalid')
  assert.equal(url.pathname, list + '/3')
  assert.deepEqual(Object.fromEntries(url.searchParams), { 'where[site][equals]': '22', search: 'anode',
    page: '2', sort: 'name', limit: '10', locale: 'en' })
  assert.equal(productListQuery(url.searchParams, 'en').toString(), query.toString())
  assert.equal(docs[0].category, null)
})

test('opening an existing product enables draft editing only for its own site and record', async () => {
  const doc = async (site: number, id: number, published = false, permissions = grants) => {
    const req = request(list + '/' + id, '11', permissions)
    const data = { id, site, name: 'Existing', category: null, _status: published ? 'published' : 'draft' }
    const result = await docAccessOperation({ collection, id, data, req })
    return Boolean(result.update)
  }
  assert.equal(await doc(22, 3), true)
  assert.equal(await doc(33, 3), false)
  assert.equal(await doc(44, 3), true)
  assert.equal(await doc(44, 4), false)
  assert.equal(await doc(22, 3, true), false)
  const publish = { id: 'publisher', duty: 'publisher', resource: 'products', actions: ['publish'], site: 22 }
  assert.equal(await doc(22, 3, true, [...grants, publish]), true)
  assert.equal(await doc(11, 3, true, [...grants, publish]), false)
  assert.equal(await doc(22, 3, false, [publish]), false)
})

function relationship(name: string) {
  const tabs = Products.fields.find(field => field.type === 'tabs')
  const row = tabs?.tabs[0].fields.find(field => field.type === 'row')
  const field: Field | undefined = row?.fields.find(field => 'name' in field && field.name === name)
  assert.ok(field?.type === 'relationship')
  return field
}

test('creation preselects the studio site and filters its categories without choosing arbitrary sites', async () => {
  const site = relationship('site')
  const category = relationship('category')
  const choose = site.defaultValue
  const options = site.filterOptions
  const categories = category.filterOptions
  assert.ok(typeof choose === 'function' && typeof options === 'function' && typeof categories === 'function')
  const args = (req: PayloadRequest, data = {}) => ({
    ...({ req, data, siblingData: data, relationTo: 'sites' } as Parameters<typeof options>[0]),
    user: req.user, locale: 'zh' as const,
  })
  const scoped = args(request(list + '/create', '22'))
  const selected = await choose(scoped)
  assert.equal(selected, 22)
  assert.deepEqual(await options(scoped), { id: { in: [22] } })
  assert.deepEqual(await categories({ ...scoped, data: { site: selected } }), { site: { equals: 22 } })
  assert.deepEqual(await categories({ ...scoped, data: { site: { id: 11 } } }), { site: { equals: 11 } })
  const general = args(request(list + '/create'))
  assert.equal(await choose(general), undefined)
  assert.deepEqual(await options(general), { id: { in: [11, 22] } })
  assert.equal(await categories(general), false)
  const refresh = Object.assign(request('/'), { headers: new Headers({ 'next-action': 'form-state' }) })
  assert.deepEqual(await options(args(refresh, { site: 22 })), { id: { in: [11, 22] } })
  assert.equal(await options({ ...args(refresh), id: 3 }), true)
  assert.equal(await options(args(request(list))), true)
  const readonly = args(request(list + '/create', '33', [grants[0], grants[2]]))
  assert.equal(await choose(readonly), undefined)
  assert.equal(await options(readonly), false)
  assert.equal(await choose(args(request(list + '/create', undefined, [grants[0]]))), 11)
  assert.equal(await choose(args(request('/api/products', '22'))), undefined)
})

test('draft and publish still use the actual write operation and body, never the list query', async () => {
  async function allowed(site: number | undefined, draft: boolean) {
    const req = request('/api/products', '22')
    const data = { site, _status: draft ? 'draft' : 'published' }
    const before = Products.hooks!.beforeOperation![0]
    await before({ req, context: req.context, collection: collection.config, operation: 'create',
      args: { req, collection, data, draft }, overrideAccess: false })
    return Products.access!.create!({ req, data })
  }
  assert.equal(await allowed(22, true), true)
  assert.equal(await allowed(22, false), false)
  for (const site of [33, 44, 55, undefined]) assert.equal(await allowed(site, true), false)
})
