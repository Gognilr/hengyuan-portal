import React from 'react'
import type { BlockBinding, PortalItem, PortalLink } from '../../../lib/design/public-model'
import { anchorId } from '../Directory'
import { visibleLink } from '../links'
import { HomeHero } from './HomeHero'
import { Action, Eyebrow, Go, Heading, homeParts, Icon, itemLink, Photo, type Part, type Parts } from './HomeParts'
import type { GroupView } from './model'
import './home.css'

type SectionProps = { part:Parts; en:boolean }

function homeSections(view:GroupView): Parts {
  const read = homeParts(view)
  if (!view.preview) return read
  const reason = view.lang === 'en' ? 'Read-only preview' : '只读预览'
  const disabled = (to?:PortalLink) => to && { ...to, href:'', disabledReason:to.disabledReason || reason }
  return key => {
    const row = read(key)
    if (!row) return
    const {action,secondary,items,locations} = row.binding
    const binding:BlockBinding = { ...row.binding, action:disabled(action),secondary:disabled(secondary),
      items:items?.map(item => ({...item,href:'',disabledReason:item.disabledReason || reason})),
      locations:locations && {
        left:locations.left && {...locations.left,action:disabled(locations.left.action)},
        right:locations.right && {...locations.right,action:disabled(locations.right.action)},
      } }
    return {...row,binding}
  }
}

function labels(section?: Part) {
  return section?.lines.map(line => {
    const [name,...summary] = line.split('|')
    return { name:name.trim(), summary:summary.join('|').trim() }
  }).filter(row => row.name) ?? []
}

// Match an explicitly bound localized label, never a list offset. Removing one
// destination must not redirect its neighbours to the wrong company.
function destination(section:Part | undefined, name:string) {
  return itemLink(section?.binding.items?.find(row => row.title === name))
}

function Industry({ part, side, city }: { part:Parts; side:'land'|'sea'; city?:PortalLink }) {
  const entry = part('gd-' + side)
  if (!entry) return null
  const meta = part('gd-' + side + '-meta')
  const [location,...tags] = meta?.lines ?? []
  const to = entry.binding.action
  return <article className={side} {...entry.props}>
    <div className="plate fit">
      <Photo image={entry.binding.image}/>
      {location && <small className="row"><Icon type="pin"/><Go to={city}>{location}</Go></small>}
    </div>
    {meta && <div className="row org" {...meta.props}><em>{side === 'land' ? '01' : '02'}</em><i/>{meta.title}</div>}
    <div className="flex">
      <h3><Go to={to}>{entry.title}</Go></h3>
      {visibleLink(to) && <i className="circle" aria-hidden="true"><Icon/></i>}
    </div>
    {entry.body && <p>{entry.body}</p>}
    {!!tags.length && <div className="row tags">{tags.map((tag,i) => <b key={i}>{tag}</b>)}</div>}
  </article>
}

function Industries({ part }: { part:Parts }) {
  const world = part('gd-world')
  const services = part('gd-services')
  const links = part('gd-links')
  const cities = part('gd01-lead')?.binding.locations
  if (!world && !services && !part('gd-land') && !part('gd-sea')) return null
  return <section id="gd-world" tabIndex={-1} className="world pad">
    {world && <div className="lead flex" {...world.props}>
      <Heading name="INDUSTRIES" title={world.title}/>{world.body && <p>{world.body}</p>}
    </div>}
    <div className="pair">
      <Industry part={part} side="land" city={cities?.left?.action}/>
      <Industry part={part} side="sea" city={cities?.right?.action}/>
    </div>
    {!!services?.lines.length && <div {...services.props} aria-label={services.title}>
      <div className="also" {...links?.props}>
        {labels(services).map(({name,summary},i) => {
          const to = destination(links,name)
          return <article key={i}>
            <Go to={to} className="flex">
              <span>{summary && <small>{summary}</small>}<strong>{name}</strong></span>
              {visibleLink(to) && <Icon/>}
            </Go>
          </article>
        })}
      </div>
    </div>}
  </section>
}

function Portrait({ part, en }: SectionProps) {
  const story = part('gd-people')
  if (!story) return null
  return <section className="people fit" {...story.props}>
    <div className="bleed plate fit"><Photo image={story.binding.image}/></div>
    <div className="profile">
      <Eyebrow>PEOPLE AT HENGYUAN</Eyebrow>
      <h2>{story.title}</h2>{story.body && <p>{story.body}</p>}
      <Action to={story.binding.action}/>
    </div>
    <div className="locator row"><Icon type="pin"/>{en ? 'Port Dickson, Malaysia' : '马来西亚 · 波德申'}</div>
  </section>
}

function Solar({ entry, en }: { entry:Part; en:boolean }) {
  const [value,...unit] = entry.body.split(/\s+/)
  const to = entry.binding.action
  return <article className="solar fit" {...entry.props}>
    <svg viewBox="0 0 560 300" className="rays" fill="none" aria-hidden="true">
      {Array.from({ length:35 }, (_,i) => <circle key={i} cx="509" cy="293" r={83+i*7}
        stroke="currentColor" strokeWidth={i%5 === 0 ? 1 : .5} opacity={.9-i*.022}/>)}
    </svg>
    <small>{entry.title}</small>
    {value && <b>{value}{!!unit.length && <> <sup>{unit.join(' ')}</sup></>}</b>}
    <Go to={to} className="flex">
      {to?.label || (en ? 'Installed solar capacity' : '恒源股份光伏总装机容量')}{visibleLink(to) && <Icon/>}
    </Go>
  </article>
}

function Research({ part, en }: SectionProps) {
  const tech = part('gd-tech')
  const study = part('gd-study')
  const solar = part('gd-solar')
  const safe = part('gd-safe')
  if (!tech && !study && !solar && !safe) return null
  return <section className="tech pad">
    {tech && <div className="lead flex" {...tech.props}>
      <Heading name="RESEARCH & RESPONSIBILITY" title={tech.title}/><Action to={tech.binding.action}/>
    </div>}
    {study && <div className="study" {...study.props}>
      <div className="plate"><Photo image={study.binding.image}/></div>
      <article>
        <small>{en ? 'Materials research　 /　Linyi, Shandong' : '材料研究　 /　山东临邑'}</small>
        <h3>{study.title}</h3>{study.body && <p>{study.body}</p>}
        <Action to={study.binding.action}/>
      </article>
    </div>}
    {(solar || safe) && <div className="more">
      {solar && <Solar entry={solar} en={en}/>}
      {safe && <article className="safe" {...safe.props}>
        <Photo image={safe.binding.image}/>
        <div>
          <small>{en ? 'Safety at work' : '安全与责任'}</small>
          <h3>{safe.title.replace(en ? ' in ' : '，', en ? ' in\n' : '，\n')}</h3>
          <Action to={safe.binding.action}/>
        </div>
      </article>}
    </div>}
  </section>
}

function History({ part, en }: SectionProps) {
  const history = part('gd-history')
  const years = part('gd-years')
  const timeline = labels(years)
  if (!history && !timeline.length) return null
  return <section className="history pad">
    {history && <div {...history.props}>
      <div className="lead flex">
        <Heading name="OUR HERITAGE" title={history.title}/><Action to={history.binding.action}/>
      </div>
      <div className="life fit">
        <Photo image={history.binding.image}/>
        <div className="cur">
          <small>{en ? 'Linyi　/　Building the industrial park' : '临邑　/　产业园建设影像'}</small>
          {years?.title && <b>{years.title}</b>}
          {history.body && <p>{history.body}</p>}
        </div>
      </div>
    </div>}
    {years && !!timeline.length && <div className="timeline" {...years.props} aria-label={en ? 'Full timeline' : '发展历程'}>
      {timeline.map(({name,summary},i) => <article key={i}><b>{name}</b><span>{summary}</span></article>)}
    </div>}
  </section>
}

function Story({ row, lead }: { row:PortalItem; lead?:boolean }) {
  const Tag = lead ? 'h3' : 'h4'
  const to = itemLink(row)
  return <>
    {(row.date || row.eyebrow) && <small>
      {row.date && <time>{row.date.replaceAll('-','.')}</time>}
      {row.date && row.eyebrow && '　 /　 '}{row.eyebrow}
    </small>}
    <div className="flex">
      <Tag><Go to={to}>{row.title}</Go></Tag>{visibleLink(to) && <Icon/>}
    </div>
  </>
}

type Destinations = GroupView['site']['groupLinks']
function News({ part, published }: { part:Parts; published?:Destinations }) {
  const news = part('gd-news')
  const topics = part('gd-topics')
  const links = part('gd-more')
  const limit = news?.block.fields.limit
  const [first,...rest] = news?.binding.items?.filter(row => visibleLink(itemLink(row)))
    .slice(0, typeof limit === 'number' ? limit : 4) ?? []
  const editions = [published?.journal,published?.gallery]
  const rows = labels(topics).map(({name}) => ({name,
    to:editions.find(link => link?.label === name) ?? destination(links,name)}))
  if (!news || (!first && !rows.some(row => visibleLink(row.to)))) return null
  return <section className="press pad" {...news.props}>
    <div className="lead flex">
      <Heading name="NEWSROOM" title={news.title}/>
      {topics && <Action text={topics.title} to={published ? published.news : news.binding.action}/>}
    </div>
    <div className="events">
      {first && <figure id={anchorId(first.anchor)}>
        {first.image && <Photo image={first.image} slot={null}/>}
        <figcaption><Story row={first} lead/></figcaption>
      </figure>}
      <div>
        {rest.map((row,i) => <article id={anchorId(row.anchor)} key={row.anchor || row.href || i}>
          <Story row={row}/>
        </article>)}
        {topics && <div className="flex topics" {...topics.props}>
          {rows.map(({name,to},i) => <Action key={i} diagonal text={name} to={to}/>)}
        </div>}
      </div>
    </div>
  </section>
}

function Contact({ part,en,published }: SectionProps & {published?:Destinations}) {
  const contact = part('gd-contact')
  const links = part('gd-more')
  if (!contact?.lines.length) return null
  return <section className="contact pad" {...contact.props}>
    <Heading name="GET IN TOUCH" title={contact.title}/>
    <div {...links?.props}>
      {labels(contact).map(({name},i) => <Action key={i} diagonal text={name}
        to={published ? published.services.find(link => link.label === name) : destination(links,name) ??
          (name === (en ? 'Careers' : '人才招聘') ? contact.binding.secondary : undefined)}/>)}
    </div>
  </section>
}

export function GroupHome(view:GroupView) {
  const part = homeSections(view)
  const en = view.lang === 'en'
  const published = view.preview ? undefined : view.site.groupLinks
  return <div className={en ? 'gd-home eng' : 'gd-home'}>
    <HomeHero view={view} part={part}/>
    <Industries part={part}/>
    <Portrait part={part} en={en}/>
    <Research part={part} en={en}/>
    <History part={part} en={en}/>
    <News part={part} published={published}/>
    <Contact part={part} en={en} published={published}/>
  </div>
}
