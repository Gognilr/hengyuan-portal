import React from 'react'
import { ChevronDown, Search } from 'lucide-react'
import type { BrandKey } from '../../lib/design/brand-assets'
import type { Locale, PortalDirectory, PortalItem, PortalSite } from '../../lib/design/public-model'
import { IndexList, Pagination } from './Directory'
import { validLink } from './links'
import { NewsHighlights } from './NewsHighlights'
import { listingHref, type ListingFilters } from './operation-paths'

export function NewsCentre({brand,lang,shell,path,items,lead,filters,years,data}:{
  brand:BrandKey;lang:Locale;shell:PortalSite;path:string;items:PortalItem[];lead?:PortalItem
  filters:ListingFilters;years:string[];data:PortalDirectory
}) {
  const en = lang === 'en'
  const group = brand === 'group', carbon = brand === 'carbon'
  const journal = shell.navigation?.flatMap(item => [item,...(item.children ?? [])]).find(
    item => item.href === listingHref(path.replace(/\/news$/,'/journal'),lang))
  const tabs = data.tabs?.length ? <nav className="hyn-tabs" aria-label={en ? 'Sections' : '栏目'}>
    {data.tabs.filter(validLink).map(tab => <a key={tab.href} href={tab.href}
      aria-current={tab.current ? 'page' : undefined}>{tab.label}</a>)}
  </nav> : null
  const allYears = en ? 'All years' : '全部年份'
  const tools = <div className="hyn-tools">
    {(years.length > 0 || filters.year) && <details name="news-tools">
      <summary>{filters.year || allYears} <ChevronDown size={14} aria-hidden /></summary>
      <div>
        <a href={listingHref(path,lang,{...filters,year:''})}>{allYears}</a>
        {years.map(year => <a key={year} href={listingHref(path,lang,{...filters,year})}
          aria-current={year === filters.year ? 'page' : undefined}>{year}</a>)}
      </div>
    </details>}
    {brand === 'ruilai' && shell.searchScope && <details name="news-tools">
      <summary aria-label={en ? 'Search news' : '搜索新闻'}><Search size={19} aria-hidden /></summary>
      <form action={path} role="search" method="get" aria-label={en ? 'Search news' : '搜索新闻'}>
        {en && <input type="hidden" name="lang" value="en" />}
        {filters.tab && <input type="hidden" name="tab" value={filters.tab} />}
        {filters.year && <input type="hidden" name="year" value={filters.year} />}
        <input type="search" name="q" maxLength={128} defaultValue={filters.q}
          aria-label={en ? 'Title or summary' : '标题或摘要'} />
        <button type="submit">{en ? 'Search' : '搜索'}</button>
      </form>
    </details>}
  </div>
  const featured = lead && <NewsHighlights items={[lead]} layout="lead" lang={lang} brand={brand} centre />
  return <div className="hyn-centre">
    <header className="hyn-inner">
      <div className="hyn-mast">
        <div>
          {brand !== 'ruilai' && <p className="hyn-kicker">{group ? 'Newsroom' : 'News & Stories'}</p>}
          <h1>{en ? 'Newsroom' : '新闻中心'}</h1>
        </div>
        {group && validLink(journal) && <a href={journal.href}>{journal.label} <span aria-hidden>↗</span></a>}
        {carbon && tabs}
        {brand === 'ruilai' && tools}
      </div>
      {group && featured}
      {!carbon && tabs}
      {!group && featured}
    </header>
    <div className="hyn-inner hyn-results">
      <div className="hyn-mast">
        {carbon ? <h2>{en ? 'Stories' : '恒源纪事'}</h2>
          : <p role="status">{en ? 'Results: ' + data.total : '共 ' + data.total + ' 篇'}</p>}
        {brand !== 'ruilai' && tools}
        {filters.q && <a href={listingHref(path,lang,{...filters,q:''})}>
          {en ? 'Clear search' : '清除搜索'} · {filters.q}
        </a>}
      </div>
      {items.length ? <IndexList items={items} heading={carbon ? 'h3' : 'h2'} /> :
        !lead && <p className="hyp-state">{data.empty}</p>}
      <Pagination data={data} lang={lang} />
    </div>
  </div>
}
