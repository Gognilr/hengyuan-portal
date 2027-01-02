'use client'

import React, { useId, useRef, useState } from 'react'
import { ArrowUpRight, Globe, X } from 'lucide-react'
import { unitCategories } from '../../lib/builder/enterprise-contract'
import type { PublicUnit } from '../../lib/builder/enterprise-public'

type Styles = Readonly<Record<string,string>>
const sectionStyles = {directory:'ed-directory',filters:'ed-filters',unit:'ed-member',business:'ed-business',
  outbound:'ed-outbound',destination:'ed-destination',close:'ed-close'}

const english = { domestic:'Domestic',overseas:'Overseas',support:'Support services',other:'Other businesses' }

function Destination({site,en,s}:{site:NonNullable<PublicUnit['website']>;en:boolean;s:Styles}) {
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

function Unit({unit,en,s,preview}:{unit:PublicUnit;en:boolean;s:Styles;preview?:boolean}) {
  const {id,image,title,location,unitType,detail,website,body,businesses} = unit
  return <article id={'unit-' + id} className={s.unit} data-photo={!!image}>
    {image && <img src={image.src} alt={image.alt} loading="lazy" />}
    <div>
      <small>{[location,unitType].filter(Boolean).join(' · ')}</small>
      <h4>{detail && !preview ? <a href={detail}>{title}</a> : title}</h4>
      {website && !preview && <Destination site={website} en={en} s={s} />}
    </div>
    <div className={s.business}>
      <p>{body}</p>
      <ul>{businesses.map((line,index) => {
        const href = !preview && (line.product || line.detail)
        return <li key={index}>
          <small>{line.kind === 'product' ? en ? 'Product' : '产品' : en ? 'Service' : '服务'}</small>
          {href ? <a href={href}>{line.name}</a> : <span>{line.name}</span>}
          {!preview && line.product && line.detail && <a href={line.detail}>{en ? 'Details' : '业务详情'}</a>}
          {!preview && line.inquiry ? <a href={line.inquiry} aria-label={[title,line.name,line.contact].join(' · ')}>
            {line.contact}</a> : <span>{line.contact}</span>}
        </li>
      })}</ul>
    </div>
  </article>
}

export function EnterpriseUnits({units,locale,styles,preview}:{units:PublicUnit[];locale:'zh' | 'en';styles?:Styles;preview?:boolean}) {
  const s = styles ?? sectionStyles
  const en = locale === 'en'
  const [filter,setFilter] = useState<PublicUnit['category'] | 'all'>('all')
  const [region,setRegion] = useState('')
  const labels = {all:en ? 'All units' : '全部单位',...(en ? english : unitCategories)}
  const categories = Array.from(new Set(units.map(unit => unit.category)))
  const regions = styles ? [] : [...new Set(units.map(unit=>unit.location).filter(Boolean))]
  const groups = new Map<string,PublicUnit[]>()
  for (const unit of units) {
    if (filter !== 'all' && filter !== unit.category || region && unit.location !== region) continue
    const key = unit.group || labels[unit.category]
    const rows = groups.get(key) ?? []
    rows.push(unit)
    groups.set(key,rows)
  }
  return <section className={s.directory} aria-label={en ? 'Business directory' : '成员与业务单位'}>
    <div className={s.filters} role="group" aria-label={en ? 'Filter by business' : '按业务筛选'}>
      {(['all',...categories] as const).map(key =>
        <button type="button" key={key} aria-pressed={key === filter} onClick={() => setFilter(key)}>{labels[key]}</button>)}
      {regions.length>1 && <select aria-label={en?'Filter by location':'按地区筛选'} value={region} onChange={event=>setRegion(event.target.value)}>
        <option value="">{en?'All locations':'全部地区'}</option>
        {regions.map(name=><option key={name} value={name}>{name}</option>)}
      </select>}
    </div>
    {!groups.size && <p role="status">{en?'No matching units.':'没有符合条件的单位。'}</p>}
    {[...groups].map(([group,rows]) => <section key={group} className={styles ? 'hyb-wrap' : 'ed-member-group'}>
      <h3>{group}</h3>
      {rows.map(unit => <Unit key={unit.id} unit={unit} en={en} s={s} preview={preview} />)}
    </section>)}
  </section>
}
