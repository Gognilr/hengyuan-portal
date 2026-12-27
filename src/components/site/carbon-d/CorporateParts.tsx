import React, { type ReactNode } from 'react'
import { carbonCorporateTemplates } from '../../../lib/design/carbon-corporate'
import type { PortalLink } from '../../../lib/design/public-model'
import { words } from '../../../lib/design/text'
import { isPublicPath, linkAttributes, visibleLink } from '../links'
import { homeView, Icon, Photo, type HomePart } from './HomeParts'
import type { CarbonHomeProps } from './model'

export function lines(text:string) {
  return text.split(/\r?\n/).map(words)
}

export function fields(text:string) {
  return text.split('|').map(words)
}

export function numberOf(value:number) {
  return String(value).padStart(2,'0')
}

// Preserve the actual public page and language. The scene name selects a
// view within this page, never another tenant, record or publication.
function subpage(href:string|undefined, scene?:string) {
  if (!isPublicPath(href) || !href.startsWith('/')) return
  const [path,query] = href.split('#')[0].split('?')
  const params = new URLSearchParams(query)
  if (scene) params.set('view',scene)
  else params.delete('view')
  return path + (params.size ? '?' + params.toString() : '')
}

export function corporateView(props:CarbonHomeProps) {
  const view = homeView(props)
  const template = carbonCorporateTemplates.find(item =>
    item.lang === props.lang && item.sections[0].key === props.blocks[0]?.key)
  const rows = props.blocks.flatMap(block => {
    const section = template?.sections.find(item => item.key === block.key)
    const row = section && block.type === 'intro' && view.part(block.key)
    return row && row.title ? [row] : []
  })
  const part = (key:string) => rows.find(row => row.block.key === key)
  const ordered = (...keys:string[]) => rows.filter(row => keys.includes(row.block.key))
  const page = (name:'about'|'plant'|'research',scene?:string) =>
    subpage(view.links[name] ?? (name === 'research' ? view.links.institute : undefined),scene)
  return {...view,part,ordered,pageHref:page,rows,template}
}

export type CorporateView = ReturnType<typeof corporateView>
export type ViewProps = {view:CorporateView}

export function Route({children}:{children:ReactNode}) {
  return <div className="route" lang="en">{children}</div>
}

export function Title({text,split}:{text:string;split?:string}) {
  return split && text.startsWith(split) && text.length > split.length
    ? <>{split}<br/>{text.slice(split.length)}</> : <>{text}</>
}

export function Back() {
  return <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 12H3M10 5l-7 7 7 7"/>
  </svg>
}

export function Pin({label}:{label?:string}) {
  return label ? <span className="row c-pin"><Icon type="pin"/>{label}</span> : null
}

// Each rendition has its own approved caption and may be deliberately blank.
export function Caption({row}:{row:HomePart}) {
  const image = row.binding.image
  if (!image) return null
  if (!('tablet' in image)) return <>{image.alt}</>
  if (image.alt === image.tablet?.alt && image.alt === image.phone?.alt) return <>{image.alt}</>
  return <>
    <span className="c-desk-caption">{image.alt}</span>
    <span className="c-tablet-caption">{image.tablet?.alt}</span>
    <span className="c-phone-caption">{image.phone?.alt}</span>
  </>
}

export function Picture({row,lead,caption}:{row:HomePart;lead?:boolean;caption?:string}) {
  if (!row.binding.image) return null
  return <figure className="c-image">
    <Photo image={row.binding.image} lead={lead}/>
    <figcaption>{caption ?? <Caption row={row}/>}</figcaption>
  </figure>
}

export function Hero({view,duty = false,stageCount = 0}:{view:CorporateView;duty?:boolean;stageCount?:number}) {
  const {part,links,t,to,template} = view
  const lead = part(duty ? 'cd28-lead' : 'cd20-lead')
  if (!lead) return null
  const [description,caption,location] = lines(lead.body)
  const process = part('cd20-process')
  const browse = stageCount === 5 ? t('浏览五道工序','Explore the five stages') : t('浏览工序','Explore the process')
  const action = duty ? to(t('查看环境公示','Environmental notices'),links.disclosure)
    : process && stageCount > 0 ? to(browse,'#'+(process.props.id ?? 'cd20-process')) : undefined
  return <section className={'c-hero white fit pad '+(duty ? 'c-duty' : 'c-aerial')} {...lead.props}>
    <Photo image={lead.binding.image} lead art={duty ? 'C-M18' : 'C-M21'}/>
    <div className="c-shade bleed"/>
    <article className="c-text">
      <Route>{view.page.eyebrow || template?.eyebrow}</Route>
      <h1>{lead.title}</h1>
      {description && <p>{description}</p>}
      {visibleLink(action) && <a className="btn" {...linkAttributes(action)}>
        {action.label}<Icon type={duty ? 'go' : 'down'}/>
      </a>}
    </article>
    <div className="c-foot flex"><span>{caption}</span><Pin label={location}/></div>
  </section>
}

export function Columns({row,route,split,className = 'c-brief',aside,children,id}:{
  row:HomePart;route:string;split?:string;className?:string;aside?:ReactNode;children:ReactNode;id?:string
}) {
  return <section className={'c-col c-sec pad '+className} {...row.props} id={row.props.id ?? id}>
    <div><Route>{route}</Route><h2><Title text={row.title} split={split}/></h2>{aside}</div>
    <div>{children}</div>
  </section>
}

export function Paragraphs({rows}:{rows:HomePart[]}) {
  return <div className="c-paras">{rows.map(row => <div key={row.block.key} {...row.props}>
    <h3>{row.title}</h3>{row.body && <p>{row.body}</p>}
  </div>)}</div>
}

type Reading = {link:PortalLink;row:HomePart}

// Dropping or sorting an entry must not transfer its destination to a neighbour.
export function reading(view:CorporateView,targets:Record<string,string|undefined>) {
  return view.ordered(...Object.keys(targets)).flatMap((row):Reading[] => {
    const editable = view.template?.sections.find(section => section.key === row.block.key)?.to
    const link = view.to(row.title,targets[row.block.key],editable ? row.binding.action : undefined)
    return visibleLink(link) ? [{link,row}] : []
  })
}

export function More({row,route,items,location}:{
  row:HomePart;route:string;items:Reading[];location?:string
}) {
  if (!items.length) return null
  return <Columns row={row} route={route} className="c-stack" aside={<Pin label={location}/>}>
    <div className="c-list">{items.map(({link,row:source},i) =>
      <article key={source.block.key} {...source.props}>
        <small>{numberOf(i+1)}</small>
        <div>
          <h3><a className="c-cover-link" {...linkAttributes(link)}>{link.label}</a></h3>
          {source.body && <p>{source.body}</p>}
        </div>
        <Icon/>
      </article>)}</div>
  </Columns>
}
