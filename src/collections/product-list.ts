// Shared by the native list and the server's form permission probe.
export const productList = '/admin/collections/products'

export function selectedProductSite(params: URLSearchParams) {
  const values: string[] = []
  params.forEach((value, key) => {
    if (/^where(?:\[(?:or|and)\]\[\d+\])*\[site\]\[equals\]$/.test(key)) values.push(value)
  })
  if (!values.length) return undefined
  const id = Number(values[0])
  return values.length === 1 && Number.isSafeInteger(id) && id > 0 && String(id) === values[0] ? id : null
}

export function productListQuery(params: Pick<URLSearchParams, 'forEach'>, locale: string, savedSite?: unknown) {
  const query = new URLSearchParams()
  params.forEach((value, key) => {
    if (key.startsWith('where[') || ['page', 'limit', 'sort', 'search'].includes(key)) query.append(key, value)
  })
  // After the first save Payload redirects to the record without the list
  // query. Use the persisted relationship only when no list context survived.
  if (!query.size && savedSite != null) {
    const id = typeof savedSite === 'object' && 'id' in savedSite ? savedSite.id : savedSite
    if ((typeof id === 'number' || typeof id === 'string') &&
        Number.isSafeInteger(Number(id)) && Number(id) > 0 && String(Number(id)) === String(id)) {
      query.set('where[site][equals]', String(id))
    }
  }
  query.set('locale', locale === 'en' ? 'en' : 'zh')
  return query
}

// Only the already-authorized rows on this page. An omitted column is not
// proof that the saved product needs a category.
export function categoryReminders(docs: readonly Record<string, unknown>[], query: URLSearchParams) {
  return docs.flatMap(row => {
    if (!Object.hasOwn(row, 'category') || row.category != null ||
        typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || row.id < 1) return []
    const name = typeof row.name === 'string' ? row.name.trim() : ''
    return [{ id: row.id, label: (name || '未命名档案') + ' #' + row.id, href: productList + '/' + row.id + '?' + query }]
  })
}
