import React, { type RefObject } from 'react'
import Link from 'next/link'
import type { Locale, PortalMenu } from '../../../lib/design/public-model'
import { validLink } from '../links'
import type { SearchFilter, SearchPage } from '../search-model'

type Props = {
  titleId:string; header?:boolean; menu:readonly PortalMenu[]; lang:Locale; input:RefObject<HTMLInputElement|null>
  query:string; term:string; type:SearchFilter; types:SearchPage['types']; data?:SearchPage; status:string
  totalPages:number; submitEnabled:boolean; changePage:(page:number)=>void; submit:()=>void; dismiss:()=>void
  composition:(value:boolean)=>void; update:(value:string)=>void; filter:(type:SearchFilter)=>void
  navigate:(href:string)=>void
  dateOrder:boolean; changeOrder:(next:boolean)=>void
}
const shapes = {
  find:'M15.2 15.2L21 21M17.2 10a7.2 7.2 0 1 1-14.4 0 7.2 7.2 0 1 1 14.4 0',
  arrow:'M2 12H21M14 5l7 7-7 7', go:'M4 20L20 4M6 4H20V18', close:'M4 4l16 16M4 20L20 4',
}
function Glyph({icon}:{icon:keyof typeof shapes}) {
  return <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={shapes[icon]}/></svg>
}
function Label({text}:{text:string}) {
  return <div className="eyebrow row" lang="en">
    <svg aria-hidden="true" className="star" viewBox="0 0 20 20" fill="currentColor">
      <path d="M10 0C11 8 12 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0Z"/>
    </svg>{text}
  </div>
}
function Match({text,term}:{text:string;term:string}) {
  const index = text.toLowerCase().indexOf(term.toLowerCase())
  if (index < 0 || !term) return <>{text}</>
  return <>{text.slice(0,index)}<mark>{text.slice(index,index+term.length)}</mark>{text.slice(index+term.length)}</>
}

export function GroupSearch(p:Props) {
  const en = p.lang === 'en'
  const {data,term,types,type,input} = p
  const entries:readonly PortalMenu[] = p.menu.flatMap(row => [row,...(row.children ?? [])]).filter(validLink)
  const pick = (slug:string) => entries.find(item => item.href.split(/[?#]/,1)[0].endsWith('/'+slug))
  const quick = [pick('industries/directory') ?? pick('products'),pick('industries'),pick('news'),
    entries.find(row => row.contact) ?? pick('contact')].filter(validLink)
  const research = pick('innovation/sample') ?? pick('innovation')
  const terms = en ? ['Carbon materials','Port Dickson','Innovation','Journal'] :
    ['针状焦','波德申炼厂','安全阀校验','恒源期刊']
  const labels = en ? {all:'All',page:'Pages',product:'Products',post:'News'} :
    {all:'全部',page:'栏目',product:'产品',post:'新闻'}
  const hasResults = !!data?.results.length
  const empty = data?.total === 0 && type === 'all'
  function choose(value:string) {
    p.filter('all')
    p.update(value)
    input.current?.focus()
  }
  const close = <button className={p.header ? 'gd-search-close' : 'gd-close'} type="button"
    onClick={p.dismiss} aria-label={en ? 'Close search' : '关闭搜索'}>
    <Glyph icon={p.header && term ? 'find' : 'close'}/>
  </button>
  return <>
  {p.header && close}
  <div className={'gd-site main' + (en ? ' en' : '')} data-scene={hasResults ? 'GD71' : empty ? 'GD72' : en ? 'GD92' : 'GD16'}>
    <section className="ac-search pad">
      <div className="ac-query">
        <Label text={hasResults ? 'Search results' : en ? 'Site directory' : 'Site search'}/>
        <h2 className="ac-display" id={p.titleId}>{hasResults ? en ? 'Search results' : '搜索结果' : en ? 'Search' : '站内搜索'}</h2>
        {!p.header && close}
        <form role="search" className="row ac-input" onSubmit={event => {
          event.preventDefault()
          if (p.submitEnabled) p.submit()
        }}>
          <Glyph icon="find"/>
          <input ref={input} type="search" aria-label={en ? 'Search terms' : '搜索关键词'}
            placeholder={en ? 'Search Hengyuan' : '输入关键词'} autoComplete="off" enterKeyHint="search"
            maxLength={120} value={p.query} onChange={event => p.update(event.target.value)}
            onCompositionStart={() => p.composition(true)}
            onCompositionEnd={event => {p.update(event.currentTarget.value);p.composition(false)}}/>
          {p.header && p.query && <button type="button" className="gd-search-clear"
            aria-label={en ? 'Clear search' : '清空搜索'} onClick={() => choose('')}><Glyph icon="close"/></button>}
          <button type="submit" aria-label={en ? 'Search' : '搜索'} disabled={!p.submitEnabled}><Glyph icon="arrow"/></button>
        </form>
        {!term && <div className="ac-quick"><small>{en ? 'Explore' : '常用检索'}</small>
          {terms.map(value => <button key={value} type="button" onClick={() => choose(value)}>{value}</button>)}
        </div>}
      </div>
    </section>
    <div role="status" className={data || !term ? 'gd-reader' : 'pad'}>{p.status}</div>
    {!term && <section className="ac-portals pad ivory">
      <article>
        <Label text={en ? 'Explore Hengyuan' : 'Quick links'}/><h2>{en ? 'Quick links' : '快捷入口'}</h2>
        <div>{quick.map(link => <a className="ac-row flex" href={link.href} key={link.href}>{link.label}<Glyph icon="go"/></a>)}</div>
      </article>
      {research && <figure>
        <img className="shot" src="/qianyu/group-d/G-M02-r14.jpg" alt=""/>
        <figcaption><h3><a className="flex" href={research.href}>{en ? 'Research at Hengyuan' :
          research === pick('innovation/sample') ? '从一份样品开始' : research.label}<i className="circle"><Glyph icon="go"/></i></a></h3></figcaption>
      </figure>}
    </section>}
    {empty && <section className="ac-none pad ivory">
      <article><div><Glyph icon="find"/></div><h2>{en ? 'No matching results' : '没有找到相关内容'}</h2>
        <p>{en ? 'Check the spelling or try another search term.' : '请核对输入内容，或试试搜索建议中的关键词。'}</p>
        <div className="ac-actions">
          <button className="btn" type="button" onClick={() => choose('')}>{en ? 'Clear search' : '清空重搜'}<Glyph icon="arrow"/></button>
          {pick('contact/products') && <a className="link" href={pick('contact/products')?.href}>{en ? 'Products' : '产品咨询'}<Glyph icon="go"/></a>}
        </div>
      </article>
      <aside><Label text="Try these"/>{(en ? terms.slice(0,3) : ['针状焦','电极焦','高端碳材料']).map(value =>
        <button type="button" key={value} className="ac-row flex" onClick={() => choose(value)}>{value}<Glyph icon="find"/></button>)}</aside>
    </section>}
    {data && !empty && <section className="ac-output pad ivory">
      <div className="ac-filter flex"><div className="row">
        {(['all',...types] as const).map(key => <button key={key} type="button" aria-pressed={key === type}
          onClick={() => p.filter(key)}>{labels[key]}{key === type && ' '+data.total}</button>)}
      </div>
        <select value={p.dateOrder ? 'date' : 'relevance'} aria-label={en ? 'Sort results' : '排序方式'}
          onChange={event => p.changeOrder(event.target.value === 'date')}>
          <option value="relevance">{en ? 'Relevance' : '相关度'}</option>
          <option value="date">{en ? 'Date' : '日期'}</option>
        </select>
      </div>
      {!hasResults && <p>{p.status}</p>}
      {data.results.map(row => <article key={row.href}>
        {row.image && <figure><img className="shot" loading="lazy" src={row.image.src} alt={row.image.alt}/></figure>}
        <div><small>{row.badge || labels[row.type]}</small>
          <h3><Link href={row.href} prefetch={false} onNavigate={() => p.navigate(row.href)}><Match text={row.title} term={term}/></Link></h3>
          {row.subtitle && <p><Match text={row.subtitle} term={term}/></p>}
        </div><i className="circle"><Glyph icon="go"/></i>
      </article>)}
      {p.totalPages > 1 && <div className="flex">
        <button type="button" disabled={data.page === 1} onClick={() => p.changePage(data.page-1)}>{en ? 'Previous page' : '上一页'}</button>
        <span aria-current="page">{data.page} / {p.totalPages}</span>
        <button type="button" disabled={data.page === p.totalPages} onClick={() => p.changePage(data.page+1)}>{en ? 'Next page' : '下一页'}</button>
      </div>}
    </section>}
  </div>
  </>
}
