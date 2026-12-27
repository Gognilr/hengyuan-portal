import React from 'react'
import { Pagination } from '../Directory'
import { field, pagination, type ListingFilters } from '../operation-paths'
import { cardHref, productAnchor, type CatalogueView } from './catalogue-model'
import { Shelf, TechnicalBand } from './CatalogueParts'
import { Action, Mark } from './DetailActions'

const icons = {
  search: 'M15.2 15.2L21.5 21.5',
  layers: 'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  tick: 'M3 12l6 6L21 5',
  chevron: 'M6 9l6 6 6-6',
}

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    {name === 'search' && <circle cx="10" cy="10" r="7.2" />}<path d={icons[name]} />
  </svg>
}

export function Query({ view, tab }: { view: CatalogueView; tab?: 'name' | 'filter' }) {
  const { filters, en, path, list } = view
  const label = !tab ? (en ? 'Search products, applications or technical data' : '搜索产品、用途或技术资料')
    : (en ? 'Search by product or name' : '搜索产品或品名')
  const query = tab ? filters.q : ''
  const clear = list(tab ? { ...filters, q: '', tab } : { tab: 'name' })
  const params = new URLSearchParams(clear.split('?')[1])
  return <form role="search" method="get" action={path} className={'query row' + (query ? ' filled' : '')} aria-label={label}>
    {Array.from(params, ([name, value]) => <input key={name + '-' + value} type="hidden" name={name} value={value} />)}
    <Icon name="search" />
    <input key={query} type="search" name="q" defaultValue={query} maxLength={128} aria-label={label}
      enterKeyHint="search" placeholder={label} />
    {query && <a href={clear} aria-label={en ? 'Clear search' : '清除关键词'}><Mark icon="close" /></a>}
    <button type="submit" aria-label={en ? 'Search' : '搜索'}><Mark icon="right" /></button>
  </form>
}

type Facet = {
  key: 'category' | 'use' | 'process' | 'size' | 'kind' | 'order'
  label: string
  options: { value: string; label: string }[]
}

function facetsFor({ categories, data, en, filters, sizes, processes }: CatalogueView) {
  const facets: Facet[] = [
    { key: 'category', label: en ? 'Product category' : '产品分类', options: categories },
    { key: 'use', label: en ? 'Downstream use' : '下游用途', options: data.selectedOptions },
    { key: 'process', label: en ? 'Processing stage' : '加工状态', options: processes },
    { key: 'size', label: en ? 'Particle size' : '粒度', options: sizes },
  ]
  if (data.hasServices || filters.kind) facets.push({
    key: 'kind', label: en ? 'Type' : '类型', options: [
      { value: 'product', label: en ? 'Product' : '产品' }, { value: 'service', label: en ? 'Service' : '服务' },
    ],
  })
  facets.push({ key: 'order', label: en ? 'Sort by' : '排序', options: [
    { value: 'recommended', label: en ? 'Recommended first' : '推荐优先' },
    { value: 'category', label: en ? 'Category' : '分类顺序' },
    { value: 'name', label: en ? 'Name A–Z' : '名称升序' },
    { value: 'nameDesc', label: en ? 'Name Z–A' : '名称降序' },
    { value: 'newest', label: en ? 'Recently updated' : '最近更新' },
  ] })
  return facets.filter(facet => facet.options.length || filters[facet.key])
}

// CD42 is a real, addressable draft. Even without JS, changing a facet
// recalculates the server count and Cancel restores the original CD10 page.
// Carry only known fields; no request parameter supplies a return URL.
function drawer(view: CatalogueView, open: boolean) {
  const { list, filters, sp, result } = view
  const prior: ListingFilters = { tab: 'filter', grade: filters.grade }
  const saved = new URLSearchParams()
  const restore = open && sp.edit === '1'
  for (const key of ['category', 'use', 'app', 'process', 'size', 'q', 'kind', 'order'] as const) {
    const value = field(restore ? sp['old-' + key] : filters[key])
    if (value) {
      prior[key] = value
      saved.set('old-' + key, value)
    }
  }
  const page = restore ? Number(field(sp['old-page'])) : result.page
  if (Number.isSafeInteger(page) && page > 1) saved.set('old-page', String(page))
  return {
    change: (next: ListingFilters) => list({ ...next, tab: 'filters' }) + '&edit=1' + (saved.size ? '&' + saved : ''),
    cancel: list(prior, page),
  }
}

function QuickSearch({ view }: { view: CatalogueView }) {
  const { en, list, filters } = view
  const terms = en ? ['Electrode coke', 'Nipple coke', 'Anode coke', 'Mesophase pitch'] : ['电极焦', '接头焦', '负极焦', '中间相沥青']
  return <div className="hints"><small>{en ? 'Quick search' : '直接查找'}</small>
    {terms.map(q => <a key={q} href={list({ ...filters, q, tab: 'name' })}>{q}</a>)}
  </div>
}

function Empty({ view, overflow, reset, tab }: { view: CatalogueView; overflow?: string; reset: string; tab: string }) {
  const { filters, en, all } = view
  const matches = filters.q ? all.filter(row => row.name.trim().toLocaleLowerCase() === filters.q.toLocaleLowerCase()) : []
  const direct = matches.length === 1 ? matches[0] : undefined
  return <div className="nohit" id={direct && productAnchor(direct)} tabIndex={-1}>
    <h3>{overflow || (filters.use ? (en ? 'Try removing the application filter' : '试试移除用途限制')
      : (en ? 'No matching products' : '没有匹配的产品'))}</h3>
    {!overflow && <p>{direct ? (en ? 'Open the product directly or clear the filters to see all categories.'
      : '查找“' + direct.name + '”时，可直接进入' + direct.name + '详情，或清除筛选查看全部分类。')
      : (en ? 'Try another search term or clear the filters.' : '暂无匹配结果，请更换关键词或清除筛选。')}</p>}
    <div className="buttons"><Action href={reset} primary>{en ? 'Clear filters' : '清除筛选'}</Action>
      {direct && !overflow && <Action href={cardHref(view, direct, { ...filters, tab })}>{(en ? 'View ' : '查看') + direct.name}</Action>}
    </div>
  </div>
}

export function Finder({ view, lookup, open }: { view: CatalogueView; lookup: boolean; open: boolean }) {
  const { en, lang, list, filters, result, links } = view
  const tab = lookup ? 'name' : 'filter'
  const reset = list({ tab })
  const facets = facetsFor(view)
  const edit = drawer(view, open)
  const pageFilters = { ...filters, tab }
  const pager = pagination(result, lang, page => list(pageFilters, page))
  function change(key: Facet['key'], value: string) {
    const next = { ...pageFilters, [key]: value, app: key === 'use' ? undefined : filters.app }
    return open ? edit.change(next) : list(next)
  }
  return <>
    <div className="finder pad">
      <div className="flex findbar">
        <div><div className="route">Product finder</div>
          <h1>{lookup ? (en ? 'Find by name' : '按品名查找') : (en ? 'Filter products' : '产品筛选')}</h1></div>
        <Query view={view} tab={tab} />
      </div>
      {lookup && <QuickSearch view={view} />}
      <section className={'results' + (lookup ? ' look' : '') + (open ? ' isopen' : '')}>
        {!lookup && <aside>
          <div className="flex"><h2>{en ? 'Filters' : '筛选条件'}</h2>
            <a href={open ? edit.change({ grade: filters.grade }) : reset}><span>{en ? 'Reset' : '重置'}</span></a></div>
          {facets.map(({ key, label, options }) => <details className="facet" key={key}
            open={key === 'category' || key === 'use' || !!filters[key]}>
            <summary className="flex">{label}<Icon name="chevron" /></summary>
            {options.map(option => {
              const on = filters[key] === option.value
              return <a key={option.value} href={change(key, on ? '' : option.value)} aria-current={on || undefined}>
                <span className={on ? 'on' : undefined}><i>{on && <Icon name="tick" />}</i>{option.label}</span>
              </a>
            })}
          </details>)}
          {open && <div className="flex">
            <Action href={list(pageFilters)} icon="right" primary>{en ? 'Show ' + result.totalDocs : '查看 ' + result.totalDocs + ' 项'}</Action>
            <Action href={edit.cancel} icon="close">{en ? 'Cancel' : '取消'}</Action>
          </div>}
        </aside>}
        <article>
          {!open && <div className="flex resultbar">
            <h2 role="status">{!result.totalDocs ? (en ? 'No matching products' : '没有匹配的产品')
              : lookup ? (en ? 'Related samples' : '相关样品') : (en ? 'Results' : '筛选结果')}{' '}
              <em>{String(result.totalDocs).padStart(2, '0')}</em></h2>
            {lookup ? <Action href={links.uses}>{en ? 'Choose by use' : '按用途选材'}</Action>
              : <a href={edit.change(filters)}><Icon name="layers" /> {en ? 'Filter' : '筛选'}</a>}
          </div>}
          {!open && <div className="applied">{facets.map(({ key, label, options }) => {
            const value = filters[key]
            if (!value) return null
            const text = options.find(option => option.value === value)?.label ?? (en ? 'Unavailable ' + label : label + '已不可用')
            return <a key={key} href={change(key, '')} aria-label={(en ? 'Remove ' : '移除') + text}>
              <span>{text}<Mark icon="close" /></span></a>
          })}</div>}
          {result.docs.length ? <Shelf view={view} cards={result.docs} filters={pageFilters} page={result.page} />
            : <Empty view={view} reset={reset} tab={tab} overflow={pager.empty} />}
          {!open && <Pagination data={{ ...pager, groups: [] }} lang={lang} />}
        </article>
      </section>
    </div>
    <TechnicalBand view={view} />
  </>
}
