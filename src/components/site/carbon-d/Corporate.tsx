import React from 'react'
import { linkAttributes, visibleLink } from '../links'
import { Action, Icon, Photo, type HomePart } from './HomeParts'
import {
  Columns, corporateView, fields, Hero, lines, More, Paragraphs, Picture, Pin, reading, Route, type ViewProps,
} from './CorporateParts'
import { CorporatePlant } from './CorporatePlant'
import { CorporateResearch } from './CorporateResearch'
import type { CarbonHomeProps } from './model'

function History({view,lead}:ViewProps & {lead:HomePart}) {
  const {part,t,to,links} = view
  const values = lead.title.split('　')
  const milestones = part('cd23-milestones')
  const years = view.rows.flatMap(row => {
    if (!row.block.key.startsWith('cd23-year-')) return []
    const [year,...description] = lines(row.body)
    return [{row,year,description}]
  })
  return <>
    <section className="c-heritage white pad fit" {...lead.props}>
      <Photo image={lead.binding.image} lead/>
      <div className="c-shade bleed"/>
      <article>
        <Route>Our History &amp; Values</Route>
        <h1>{values.length === 4 ? <>{values[0]}　{values[1]}<span className="desk">　</span>
          <br className="mob"/>{values[2]}　{values[3]}</> : lead.title}</h1>
      </article>
      {lead.body && <div className="c-stars">{lines(lead.body).map((line,i) => {
        const [label,value] = fields(line)
        return label && value && <div key={i}><small>{label}</small>{value}</div>
      })}</div>}
    </section>
    {milestones && years.length > 0 && <section className="pad c-sec c-record" {...milestones.props}>
      <div className="flex">
        <article className="c-text"><Route>Milestones</Route><h2>{milestones.title}</h2></article>
        {years.length > 1 && <em>{years[0].year} — {years[years.length-1].year}</em>}
      </div>
      {years.map(({row,year,description},i) => <div className="c-event" {...row.props} key={row.block.key}>
        <strong>{year}</strong>
        <article>
          <h3>{row.title}</h3>
          {description.map((text,j) => text && <p key={j}>{text}</p>)}
          <Picture row={row}/>
          {i === years.length-1 && <Action link={to(t('查看恒源纪事','See our news'),links.news)}/>}
        </article>
      </div>)}
    </section>}
  </>
}

function About({view}:ViewProps) {
  const {part,t,to,links,pageHref} = view
  const history = part('cd23-lead')
  if (view.scene === 'CD23' && history) return <History view={view} lead={history}/>
  const lead = part('cd22-lead')
  const [company,...intro] = lines(lead?.body ?? '')
  const facts = part('cd22-facts')
  const story = part('cd22-story')
  const cards = view.ordered('cd22-plant','cd22-institute')
  const destination = history && pageHref('about','CD23')
  return <>
    {lead && <section className="pad c-about" {...lead.props}>
      <div className="c-intro">
        <article><Route>{view.page.eyebrow || view.template?.eyebrow}</Route><h1>{lead.title}</h1></article>
        <article>{company && <h3>{company}</h3>}{intro.map((text,i) => text && <p key={i}>{text}</p>)}</article>
      </div>
    </section>}
    {facts && <section className="pad c-over white fit" {...facts.props}>
      <Photo image={facts.binding.image} lead/>
      <div className="c-shade bleed"/>
      <Pin label={facts.title}/>
      {facts.body && <div className="c-stats">{lines(facts.body).map((line,i) => {
        const [value,unit,label] = fields(line)
        return value && label && <div key={i}>
          <strong>{value}</strong><span>{unit}</span><small>{label}</small>
        </div>
      })}</div>}
    </section>}
    {story && <Columns row={story} route="Our Company" split="从炼化油浆">
      {lines(story.body).map((text,i) => text && <p key={i}>{text}</p>)}
      {history && <Action link={to(t('了解发展历程','Our history'),destination)} icon="arrow"/>}
    </Columns>}
    {cards.length > 0 && <section className="c-gridflow c-sec pad">
      {cards.map(row => {
        const href = row.block.key === 'cd22-plant' ? links.plant : links.research ?? links.institute
        const link = to(row.title,href,row.binding.action)
        return <article key={row.block.key} {...row.props}>
          <Picture row={row}/>
          <h3>{visibleLink(link)
            ? <><a className="c-cover-link" {...linkAttributes(link)}>{row.title}</a><Icon/></> : row.title}</h3>
          {row.body && <p>{row.body}</p>}
        </article>
      })}
    </section>}
    {history && <section className="pad c-credo white" {...history.props}>
      <div className="flex">
        <Route>Our Values</Route>
        <Action link={to(t('企业文化','Our values'),destination)} icon="arrow"/>
      </div>
      <h2>{history.title}</h2>
    </section>}
  </>
}

function Responsibility({view}:ViewProps) {
  const {part,links,to,t} = view
  const before = part('cd28-before')
  const energy = part('cd28-energy')
  const info = part('cd28-public')
  return <>
    <Hero view={view} duty/>
    {before && <Columns row={before} route="Safety & Health" className="c-method">
      <Paragraphs rows={view.ordered('cd28-safety','cd28-visit')}/>
      <div className="buttons">
        <Action link={to(t('联系恒源碳材','Contact Hengyuan Carbon'),links.contact)}/>
        <Action link={to(t('资质与荣誉','Recognition and certification'),links.certificates)}/>
      </div>
    </Columns>}
    {energy && <section className="c-focus pad c-sec c-warm" {...energy.props}>
      <Picture row={energy}/>
      <article className="c-text">
        <Route>Energy &amp; Environment</Route><h2>{energy.title}</h2>
        {energy.body && <p>{energy.body}</p>}
        <Action link={to(t('阅读绿色工厂报道','Read the green factory story'),links.greenStory)} icon="arrow"/>
      </article>
    </section>}
    {info && <More route="Public Information" row={info} items={reading(view,{
      'cd28-disclosure':links.disclosure,'cd28-feedback':links.feedback,
    })}/>}
  </>
}

export function CarbonCorporate(props:CarbonHomeProps) {
  const view = corporateView(props)
  const slug = view.template?.slug
  if (!slug) return null
  return <div className="cd-corporate" data-carbon-design={view.scene} lang={view.en ? 'en' : 'zh-CN'}>
    {slug === 'plant' && <CorporatePlant view={view}/>}
    {slug === 'about' && <About view={view}/>}
    {slug === 'research' && <CorporateResearch view={view}/>}
    {slug === 'responsibility' && <Responsibility view={view}/>}
  </div>
}
