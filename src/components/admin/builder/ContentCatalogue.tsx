'use client'

import { useConfirmation } from './ui'

import React, { useEffect, useRef, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { DataTable } from '../ui/DataTable'
import { FilterBar } from '../ui/FilterBar'
import { StatusBadge } from '../ui/StatusBadge'
import type { ProductFilters } from '../../../lib/builder/catalogue-products'
import { supplyLabels } from '../../../lib/builder/supply-contract'
import { useBusinessNavigation } from './BusinessNavigation'
import { ProductHeader } from './ProductHeader'
import h from './product-header.module.css'
import type { CatalogueEntry, CatalogueKind, CatalogueProjection } from '../../../lib/builder/catalogue-workbench'
import type { BuilderReply, BuilderTransport, Locale, MediaChoice } from './contracts'
import { language } from './contracts'
import { readImagePage } from './ImageLibrary'
import { api, failure, isObject, issuesOf, numericId, requestKey } from './transport'
import s from './content-catalogue.module.css'

type Props = {
  siteId: string
  mode: CatalogueKind
  request: BuilderTransport
  locales: readonly Locale[]
  initialLocale?: Locale
  initialProductId?: string
  onAccessLost: () => void
  onEditingChange?: (editing: boolean) => void
}
type Value = string | number | boolean | null
type FormValues = Record<string, Value>

function editingValues(mode: CatalogueKind, item?: CatalogueEntry): FormValues {
  const base = { name: item?.name ?? '', ...(!item && { slug: '' }) }
  if (mode === 'productCategories') return { ...base, code: item?.code ?? '', parentId: item?.parentId ?? null,
    sortOrder: item?.sortOrder ?? null, aliases: item?.aliases ?? '', description: item?.description ?? '' }
  return { ...base, entryKind: item?.entryKind ?? 'product', category: item?.category ?? null,
    seriesCode: item?.seriesCode ?? '', subtitle: item?.subtitle ?? '', summary: item?.summary ?? '',
    catalogueOrder: item?.catalogueOrder ?? null, featuredOrder: item?.featuredOrder ?? null,
    featured: item?.featured ?? true, cataloguePhotoOnly: item?.cataloguePhotoOnly ?? false,
    image: item?.image ?? null, imageRevision: item?.imageRevision ?? null }
}

function message(reply: BuilderReply) {
  const issues = issuesOf(reply.body)
  if (issues?.length) return issues.map(issue => issue.message).join(' ')
  if (reply.status === 422) return '档案未通过内容校验。请核对必填项、分类与引用。'
  return failure(reply)
}

function ProductImage({ siteId, locale, request, current, select }: {
  siteId: string; locale: Locale; request: BuilderTransport; current: Value | undefined
  select: (image: MediaChoice | undefined) => void
}) {
  const [page, setPage] = useState<number>()
  const [photos, setPhotos] = useState<ReturnType<typeof readImagePage>>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!page) return
    const controller = new AbortController()
    setPhotos(undefined)
    setError('')
    request({ method: 'GET', path: api + '/sites/' + siteId + '/images/' + locale + '/' + page },
      controller.signal).then(reply => {
      if (controller.signal.aborted) return
      const images = reply.status === 200 && readImagePage(reply.body, siteId, locale, page)
      if (images) setPhotos(images)
      else setError('未能读取已授权的站点图片。')
    }).catch(() => { if (!controller.signal.aborted) setError('图片读取失败，请重试。') })
    return () => controller.abort()
  }, [attempt, locale, page, request, siteId])
  return <section className={s.photo} aria-label="档案展示图">
    <div className={s.photoActions}>
      <strong>展示图</strong>
      {typeof current === 'number' && <span>已选图片 #{current}</span>}
      <button type="button" aria-expanded={page !== undefined} onClick={() => setPage(page ? undefined : 1)}>
        {page ? '关闭图片库' : '从本站图片库选择'}
      </button>
      {typeof current === 'number' && <button type="button" onClick={() => select(undefined)}>移除展示图</button>}
    </div>
    {page && (error ? <p role="alert">{error} <button type="button" onClick={() => retry(count => count + 1)}>重试</button></p>
      : !photos ? <p role="status">正在读取图片…</p> : <>
        {photos.images.length ? <ul className={s.photos}>{photos.images.map(image => <li key={image.id}>
          <button type="button" onClick={() => { select(image); setPage(undefined) }}>
            <img src={image.src} alt="" loading="lazy" /><span>{image.label}</span>
          </button>
        </li>)}</ul> : <p role="status">本页没有可用图片。</p>}
        <div className={s.photoActions}>
          {page > 1 && <button type="button" onClick={() => setPage(page - 1)}>上一页图片</button>}
          {photos.nextPage && <button type="button" onClick={() => setPage(photos.nextPage ?? undefined)}>下一页图片</button>}
        </div>
      </>)}
  </section>
}

export function ContentCatalogue({ siteId, mode, request, locales, initialLocale, initialProductId,
  onAccessLost, onEditingChange }: Props) {
  const navigation = useBusinessNavigation()
  const product = mode === 'products'
  const noun = product ? '档案' : '分类'
  const [locale, setLocale] = useState<Locale>(() => initialLocale && locales.includes(initialLocale) ? initialLocale : locales[0] ?? 'zh')
  const [query, setQuery] = useState({ search: '', page: 1, filters: {} as ProductFilters })
  const { filters } = query
  const [search, setSearch] = useState('')
  const [reload, retry] = useState(0)
  const [result, setResult] = useState<CatalogueProjection>()
  const [listError, setListError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [chosen, setChosen] = useState<number | 'new' | undefined>(() =>
    product && numericId(initialProductId) ? Number(initialProductId) : undefined)
  const [selection, setSelection] = useState<CatalogueEntry>()
  const [values, setValues] = useState<FormValues>()
  const [editorError, setEditorError] = useState('')
  const [saving, setSaving] = useState(false)
  const [detailReload, retryDetail] = useState(0)
  const pending = useRef<{ signature: string; id: string }>(undefined)
  const saveRequest = useRef<AbortController>(undefined)
  const path = api + '/sites/' + siteId + '/catalogue/' + mode + '/' + locale
  const dirty = !!values && JSON.stringify(values) !== JSON.stringify(editingValues(mode, selection))
  const changed = onEditingChange ?? navigation?.onEditingChange

  useEffect(() => { changed?.(dirty || saving) }, [changed, dirty, saving])
  useEffect(() => () => { changed?.(false); saveRequest.current?.abort() }, [changed])

  useEffect(() => {
    const ctrl = new AbortController()
    setResult(undefined)
    setListError('')
    const body = product ? query : { search: query.search, page: query.page }
    request({ method: 'POST', path: path + '/search', body }, ctrl.signal).then(reply => {
      if (ctrl.signal.aborted) return
      if (reply.status === 401 || (reply.status === 403 && reply.body == null)) return onAccessLost()
      if (reply.status !== 200 || !isObject(reply.body) || !Array.isArray(reply.body.entries) ||
          !Array.isArray(reply.body.categories)) return setListError(message(reply))
      setResult(reply.body as unknown as CatalogueProjection)
    }).catch(() => { if (!ctrl.signal.aborted) setListError('未能读取列表，请重试。') })
    return () => ctrl.abort()
  }, [path, product, query, request, reload, onAccessLost])

  useEffect(() => {
    setEditorError('')
    setSelection(undefined)
    setValues(undefined)
    if (chosen === undefined) return
    if (chosen === 'new') {
      setValues(editingValues(mode))
      return
    }
    const ctrl = new AbortController()
    request({ method: 'GET', path: path + '/' + chosen }, ctrl.signal).then(reply => {
      if (ctrl.signal.aborted) return
      if (reply.status === 401 || (reply.status === 403 && reply.body == null)) return onAccessLost()
      if (reply.status !== 200 || !isObject(reply.body) ||
          !isObject(reply.body.entry) || reply.body.entry.id !== chosen) return setEditorError(message(reply))
      const entry = reply.body.entry as unknown as CatalogueEntry
      setSelection(entry)
      setValues(editingValues(mode, entry))
    }).catch(() => { if (!ctrl.signal.aborted) setEditorError('未能读取详情，请重试。') })
    return () => ctrl.abort()
  }, [chosen, mode, path, request, detailReload, onAccessLost])

  const { ask, confirmation } = useConfirmation()
  async function canLeave() {
    return !saving && (!dirty || await ask('关闭当前编辑？未保存的修改将丢失。'))
  }

  async function choose(next?: number | 'new') {
    if (!await canLeave()) return
    setFeedback('')
    setChosen(next)
  }

  async function submit(publish: boolean) {
    if (!values || saveRequest.current || (chosen !== 'new' && !selection?.canEdit) ||
        (chosen === 'new' && !result?.allowCreate)) return
    if (product && publish && !selection?.canPublish) return
    const before = editingValues(mode, selection)
    const data = selection ? Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== before[key])) : values
    if (product && ('image' in data || 'imageRevision' in data)) {
      data.image = values.image
      data.imageRevision = values.imageRevision
    }
    const payload = { ...(selection && { id: selection.id, updatedAt: selection.updatedAt,
      publishedAt: selection.publishedAt ?? null }), data, publish }
    const signature = JSON.stringify({ path, payload })
    const retryKey = pending.current?.signature === signature ? pending.current.id : requestKey()
    pending.current = { signature, id: retryKey }
    const ctrl = new AbortController()
    saveRequest.current = ctrl
    setSaving(true)
    setEditorError('')
    try {
      const reply = await request({ method: 'POST', path, body: { ...payload, requestId: retryKey } }, ctrl.signal)
      if (ctrl.signal.aborted) return
      if (reply.status === 401 || (reply.status === 403 && reply.body == null)) return onAccessLost()
      if ((reply.status !== 200 && reply.status !== 201) || !isObject(reply.body) || typeof reply.body.id !== 'number') {
        return setEditorError(message(reply))
      }
      setFeedback(product ? (publish ? '档案已发布。' : '草稿已保存。') : '分类已保存。')
      setChosen(undefined)
      setSelection(undefined)
      setValues(undefined)
      pending.current = undefined
      retry(value => value + 1)
    } catch {
      if (!ctrl.signal.aborted) setEditorError('未确认保存结果，请使用原来的保存按钮重试。')
    } finally {
      if (saveRequest.current === ctrl) saveRequest.current = undefined
      if (!ctrl.signal.aborted) setSaving(false)
    }
  }

  const update = (field: string, value: Value) => setValues(previous => previous && { ...previous, [field]: value })
  const editable = chosen === 'new' ? !!result?.allowCreate : !!selection?.canEdit
  const textField = (field: string, label: string, maxLength: number, required = false) => <label>{label}
    <input value={String(values?.[field] ?? '')} maxLength={maxLength} required={required}
      onChange={event => update(field, event.target.value)} /></label>
  const paragraphs = (field: string, label: string, maxLength: number) => <label>{label}
    <textarea value={String(values?.[field] ?? '')} maxLength={maxLength} rows={3}
      onChange={event => update(field, event.target.value)} /></label>
  const numberField = (field: string, label: string) => <label>{label}
    <input type="number" min={0} step={1} value={values?.[field] == null ? '' : Number(values[field])}
      onChange={event => update(field, event.target.value === '' ? null : event.target.valueAsNumber)} /></label>
  const toggle = (field: string, label: string) => <label className={s.check}>
    <input type="checkbox" checked={!!values?.[field]} onChange={event => update(field, event.target.checked)} />{label}</label>
  const categoryField = product ? 'category' : 'parentId'
  const options = (result?.categories ?? []).filter(category => product || category.id !== selection?.id)
  const currentCategory = values?.[categoryField]
  const hasCategory = currentCategory != null && options.some(category => category.id === currentCategory)

  const categoryName = (id?: number | null) => {
    const item = result?.categories.find(category => category.id === id)
    return item?.name || item?.slug || '原分类'
  }
  const filter = (patch: ProductFilters) => setQuery(current => ({
    page: 1, search, filters: { ...current.filters, ...patch },
  }))
  const technical = navigation?.actions.has('technical')
  const supply = navigation?.actions.has('supply')
  const columns = product ? ['产品档案与系列码', '分类与类型', ...(technical ? ['牌号与技术指标'] : []),
    ...(supply ? ['供应状态'] : []), '版本状态', '操作'] : ['分类名称与编码', '上级分类', '分类顺序', '操作']
  const placeholder = !product ? '按名称或标识搜索' : '搜索品名、系列码' +
    (technical ? '、牌号' : '') + (navigation?.actions.has('delivery') ? '或 CAS 号' : '')
  const create = result?.allowCreate && chosen === undefined &&
    <button className={h.primary} type="button" onClick={() => choose('new')} disabled={saving}>
      <SymbolIcon name="add"/>新建{noun}</button>
  function shortcut(event: React.KeyboardEvent<HTMLElement>) {
    if (chosen === undefined || event.defaultPrevented || event.nativeEvent.isComposing ||
        event.nativeEvent.keyCode === 229 || event.target instanceof Element && event.target.closest('dialog')) return
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) void choose()
    } else if (product && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (!event.repeat && editable && !saving && dirty) event.currentTarget.querySelector<HTMLFormElement>('[data-catalogue-editor]')?.requestSubmit()
    }
  }

  return <section className={s.directory} aria-label={product ? '产品与服务档案列表' : '目录分类列表'} onKeyDown={shortcut}>
    {confirmation}
    {navigation && <ProductHeader actions={create}/>}
    {product && !!result?.uncategorized && <div className={s.reminder} role="status">
      <SymbolIcon name="info"/>
      <span>有 {result.uncategorized} 项产品档案尚未填写目录分类，将影响前台筛选展示</span>
      <button type="button" onClick={() => {
        setSearch('');setQuery({page: 1, search: '', filters: {category: null}})
      }}>点击核对<SymbolIcon name="arrow_forward"/></button>
    </div>}
    <div className={s.panel}>
    <FilterBar label={product ? '筛选产品档案' : '筛选目录分类'}>
      <form className={s.search} onSubmit={event => { event.preventDefault(); filter({}) }}>
        <button type="submit" aria-label="搜索"><SymbolIcon name="search"/></button>
        <input type="search" aria-label={'搜索' + noun} value={search} maxLength={120} placeholder={placeholder}
          onChange={event => setSearch(event.target.value)} />
      </form>
      {product && <>
        <select aria-label="分类筛选" value={filters.category === null ? 'none' : filters.category ?? ''}
          onChange={event => filter({category: event.target.value === 'none' ? null : Number(event.target.value) || undefined})}>
          <option value="">全部分类</option><option value="none">未归类</option>
          {result?.categories.map(category => <option key={category.id} value={category.id}>{category.name || category.slug}</option>)}
        </select>
        <select aria-label="类型筛选" value={filters.entryKind ?? ''}
          onChange={event => filter({entryKind: event.target.value as ProductFilters['entryKind'] || undefined})}>
          <option value="">全部类型</option><option value="product">产品</option><option value="service">服务</option>
        </select>
        {supply && <select aria-label="供应状态" value={filters.supply ?? ''}
          onChange={event => filter({supply: event.target.value as ProductFilters['supply'] || undefined})}>
          <option value="">供应状态</option>
          {Object.entries(supplyLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </select>}
        <label className={s.check}><input type="checkbox" checked={!!filters.draftsOnly}
          onChange={event => filter({draftsOnly:event.target.checked})}/>仅看草稿</label>
      </>}
      {locales.length > 1 && <select className={s.language} aria-label="内容语言" value={locale} onChange={async event => {
        const nextLocale = event.target.value as Locale
        if (await canLeave()) {
          if (chosen === 'new') setChosen(undefined)
          setLocale(nextLocale)
          setFeedback('')
          setSearch('')
          setQuery({ page: 1, search: '', filters: {} })
        }
      }}>
        {locales.map(item => <option key={item} value={item}>{language(item)}</option>)}
      </select>}
      {product && <select aria-label="排序" value={filters.order ?? ''}
        onChange={event => filter({order: event.target.value as ProductFilters['order'] || undefined})}>
        <option value="">排序：目录顺序</option><option value="newest">排序：最近更新</option><option value="name">排序：档案名称</option>
      </select>}
      {!navigation && create}
    </FilterBar>
    {feedback && <p className={s.success} role="status">{feedback}</p>}
    {chosen !== undefined && <section className={s.editor} aria-label={chosen === 'new' ? '新建' + noun : noun + '详情'}>
      <div className={s.editorHead}>
        <h2>{chosen === 'new' ? '新建' + noun : selection?.name || noun + '详情'}</h2>
        <button type="button" onClick={() => choose()} disabled={saving}>关闭{noun}详情</button>
      </div>
      {editorError && <p className={s.error} role="alert">{editorError} {!values &&
        <button type="button" onClick={() => retryDetail(count => count + 1)}>重新读取</button>}</p>}
      {!values && !editorError && <p role="status">正在读取详情…</p>}
      {values && <form data-catalogue-editor onSubmit={event => { event.preventDefault(); void submit(!product) }}>
        <fieldset disabled={!editable || saving} className={s.fields}>
          {textField('name', product ? '档案名称' : '分类名称', 180, true)}
          {chosen === 'new' ? textField('slug', '网址标识', 48, true) : selection && <p>网址标识 {selection.slug}</p>}
          {(options.length > 0 || currentCategory != null || !product) && <label>{product ? '目录分类' : '上级分类'}
            <select value={String(currentCategory ?? '')} onChange={event =>
              update(categoryField, event.target.value ? Number(event.target.value) : null)}>
              <option value="">{product ? '未归类' : '一级分类'}</option>
              {!hasCategory && currentCategory != null && <option value={String(currentCategory)}>原分类</option>}
              {options.map(item => <option key={item.id} value={item.id}>{item.name || item.slug}</option>)}
            </select>
          </label>}
          {product ? <>
            <label>档案类型<select value={String(values.entryKind)} onChange={event => update('entryKind', event.target.value)}>
              <option value="product">产品</option><option value="service">服务</option>
            </select></label>
            {textField('seriesCode', '系列编码', 100)}
            {numberField('catalogueOrder', '目录顺序')}
            {textField('subtitle', '一句话介绍', 240)}
            {numberField('featuredOrder', '精选顺序')}
            {paragraphs('summary', '简介', 12000)}
            {toggle('featured', '在精选内容中展示')}
            {values.entryKind === 'product' && toggle('cataloguePhotoOnly', '原档案仅有名称与展示图')}
            <ProductImage key={locale} siteId={siteId} locale={locale} request={request} current={values.image}
              select={image => setValues(previous => previous && { ...previous, image: image?.id ?? null,
                imageRevision: image?.revision ?? null })} />
          </> : <>
            {textField('code', '分类编码', 100)}
            {numberField('sortOrder', '分类顺序')}
            {paragraphs('aliases', '检索别名', 1200)}
            {paragraphs('description', '分类说明', 3000)}
          </>}
        </fieldset>
        {editable && <div className={s.editorActions}>
          <button className={s.primary} type="submit" disabled={saving || (!dirty && chosen !== 'new')}>
            {saving ? '正在保存…' : product ? '保存草稿' : '保存分类'}</button>
          {product && selection?.canPublish && <button type="button" disabled={saving || (!dirty && selection.status === 'published')}
            onClick={event => { if (event.currentTarget.form?.reportValidity()) void submit(true) }}>发布档案</button>}
        </div>}
      </form>}
    </section>}
    {listError ? <div className={s.message} role="alert">{listError}
      <button type="button" onClick={() => retry(count => count + 1)}>重新读取</button></div> :
      !result ? <p role="status" className={s.message}>正在读取{noun}…</p> :
      <div className={s.table} data-products={product}>
        <DataTable label={product ? '产品档案' : '目录分类'} columns={columns} empty={result.entries.length ? undefined :
          query.search || Object.values(filters).some(value => value !== undefined && value !== false)
            ? '没有匹配的' + noun + '。' : '本站暂无' + noun + '。'}>
          {result.entries.map(item => {
            const service = item.entryKind === 'service'
            const code = product ? item.seriesCode : item.code
            const title = item.name || item.slug
            const detail = product ? item.subtitle || item.summary : item.description
            const revision = item.version && ' · v' + item.version
            return <tr key={item.id}>
              <td><strong>{title}{code && ' · ' + code}</strong><small>{detail || item.slug}</small></td>
              {product ? <>
                <td>{item.category === null
                  ? <><span className={s.unclassified}>未归类</span><small>{service ? '服务' : '产品'}</small></>
                  : <>{categoryName(item.category)} · {service ? '服务' : '产品'}</>}</td>
                {technical && <td>{item.gradeCount == null ? '—' :
                  <>{item.gradeCount} 个牌号 · {item.indicatorCount == null ? '指标待核' : item.indicatorCount + ' 项指标'}</>}</td>}
                {supply && <td>{item.supply ? <span className={s.state} data-state={item.supply}>{supplyLabels[item.supply]}</span> : '—'}</td>}
                <td>{item.status === 'draft' ? <StatusBadge tone="warning">{item.publishedAt ? '有草稿' : '草稿'}{revision}</StatusBadge>
                  : <>已发布{revision}</>}</td>
              </> : <><td>{item.parentId ? categoryName(item.parentId) : '一级分类'}</td><td>{item.sortOrder ?? '—'}</td></>}
              <td><div className={s.operations}>
                <button type="button" onClick={() => choose(item.id)} disabled={saving}
                  aria-label={(item.canEdit ? '编辑' : '查看') + title}>{item.canEdit ? '编辑' : '查看'}</button>
                {product && !service && navigation && <>
                  {technical && item.gradeCount != null && <button type="button" disabled={saving}
                    onClick={() => navigation.open('technical',String(item.id))}>技术指标</button>}
                  {navigation.actions.has('prices') && item.publishedAt && <button type="button" disabled={saving}
                    onClick={() => navigation.open('prices',String(item.id))}>报价</button>}
                </>}
              </div></td>
            </tr>
          })}
        </DataTable>
      </div>}
    {result && <footer className={s.pagination}>
      <span>共 {result.totalDocs} 项{noun}</span>
      {result.totalPages > 1 && <nav aria-label={noun + '分页'}>
        <button type="button" aria-label="上一页" disabled={result.page <= 1}
          onClick={() => setQuery(current => ({ ...current, page: result.page - 1 }))}><SymbolIcon name="chevron_left"/></button>
        <span>{result.page} / {result.totalPages}</span>
        <button type="button" aria-label="下一页" disabled={result.page >= result.totalPages}
          onClick={() => setQuery(current => ({ ...current, page: result.page + 1 }))}><SymbolIcon name="chevron_right"/></button>
      </nav>}
    </footer>}
    </div>
  </section>
}
