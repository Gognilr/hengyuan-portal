import React from 'react'
import { unitCategories } from '../../../lib/builder/enterprise-contract'
import type { PublicUnit } from '../../../lib/builder/enterprise-public'
import { isPublicPath } from '../links'
import { Eyebrow, Heading, Icon, Photo } from './HomeParts'
import type { GroupView } from './model'

const categories = ['domestic','overseas','support','other'] as const
const english = {domestic:'Domestic',overseas:'Overseas',support:'Support services',other:'Other businesses'}

function Direction({href,text}:{href?:string;text:string}) {
  return isPublicPath(href) ? <a href={href}>{text}</a> : <span>{text}</span>
}

// The destination is the exact site relationship authorized by C04/S08.
// Native popover controls also work before hydration and without JavaScript.
export function activeSite(unit:PublicUnit) {
  const site = unit.website
  if (!site || !isPublicPath(site.href) || !/^\/sites\/[a-z0-9-]+(?:\?lang=en)?$/.test(site.href)) return null
  return site
}
export function Destination({unit,en}:{unit:PublicUnit;en:boolean}) {
  const site = activeSite(unit)
  if (!site) return null
  const id = 'gd39-site-'+unit.id
  return <div className="gate night pad fit" popover="auto" role="dialog" id={id} aria-labelledby={id+'-title'}>
      {unit.image && <Photo image={unit.image} slot={null}/>}
      <article className="ivory">
        <Eyebrow>EXTERNAL WEBSITE</Eyebrow>
        <button type="button" aria-label={en ? 'Close' : '关闭'} popoverTarget={id} popoverTargetAction="hide" className="x"><Icon type="close"/></button>
        <h2 id={id+'-title'}>{en ? 'Continue to ' : '即将前往'}{site.title}</h2>
        <p>{en ? `You will leave this site to visit ${unit.title}. This page will stay open.` :
          `您将离开恒源股份网站，前往${unit.title}查看产品信息。当前页面会保留。`}</p>
        <div className="row url">
          <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" fill="none">
            <circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.7" ry="10"/><path d="M2 12H22"/>
          </svg>
          {site.href}<Icon/>
        </div>
        <div className="buttons">
          <a className="btn" href={site.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
            {en ? 'Continue' : '继续前往'}<Icon/>
          </a>
          <button type="button" popoverTarget={id} popoverTargetAction="hide" className="link">
            {en ? 'Stay here' : '留在本页'}<Icon type="arrow" left/>
          </button>
        </div>
      </article>
    </div>
}

function Unit({unit,index,en,preview}:{unit:PublicUnit;index:number;en:boolean;preview:boolean}) {
  const site = !preview && activeSite(unit)
  return <details id={'unit-'+unit.id} data-category={unit.category}>
    <summary className="unit-head">
      {unit.image ? <div className="industry-figure fit"><Photo image={unit.image} slot={null}/></div>
        : <em>{String(index+1).padStart(2,'0')}</em>}
      <div><small>{unit.location || unit.unitType}</small><h3>{unit.title}</h3></div>
      <p>{unit.body}</p><i className="circle"><Icon type="arrow"/></i>
    </summary>
    <div className="unit-directions">
      {unit.detail && <Direction href={preview ? undefined : unit.detail} text={unit.title}/>}
      {unit.businesses.map((line,i) => <div key={i}>
        <Direction href={preview ? undefined : line.product || line.detail} text={line.name}/>
        {line.product && line.detail && <Direction href={preview ? undefined : line.detail} text={en ? 'Details' : '业务详情'}/>}
        <Direction href={preview ? undefined : line.inquiry} text={line.contact}/>
      </div>)}
      {site && <button type="button" popoverTarget={'gd39-site-'+unit.id} className="link" aria-haspopup="dialog">
        {site.title}<Icon/>
      </button>}
    </div>
  </details>
}

export function IndustryDirectory({enterprise,lang,preview}:GroupView) {
  const units = enterprise?.units
  if (!units?.length) return null
  const en = lang === 'en'
  const labels = en ? english : unitCategories
  const groups = new Map<string,PublicUnit[]>()
  for (const unit of units) {
    const group = unit.group || labels[unit.category]
    const rows = groups.get(group) ?? []
    rows.push(unit)
    groups.set(group,rows)
  }
  const available = categories.filter(k => units.some(unit => unit.category === k))
  return <div className="unit-index">
    <div className="tabs flex pad ivory" role="radiogroup" aria-label={en ? 'Filter by business' : '按业务筛选'}>
      {(['all',...available] as const).map(key => <label key={key}>
        <input type="radio" name="gd26-units" value={key} defaultChecked={key === 'all'}/>
        <span className="row">{key === 'all' ? en ? 'All units' : '全部单位' : labels[key]}<Icon type="down"/></span>
      </label>)}
    </div>
    {[...groups].map(([title,rows]) => {
      const support = rows.every(row => row.category === 'support')
      return <section key={title} className={'catalog pad'+(support ? '' : ' ivory')}>
        <Heading name={support ? 'INDUSTRIAL SERVICES' : 'DOMESTIC & INTERNATIONAL'} title={title}/>
        <div className="rows">{rows.map((unit,index) =>
          <Unit key={unit.id} unit={unit} index={index} en={en} preview={preview}/>)}</div>
      </section>
    })}
    {!preview && units.map(unit => <Destination key={unit.id} unit={unit} en={en}/>)}
  </div>
}

// Contact lines are selected by page ID in enterprise-public. A unit page
// may have several destinations, a service page only its own assignments.
export function IndustryContacts({enterprise,preview}:GroupView) {
  const contacts = enterprise?.contacts
  if (!contacts?.length) return null
  return <div className="unit-directions pad ivory">
    {contacts.map(unit => <div key={unit.id}>
      <Direction href={preview ? undefined : unit.directory} text={unit.title}/>
      {unit.lines.map((line,i) => <div key={i}>
        {line.name}　<Direction href={preview ? undefined : line.href} text={line.contact}/>
      </div>)}
    </div>)}
  </div>
}
