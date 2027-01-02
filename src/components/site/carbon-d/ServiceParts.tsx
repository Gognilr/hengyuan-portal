import React, { type ReactNode } from 'react'
import type { ContactCard } from '../../../lib/intake/contract'
import type { CarbonServiceData } from '../../../lib/site/carbon-services'
import { headlineParts } from '../../../lib/site/editorial-lines'
import type { PortalLink, PortalSite } from '../../../lib/design/public-model'
import { visibleLink } from '../links'
import { Action, Go, Icon, Photo, type HomePart, type HomeView } from './HomeParts'

export type View = HomeView & {site:PortalSite; services?:CarbonServiceData}
export const number = (index:number) => String(index+1).padStart(2,'0')

export function Phone({value,preview=false}:{value?:string;preview?:boolean}) {
  if (!value || !/^\+?[0-9 ()-]+$/.test(value) || value.replace(/\D/g,'').length < 3) return null
  return <a className="xt-call row" href={preview ? undefined : 'tel:'+value.replace(/[ ()-]/g,'')}>
    <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 3h5l1 6-3 2q2 4 6 6l2-3 6 1v5q0 2-3 2Q4 20 2 6q0-3 2-3Z"/>
    </svg>{value}
  </a>
}

// ContactCard is the verified public projection, never an editable block URL.
export function Channel({card}:{card:ContactCard}) {
  return <>
    <Phone value={card.phone}/>
    {card.fax && <p>传真 {card.fax}</p>}
    {card.email && <a href={'mailto:'+encodeURIComponent(card.email).replace('%40','@')}>{card.email}</a>}
    {card.external && <a href={card.external} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
      前往站外渠道 · {new URL(card.external).hostname}
    </a>}
    {card.address && <p>{card.address}</p>}
    {card.hours && <p>{card.hours}</p>}
  </>
}

export function Hero({part,name,kind='',caption=true,body,lead}:{
  part?:HomePart;name:string;kind?:string;caption?:boolean;body?:string;lead:boolean
}) {
  if (!part) return null
  const image = part.binding.image
  const text = body ?? part.body
  return <section {...part.props} className={'xt-hero white pad fit '+kind}>
    {image && <Photo image={image} lead={lead}/>}
    <article><div className="route">{name}</div><h1>{part.title}</h1>
      {text && <p data-field="body">{text}</p>}
    </article>
    {caption && image?.alt && <figcaption>{image.alt}</figcaption>}
  </section>
}

export function Reveal({part,name,link,products=false}:{part?:HomePart;name:string;link?:PortalLink;products?:boolean}) {
  if (!part) return null
  const [first,last] = headlineParts(part.title,products ? 4 : 0)
  return <section className="pad xt-sec xt-reveal" {...part.props}>
    {part.binding.image && <Photo image={part.binding.image}/>}
    <article><article className="xt-title"><div className="route">{name}</div>
      <h2>{last ? <>{first}<br/>{last}</> : part.title}</h2>
      {part.body && <p data-field="body">{part.body}</p>}
    </article>
      <Action link={link} icon={products ? 'arrow' : 'go'}/>
    </article>
  </section>
}

export function Split({name,part,title,tint,children}:{
  name:string;part?:HomePart;title?:string;tint?:boolean;children:ReactNode
}) {
  if (!part && !title) return null
  return <section className={'pad xt-sec xt-split'+(tint ? ' xt-tint' : '')}>
    <article className="xt-title" {...part?.props}><div className="route">{name}</div><h2>{part?.title ?? title}</h2>
      {part?.body && <p data-field="body">{part.body}</p>}
    </article>
    <article>{children}</article>
  </section>
}

export type Line = {title:string;body:string;link?:PortalLink;part?:HomePart}
export function Rows({items}:{items:Line[]}) {
  return <div className="xt-rows">
    {items.map(({title,body,link,part},index) => <article key={part?.block.key ?? index} {...part?.props}>
      <em>{number(index)}</em>
      <div><h3><Go link={link}>{title}</Go></h3>{body && <p data-field="body">{body}</p>}</div>
      {visibleLink(link) && <Icon/>}
    </article>)}
  </div>
}

export type Branch = 'raw'|'supplies'|'cooperation'
export function branchHref(view:Pick<View,'site'|'links'>,key:Branch) {
  const base = view.links.procurement
  const available = view.links.procurementBranches
  if (!base || view.site.enabledModules?.procurement !== true || available && !available.includes(key)) return
  return base.split('#')[0]+(base.includes('?') ? '&' : '?')+'tab='+key+'#'+key
}
