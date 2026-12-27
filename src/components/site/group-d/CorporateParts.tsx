import React, { Fragment, type ReactNode } from 'react'
import type { PublicProfile } from '../../../lib/builder/enterprise-public'
import type { BlockBinding } from '../../../lib/design/public-model'
import { PublicFigure } from '../builder-primitives'
import { visibleLink } from '../links'
import { Action, Eyebrow, Go, Heading, Icon, homeParts, type Part } from './HomeParts'
import type { GroupView } from './model'

export function corporateParts(view:GroupView) {
  const get = homeParts(view)
  const prefix = view.blocks[0]?.key.replace(/lead$/, '') ?? ''
  const parts = view.blocks.flatMap(block => {
    if (!block.key.startsWith(prefix)) return []
    const part = get(block.key)
    if (!part) return []
    const key = block.key.slice(prefix.length)
    const action = part.binding.action
    const binding = view.preview && action ? {...part.binding, action:{...action,href:''}} : part.binding
    return [{ ...part, binding, key }]
  })
  return {
    page:view.page, lang:view.lang, preview:view.preview, policy:view.policy, profiles:view.enterprise?.profiles ?? [],
    get:(key:string) => parts.find(row => row.key === key),
    rows:(name:string) => parts.filter(row => row.key.startsWith(name + '-')),
    lead:parts.find(row => row.key === 'lead'),
  }
}
export type Content = ReturnType<typeof corporateParts>

export function Star() {
  return <svg viewBox="0 0 20 20" className="star" fill="currentColor" aria-hidden="true">
    <path d="M10 0C11 8 12 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0Z"/>
  </svg>
}

export function Rays({count = 28}:{count?:number}) {
  return <svg viewBox="0 0 900 900" fill="none" className="c-rays" aria-hidden="true">
    {Array.from({length:count}, (_,i) => <circle key={i} cx="450" cy="450" r={180 + i * 9} stroke="currentColor"
      opacity={.34 - i * .008} strokeWidth={i % 5 === 0 ? 1 : .5} />)}
  </svg>
}

export function Location({children}:{children?:string}) {
  return children ? <small className="c-loc row"><Icon type="pin"/>{children}</small> : null
}

export function Picture({ image, caption, lead, className = 'c-img' }:{
  image:BlockBinding['image']; caption?:string; lead?:boolean; className?:string
}) {
  if (!image) return null
  const focused = (v?:{ focalX?:number; focalY?:number } | null) =>
    v?.focalX != null || v?.focalY != null || undefined
  const placed = 'tablet' in image
  const desk = image.src && focused(image)
  return <div className={className} data-image-slot="media" data-desk={desk || undefined}
    data-tablet={placed ? focused(image.tablet) : desk || undefined}
    data-phone={focused(image.phone) || (!placed && desk) || undefined}>
    <PublicFigure image={image} caption={caption} lead={lead}/>
  </div>
}

export function PhotoCaption({row, lead, title = false}:{row?:Part; lead?:boolean; title?:boolean}) {
  if (!row?.binding.image) return null
  return <Picture image={row.binding.image} caption={title ? row.title : row.binding.image.alt} lead={lead}/>
}

export function Meta({row, nested = false}:{row?:Part; nested?:boolean}) {
  if (!row) return null
  return <div {...(nested ? undefined : row.props)} className="c-date row"><span>{row.title}</span>
    {row.body && <span>{row.body}</span>}</div>
}

export function PageTitle({content, intro, children, description = true, split}:{
  content:Content; intro?:PublicProfile; children?:ReactNode; description?:boolean; split?:string
}) {
  const {page} = content
  const title = intro?.title ?? page.title
  const text = intro?.body ?? page.description
  return <div className="c-copy">
    {page.eyebrow && <Eyebrow field>{page.eyebrow}</Eyebrow>}
    <h1 data-page-field={intro ? undefined : 'title'}>
      {split && title.startsWith(split) ? <>{split}<br/>{title.slice(split.length)}</> : title}
    </h1>
    {description && text && <p data-page-field={intro ? undefined : 'pageHero.summary'}>{text}</p>}
    {children}
  </div>
}

export function Lead({content, intro}:{content:Content; intro?:PublicProfile}) {
  const body = intro?.body ?? content.page.description
  return <div className="c-lead" id={intro && 'profile-' + intro.id}>
    <PageTitle content={content} intro={intro} description={false}/>
    {body && <p data-page-field={intro ? undefined : 'pageHero.summary'}>{body}</p>}
  </div>
}

export function Section({className = '', children, row}:{className?:string; children:ReactNode; row?:Part}) {
  return <section className={'pad c-sec ' + className} {...row?.props}>{children}</section>
}

export function IntroImage({row, name}:{row?:Part; name:string}) {
  if (!row) return null
  return <Section row={row} className="c-institute ivory">
    <div className="c-lead"><Heading name={name} title={row.title}/>{row.body && <p>{row.body}</p>}</div>
    <PhotoCaption row={row}/>
  </Section>
}

export function TextColumns({content, name, className}:{content:Content; name:string; className?:string}) {
  const heading = content.get('areas')
  const rows = content.rows('text')
  if (!rows.length) return null
  return <Section className={'c-cols ' + (className ?? '')}>
    <div {...heading?.props}>{heading && <Heading name={name} title={heading.title}/>}</div>
    <div className="c-text">{rows.map(row => <article key={row.key} {...row.props}>
      <h3>{row.title}</h3>{row.body && <p>{row.body}</p>}<Action to={row.binding.action}/>
    </article>)}</div>
  </Section>
}

export function Split({row, name, className}:{row?:Part; name:string; className:string}) {
  if (!row) return null
  return <Section row={row} className={'c-split ' + className}>
    <PhotoCaption row={row}/>
    <div className="c-copy"><Eyebrow>{name}</Eyebrow><h2>{row.title}</h2>
      {row.body && <p>{row.body}</p>}<Action to={row.binding.action}/>
    </div>
  </Section>
}

export function Screen({content, className}:{content:Content; className:string}) {
  const {lead,lang} = content
  return <section className={'pad fit night c-screen ' + className} {...lead?.props}>
    <Picture className="bleed" image={lead?.binding.image} lead/>
    <div className="c-filter bleed"/>
    <PageTitle content={content} split={lang === 'en' ? 'Carbon materials' : undefined}>
      <Action to={lead?.binding.action}/>
    </PageTitle>
    {lead && <div className="c-at"><Location>{lead.title}</Location></div>}
  </section>
}

export function NamedLink({row, ring = false, title = row.title}:{row:Part; ring?:boolean; title?:string}) {
  const to = row.binding.action
  const text = <h3><Go to={to}>{title}</Go></h3>
  return ring ? <div className="flex">{text}{visibleLink(to) && <i className="circle"><Icon/></i>}</div> : text
}

export function More({content, name = 'Explore', ivory = true, members = false}:{
  content:Content; name?:string; ivory?:boolean; members?:boolean
}) {
  const heading = content.get('more')
  const rows = content.rows('read')
  if (!rows.length && !(members && heading?.body)) return null
  return <Section className={'c-cols ' + (ivory ? 'ivory' : '')}>
    <div {...heading?.props}>{heading && <Heading name={name} title={heading.title}/>}</div>
    <div className="c-list">
      {rows.map((row,index) => <article key={row.key} {...row.props}>
        <em>{String(index + 1).padStart(2,'0')}</em>
        <div><NamedLink row={row}/>{row.body && <p>{row.body}</p>}</div>
        {visibleLink(row.binding.action) && <Icon/>}
      </article>)}
      {members && heading?.body && <article>
        <em>{String(rows.length + 1).padStart(2,'0')}</em>
        <div><NamedLink row={heading} title={heading.body}/></div>
        {visibleLink(heading.binding.action) && <Icon/>}
      </article>}
    </div>
  </Section>
}

export function Credit({row}:{row?:Part}) {
  return row && <div {...row.props} className="flex c-credit"><span>{row.title}</span><Action to={row.binding.action}/></div>
}

export function Reading({row, name}:{row?:Part; name:string}) {
  if (!row) return null
  return <Section row={row} className="ivory c-cols c-narr">
    <div><Heading name={name} title={row.title}/></div>
    <div>{row.lines.map((line,index) => <p key={index}>{line}</p>)}<Action to={row.binding.action}/></div>
  </Section>
}

export function Principles({values}:{values:string[]}) {
  return <h1 aria-label={values.join('、')}>
    {[values.slice(0,2),values.slice(2)].map((line,index) => line.length > 0 && <span key={index}>
      {line.map((word,i) => <Fragment key={i}>{i > 0 && <i/>}{word}</Fragment>)}
    </span>)}
  </h1>
}

// A date or short mark in an editable heading is separated from the title.
// A replacement without that part remains an ordinary, readable title.
export function labelled(title:string) {
  const parts = /^(\S+)\s+(.+)$/u.exec(title)
  return parts ? {stamp:parts[1],title:parts[2]} : {stamp:'',title}
}
