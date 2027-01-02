import React, { useId } from 'react'
import type { Locale, PortalDirectory, PortalItem, PortalSearch } from '../../lib/design/public-model'
import { isProductGrid, type ProductGrid } from '../../lib/design/registry'
import { PublicFigure } from './builder-primitives'
import { Disclosure } from './builder-primitives/enhancements'
import { isImagePath, isPublicPath, linkAttributes, RouteLink, validLink } from './links'

export function anchorId(value?: string) {
  return value && /^[a-zA-Z][\w-]{0,95}$/.test(value) && value !== 'hyb-main' ? value : undefined
}

export function IndexList({ items, variant = 'rows', heading = 'h3', showArrow = true }: {
  items: readonly PortalItem[]; variant?: 'rows' | 'gallery' | ProductGrid; heading?: 'h2' | 'h3'; showArrow?: boolean
}) {
  const list = items.filter(item => item.title.trim() && (!item.href || isPublicPath(item.href)))
  if (!list.length) return null
  const gallery = variant === 'gallery' && list.some(item => item.image && isImagePath(item.image.src) && item.image.alt.trim())
  const cards = isProductGrid(variant)
  const Title = heading
  return <ol className="hyp-index" data-layout={cards ? variant : gallery ? 'gallery' : 'rows'}>
    {list.map((item, i) => <li key={i} id={anchorId(item.anchor)}>
      <article>
        {cards && <div className="hyp-product-visual">
          <PublicFigure image={item.image} />
          <span className="hyp-product-code">{item.seriesCode?.trim() || <span aria-hidden="true">{String(i+1).padStart(2,'0')}</span>}</span>
        </div>}
        <div className="hyp-entry">
          {(!cards || item.eyebrow) && <div className="hyp-index-marker">
            {!cards && (item.date ? <time>{item.date}</time> : <span aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>)}
            {item.eyebrow && <span>{item.eyebrow}</span>}
          </div>}
          <div className="hyp-entry-copy">
            <Title>{item.href || item.disabledReason ? <a {...linkAttributes({
              label:item.title,href:item.href ?? '',disabledReason:item.disabledReason,
            })}>
              <span>{item.title}</span>{showArrow && <span aria-hidden="true">↗</span>}
            </a> : item.title}</Title>
            {item.summary && <p>{item.summary}</p>}
          </div>
        </div>
        {!cards && <PublicFigure image={item.image} caption={item.caption} />}
      </article>
    </li>)}
  </ol>
}

export function SearchForm({ search, lang }: { search: PortalSearch; lang: Locale }) {
  const en = lang === 'en'
  const fieldId = useId()
  if (!search.disabledReason && (!isPublicPath(search.action) || !search.action.startsWith('/') || /[#?]/.test(search.action))) return null
  const label = search.label || (en ? 'Search' : '搜索')
  return <form className="hyp-search" role="search" method="get" action={search.disabledReason ? undefined : search.action}
    aria-disabled={search.disabledReason ? true : undefined} title={search.disabledReason}
    aria-label={en ? 'Filter catalogue' : '筛选目录'}>
    {en && <input type="hidden" name="lang" value="en" />}
    <label><span id={fieldId + '-keyword'}>{label}</span>
      <input type="search" name="q" disabled={!!search.disabledReason} aria-labelledby={fieldId + '-keyword'}
        defaultValue={search.query ?? ''} enterKeyHint="search" />
    </label>
    {search.fields?.map(field => <label key={field.name}>
      <span id={fieldId + '-' + field.name}>{field.label}</span>
      <select name={field.name} disabled={!!search.disabledReason} defaultValue={field.value ?? ''} aria-labelledby={fieldId + '-' + field.name}>
        <option value="">{en ? 'All' : '全部'}</option>
        {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>)}
    <div className="hyp-actions">
      <button className="hyb-action" type="submit" disabled={!!search.disabledReason}>{en ? 'Search' : '查询'}</button>
      {validLink(search.clear) && <a href={search.clear.href}>{search.clear.label}</a>}
    </div>
  </form>
}

export function Pagination({ data, lang }: { data: PortalDirectory; lang: Locale }) {
  const { previous, next, page, pageCount, first } = data
  const en = lang === 'en'
  if (!validLink(previous) && !validLink(next) && !validLink(first)) return null
  return <nav aria-label={en ? 'Pagination' : '分页'} className="hyp-pagination">
    <RouteLink link={first} />
    <RouteLink link={previous} back />
    {page && pageCount && page <= pageCount ?
      <span aria-current="page">{en ? 'Page ' + page + ' of ' + pageCount : '第 ' + page + ' 页，共 ' + pageCount + ' 页'}</span> : null}
    <RouteLink link={next} />
  </nav>
}

export function Directory({ data, lang }: { data: PortalDirectory; lang: Locale }) {
  const en = lang === 'en'
  const groups = data.groups.filter(group => group.items.length > 0)
  const tabs = data.tabs?.filter(validLink)
  return <div className="hyb-wrap hyp-directory">
    {tabs && tabs.length > 0 && <nav className="hyp-tabs" aria-label={en ? 'Sections' : '栏目'}>
      {tabs.map(tab => <a href={tab.href} key={tab.href} aria-current={tab.current ? 'page' : undefined}>{tab.label}</a>)}
    </nav>}
    <div className="hyp-results-grid">
      {data.search && <div className="hyp-filters">
        <div className="hyp-desk-filter"><SearchForm lang={lang} search={data.search} /></div>
        <Disclosure label={en ? 'Filter results' : '筛选结果'} drawer>
          <SearchForm lang={lang} search={data.search} />
        </Disclosure>
      </div>}
      <div className="hyp-results">
        {data.total != null && <p role="status" className="hyp-count">
          {en ? 'Results: ' + data.total : '共 ' + data.total + ' 条结果'}
        </p>}
        {groups.length ? groups.map((group, i) => <section key={i}>
          {group.heading && <h2>{group.heading}</h2>}
          <IndexList items={group.items} variant={group.variant} heading={group.heading ? 'h3' : 'h2'} />
        </section>) : <div className="hyp-state">
          <p>{data.empty || (en ? 'No results on this page.' : '当前页没有结果。')}</p>
          <RouteLink link={data.search?.clear} />
        </div>}
        <Pagination data={data} lang={lang} />
      </div>
    </div>
  </div>
}
