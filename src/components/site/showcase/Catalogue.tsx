'use client'
import React,{useState} from 'react'
import type {PortalLink} from '../../../lib/design/public-model'
import {listingHref} from '../operation-paths'
import {Expand} from './Editorial'

type Product= {name:string;slug:string;href:string;image?:{src:string;alt:string};category?:string;summary?:string;seriesCode?:string}
type Filter={category:string;size:string;q:string}
type CatalogueProps={
  path:string;home:string;title:string;groups:(PortalLink&{slug:string})[];products:Product[]
  initial:Filter&{slug?:string};search:boolean;contact?:string;links:PortalLink[]
}
// Preserve the qualifier exactly as printed in the product name. It is
// neither a measurement in an inferred unit nor an independent grade.
function qualifier(p:Product) {
  return p.name.match(/[（(]([＞<>≤≥0-9.\-–~～ ]+)[)）]$/u)?.[1]||''
}
export function Catalogue({home,path,title,groups,products,initial,search,contact,links}:CatalogueProps){
  const [category,setCategory]=useState(initial.category)
  const [term,setTerm]=useState(initial.q)
  const [size,setSize]=useState(initial.size)
  const q=term.trim().toLowerCase()
  const group=(p:Product)=>groups.find(g=>g.slug===p.category)?.label||''
  const pool=products.filter(r=>!category||r.category===category)
  const result=pool.filter(r=>(!size||qualifier(r)===size)&&(!q||
    [r.name,r.summary,r.seriesCode,group(r)].some(v=>v?.toLowerCase().includes(q))))
  const qualifiers=[...new Set(pool.map(qualifier).filter(Boolean))]
  const detail=products.find(r=>r.slug===initial.slug)
  const back=listingHref(path,'zh',{category,q,size})
  const to=(p:Product)=>listingHref(p.href,'zh',{category,q,size})
  const breadcrumb=<div className="ed-sub"><div className="ed-trail">{home&&<><a href={home}>首页</a><i>/</i></>}
    <a href={back}>{title}</a>{detail&&<><i>/</i>产品详情</>}</div>{detail&&<a href={back}>返回目录</a>}</div>
  const actions=<div className="ed-actions">
    {links.map(l=><a key={l.href} className="hy-link" href={l.href}>{l.label} →</a>)}
    {contact&&<a className="ed-inquire" href={contact}>业务咨询 ↗</a>}
  </div>
  if(detail){
    const siblings=products.filter(r=>r.category&&r.category===detail.category)
    const label=group(detail)
    return <div className="hy-ed"><div className="ed-page">{breadcrumb}
      <section className="ed-hero-product">
        {detail.image&&<div className="ed-photo"><img src={detail.image.src} alt={detail.image.alt}/>
          <Expand image={detail.image} en={false}/></div>}
        <div><div className="eyebrow">{label&&label!==detail.name?label:title}</div>
          <h1>{detail.name}</h1>{detail.summary&&<p>{detail.summary}</p>}
          {qualifier(detail)&&<div className="ed-qualifiers"><span>粒度标识</span>
            {siblings.filter(r=>qualifier(r)&&r.name.split(/[（(]/)[0]===detail.name.split(/[（(]/)[0]).map(r=>
              <a key={r.slug} href={to(r)} aria-current={detail===r?'page':undefined}>{qualifier(r)}</a>)}</div>}
          {actions}</div>
      </section>
      {siblings.length>1&&<section className="ed-others"><h2>同类产品</h2>
        {siblings.filter(r=>r!==detail).map(r=><a className="ed-line-link" href={to(r)} key={r.slug}>{r.name} <span>→</span></a>)}
      </section>}
    </div></div>
  }
  function filter(key:string){
    setCategory(key);setSize('');setTerm('')
  }
  return <div className="hy-ed"><div className="ed-page">{breadcrumb}
    <section className="ed-cat"><div className="ed-linehead"><h1>{title}</h1>{actions}</div>
      <nav aria-label="产品分类" className="ed-groups">{groups.map(g=>{
        const image=products.find(r=>r.category===g.slug&&r.image)?.image
        return <button type="button" aria-pressed={category===g.slug} onClick={()=>filter(category===g.slug?'':g.slug)} key={g.slug}>
          {image&&<img src={image.src} alt=""/>}<span>{g.label}</span></button>
      })}</nav>
    </section>
    <section className="ed-products">
      <div className="ed-linehead"><h2>{groups.find(g=>g.slug===category)?.label||'全部产品'}</h2>
        <div className="ed-filters">{(qualifiers.length>0||size)&&<select aria-label="按粒度标识筛选" value={size} onChange={e=>setSize(e.target.value)}>
          <option value="">全部粒度</option>{qualifiers.map(s=><option key={s}>{s}</option>)}</select>}
          {search&&<input type="search" maxLength={128} value={term} onChange={e=>setTerm(e.target.value)} placeholder="搜索产品" aria-label="搜索产品"/>}</div>
      </div>
      <div className="ed-cat-count"><span role="status">{result.length} 项产品</span>
        {(category||q||size)&&<button type="button" onClick={()=>filter('')}>查看全部</button>}</div>
      <div className="ed-grid">{result.map(r=><a key={r.slug} href={to(r)}>
        {r.image&&<div className="ed-photo"><img src={r.image.src} alt={r.image.alt} loading="lazy"/></div>}
        <div><span><small>{group(r)!==r.name&&group(r)}</small>{r.name}</span><span aria-hidden="true">↗</span></div>
      </a>)}</div>
      {!result.length&&<p>暂无符合条件的产品。</p>}
    </section>
  </div></div>
}
