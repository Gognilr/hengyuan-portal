'use client'

import React, { useId, useRef, useState } from 'react'
import { ArrowUpRight, Globe, X } from 'lucide-react'
import { unitCategories } from '../../lib/builder/enterprise-contract'
import type { PublicUnit } from '../../lib/builder/enterprise-public'
import s from './Enterprise.module.css'

const english = { domestic:'Domestic',overseas:'Overseas',support:'Support services',other:'Other businesses' }

function Destination({site,en}:{site:NonNullable<PublicUnit['website']>;en:boolean}) {
  const title = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  return <>
    <button type="button" className={s.outbound} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      {site.title}<ArrowUpRight size={16} aria-hidden="true" />
    </button>
    <dialog ref={dialog} className={s.destination} aria-labelledby={title}>
      <button type="button" aria-label={en ? 'Close' : '关闭'} className={s.close} onClick={() => dialog.current?.close()}>
        <X size={18} aria-hidden="true" />
      </button>
      <small lang="en">EXTERNAL WEBSITE</small>
      <h3 id={title}>{en ? 'Continue to ' : '即将前往'}{site.title}</h3>
      <p>{en ? 'The destination will open in a new tab. This page will stay open.' : '您将离开本站，目标网站将在新标签页打开。当前页面会保留。'}</p>
      <div><Globe size={21} aria-hidden="true" /><span>{site.href}</span></div>
      <footer>
        <a href={site.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
          onClick={() => dialog.current?.close()}>
          {en ? 'Continue' : '继续前往'}<ArrowUpRight size={16} aria-hidden="true" />
        </a>
        <button type="button" onClick={() => dialog.current?.close()}>{en ? 'Stay here' : '留在本页'}</button>
      </footer>
    </dialog>
  </>
}

function Unit({unit,en}:{unit:PublicUnit;en:boolean}) {
  const {id,image,title,location,unitType,detail,website,body,businesses} = unit
  return <article id={'unit-' + id} className={s.unit} data-photo={!!image}>
    {image && <img src={image.src} alt={image.alt} loading="lazy" />}
    <div>
      <small>{[location,unitType].filter(Boolean).join(' · ')}</small>
      <h4>{detail ? <a href={detail}>{title}</a> : title}</h4>
      {website && <Destination site={website} en={en} />}
    </div>
    <div className={s.business}>
      <p>{body}</p>
      <ul>{businesses.map((line,index) => {
        const href = line.product || line.detail
        return <li key={index}>
          <small>{line.kind === 'product' ? en ? 'Product' : '产品' : en ? 'Service' : '服务'}</small>
          {href ? <a href={href}>{line.name}</a> : <span>{line.name}</span>}
          {line.product && line.detail && <a href={line.detail}>{en ? 'Details' : '业务详情'}</a>}
          {line.inquiry ? <a href={line.inquiry} aria-label={[title,line.name,line.contact].join(' · ')}>
            {line.contact}</a> : <span>{line.contact}</span>}
        </li>
      })}</ul>
    </div>
  </article>
}

export function EnterpriseUnits({units,locale}:{units:PublicUnit[];locale:'zh' | 'en'}) {
  const en = locale === 'en'
  const [filter,setFilter] = useState<PublicUnit['category'] | 'all'>('all')
  const labels = {all:en ? 'All units' : '全部单位',...(en ? english : unitCategories)}
  const categories = Array.from(new Set(units.map(unit => unit.category)))
  const groups = new Map<string,PublicUnit[]>()
  for (const unit of units) {
    if (filter !== 'all' && filter !== unit.category) continue
    const key = unit.group || labels[unit.category]
    const rows = groups.get(key) ?? []
    rows.push(unit)
    groups.set(key,rows)
  }
  return <section className={s.directory} aria-label={en ? 'Business directory' : '成员与业务单位'}>
    <div className={s.filters} role="group" aria-label={en ? 'Filter by business' : '按业务筛选'}>
      {(['all',...categories] as const).map(key =>
        <button type="button" key={key} aria-pressed={key === filter} onClick={() => setFilter(key)}>{labels[key]}</button>)}
    </div>
    {[...groups].map(([group,rows]) => <section key={group} className="hyb-wrap">
      <h3>{group}</h3>
      {rows.map(unit => <Unit key={unit.id} unit={unit} en={en} />)}
    </section>)}
  </section>
}
