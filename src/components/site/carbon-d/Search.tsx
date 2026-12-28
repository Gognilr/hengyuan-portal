'use client'

import React, { createContext, useContext, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import Link from 'next/link'
import type { GroupSearch } from '../group-d/GroupSearch'
import { Icon } from './Icon'
import type { CarbonLinks } from './model'

type Props = Omit<ComponentProps<typeof GroupSearch>,'menu'|'dateOrder'|'changeOrder'> & {links:CarbonLinks}

type Frame = {header:ReactNode;footer:ReactNode}
const SearchFrame = createContext<Frame | null>(null)
const SearchDismiss = createContext<Pick<Props,'dismiss'|'lang'> | null>(null)

export function CarbonSearchFrame({header,footer,children}:Frame & {children:ReactNode}) {
  return <SearchFrame.Provider value={{header,footer}}>{children}</SearchFrame.Provider>
}

export function CarbonSearchDismiss() {
  const search = useContext(SearchDismiss)
  return search && <button className="hyp-search-open cd-close" type="button" onClick={search.dismiss}
    aria-label={search.lang==='en'?'Close search':'关闭搜索'}><Icon name="search"/></button>
}

export function CarbonSearch(p:Props) {
  const frame = useContext(SearchFrame)
  const content = useRef<HTMLDivElement>(null)
  const [open,setOpen] = useState(false)
  // The page can have both a header and an inline trigger. Only the open
  // native dialog owns the search navigation and its popover IDs.
  useLayoutEffect(()=>{
    const dialog = content.current?.closest('dialog')
    if (!dialog || !frame) return
    const sync = ()=>setOpen(dialog.open)
    const observer = new MutationObserver(sync)
    observer.observe(dialog,{attributes:true,attributeFilter:['open']})
    sync()
    return ()=>observer.disconnect()
  },[frame])
  const en = p.lang==='en'
  const hits = p.data?.results ?? []
  const empty = !!p.data && !hits.length
  const title = en?'Site search':'站内搜索'
  const browse = en && empty ? [
    [p.links.methods,'Test methods','Find test items, method codes and conditions'],
    [p.links.products,'Catalogue','Find products by family and use'],
    [p.links.sales ?? p.links.contact,'Enquiries','Ask about batch reports and specifications'],
  ] : [
    [p.links.methods,en?'Test methods':'检验方法',en?'Find a test, standard or condition':'按检验项目、方法编号和试验条件查找'],
    [p.links.products,en?'Product catalogue':'产品目录',en?'Browse by category or application':'按产品类别和用途查找'],
    [p.links.sales ?? p.links.contact,en?'Contact us':'业务咨询',en?'Batch reports and supply specifications':'了解批次报告与供货规格'],
  ]
  const labels = en ? {product:'Products',post:'News',page:'Pages'} : {product:'产品与服务',post:'资讯与公告',page:'页面与栏目'}
  return <>
    {open && frame && <SearchDismiss.Provider value={{dismiss:p.dismiss,lang:p.lang}}>{frame.header}</SearchDismiss.Provider>}
    <div className="cd-resources" ref={content}><div className="tech">
    <section className="pad xt-sec xt-top xt-searchlead xt-tint">
      {!frame && <button className="cd-close" type="button" onClick={p.dismiss} aria-label={en?'Close':'关闭'}><Icon name="close"/></button>}
      <article><div className="route">Site Search</div><h2 id={p.titleId}>{title}</h2>
        <form className="xt-search flex xt-filled" role="search" onSubmit={event=>{
          event.preventDefault()
          if (p.submitEnabled) p.submit()
        }}><Icon name="search"/>
          <input type="search" aria-label={title} ref={p.input} value={p.query} maxLength={120} autoComplete="off"
            onChange={event=>p.update(event.currentTarget.value)} onCompositionStart={()=>p.composition(true)}
            onCompositionEnd={event=>{p.composition(false);p.update(event.currentTarget.value)}}/>
          {p.term && <button className="cd-clear" type="button" aria-label={en?'Clear search':'清除搜索'} onClick={()=>{p.update('');p.input.current?.focus()}}>
            <Icon name="close"/></button>}
          <button className="circle" disabled={!p.submitEnabled} aria-label={title}><Icon name="next"/></button>
        </form>
      </article>
    </section>
    <section className="pad xt-result">
      <div className="xt-count flex"><span role="status">{en && empty?'No results':p.status}</span>
        <select aria-label={en?'Type':'结果类型'} value={p.type} onChange={event=>{
          const type = p.types.find(t=>t===event.target.value)
          p.filter(type ?? 'all')
        }}><option value="all">{en?'All types':'全部类型'}</option>
          {p.types.map(t=><option key={t} value={t}>{labels[t]}</option>)}
        </select>
      </div>
      {hits.map(hit=>{
        const method = hit.method
        const href = method ? hit.href+(hit.href.includes('?')?'&':'?')+'sheet='+encodeURIComponent(method.sheet)+
          method.values.map(v=>'&column='+encodeURIComponent(v.id)).join('')+'#technical-sheet' : hit.href
        return <article key={hit.href} className="xt-answer"><figure><Icon name="file"/></figure>
          <div><div className="route">{method?'Test Method':hit.badge}</div>
            <h2><Link href={href} prefetch={false} onNavigate={()=>p.navigate(href)}>
              {method?.name ?? hit.title}{method && <em>{method.code} {method.version}</em>}</Link></h2>
            <p>{method?[hit.title,method.title,method.revision,method.scope,method.specimen,method.condition].filter(Boolean).join('　/　'):hit.subtitle}</p>
            {method && <><div className="xt-mini">{method.values.map(v=><div key={v.id}><span>{v.label}</span>
              {v.raw ? <><b>{v.raw}</b>{v.unit && !v.raw.trimEnd().endsWith(v.unit) && ' '+v.unit}</> : en?'Not provided':'未提供'}
              {v.pending && <small>{en?'Pending review':'限值待核'}</small>}
            </div>)}</div>
            <Link className="link" href={href} prefetch={false} onNavigate={()=>p.navigate(href)}>
              {en?'View table and conditions':'查阅原表与条件'} <Icon name="next"/></Link></>}
          </div></article>
      })}
      {empty && <article className="xt-noresult"><Icon name="search"/>
        <div><h2>{en?'Try another search':'换个关键词试试'}</h2>
          <p>{en?'Check the code or shorten your query. Contact the sales team with the lot number for batch reports.':'请核对编号或缩短搜索词。需要查找具体批次的报告时，请向业务部门提供对应批号。'}</p>
          <div className="xt-act"><button type="button" className="btn" onClick={()=>{p.update('');p.input.current?.focus()}}>
            {en?'Clear search':'清除搜索'}</button>
            {p.links.downloads && <a className="link" href={p.links.downloads}>{en?'Documents':'查阅资料'}</a>}
          </div></div></article>}
      {p.data && p.totalPages>1 && <div className="buttons">
        {p.data.page>1 && <button onClick={()=>p.changePage((p.data?.page ?? 1)-1)}>{en?'Previous':'上一页'}</button>}
        <span>{p.data.page} / {p.totalPages}</span>
        {p.data.page<p.totalPages && <button onClick={()=>p.changePage((p.data?.page ?? 1)+1)}>{en?'Next':'下一页'}</button>}
      </div>}
    </section>
    <section className="pad xt-sec xt-split xt-tint">
      <article className="xt-title"><div className="route">Browse</div><h2>{en?(empty?'Explore more':'Keep browsing'):'继续查找'}</h2></article>
      <div className="xt-rows">{browse.filter(row=>row[0]).map(([url,name,copy],i)=><article key={url}>
        <em>{String(i+1).padStart(2,'0')}</em><div><h3><a href={url}>{name}</a></h3><p>{copy}</p></div>
        <Icon name="go"/></article>)}</div>
    </section>
    </div></div>
    {open && frame?.footer}
  </>
}
