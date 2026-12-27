import React, { Fragment } from 'react'
import { linkAttributes, visibleLink } from '../links'
import { Action, Icon, Photo, type HomePart } from './HomeParts'
import {
  Back, Caption, Columns, fields, lines, More, numberOf, Paragraphs, Picture, reading, Route, Title, type ViewProps,
} from './CorporateParts'

function Study({view,lead}:ViewProps & {lead:HomePart}) {
  const {part,to,t,pageHref,links} = view
  const structure = part('cd25-structure')
  const lab = part('cd25-lab')
  const more = part('cd25-more')
  return <>
    <section className="pad c-sec white c-study" {...lead.props}>
      <article className="c-text">
        <Route>Microstructure</Route>
        <h1><Title text={lead.title} split="针状焦的"/></h1>
        {lead.body && <p>{lead.body}</p>}
        {structure && <Action icon="down" link={to(t('阅读研究方向','Read about the research'),
          '#'+(structure.props.id ?? 'cd25-structure'))}/>}
      </article>
      {lead.binding.image && <figure className="c-specimen">
        <Photo image={lead.binding.image} art="C-M29" lead/>
        <figcaption><Caption row={lead}/></figcaption>
      </figure>}
    </section>
    {structure && <Columns route="From Sample to Structure" row={structure} id="cd25-structure">
      <Paragraphs rows={view.ordered('cd25-surface','cd25-properties')}/>
    </Columns>}
    {lab && <section className="pad c-seelab" {...lab.props}><Picture row={lab} caption={lab.title}/></section>}
    {more && <More route="Further Reading" row={more} items={reading(view,{
      'cd25-institute':pageHref('research'),'cd25-green':links.greenCoke,'cd25-quality':links.quality,
    })}/>}
  </>
}

function Patents({view,lead}:ViewProps & {lead:HomePart}) {
  const {part,to,t,pageHref} = view
  const record = part('cd73-record')
  const timeline = part('cd73-timeline')
  const note = part('cd73-note')
  const practice = part('cd73-practice')
  const back = to(t('回到研究院','Back to the institute'),pageHref('research'))
  return <>
    <section className="pad c-panel" {...lead.props}>
      <Route>Research &amp; Patents</Route><h1>{lead.title}</h1>
      {lead.body && <p>{lead.body}</p>}
    </section>
    {record && <section className="pad c-pat white c-sec" {...record.props}>
      <Picture row={record} lead/>
      <article>
        <Route>Patent Record</Route><h2>{record.title}</h2>
        {record.body && <p>{lines(record.body).map((line,i) =>
          <Fragment key={i}>{i > 0 && <br/>}{line}</Fragment>)}</p>}
      </article>
    </section>}
    {timeline && <Columns row={timeline} route="Timeline" split="一件发明，">
      <div className="c-reg">{lines(timeline.body).map((line,i) => {
        const [date,label,kind,code] = fields(line)
        return date && label && kind && code ? <article key={i}>
          <time>{date}</time><h3>{label}</h3><p>{kind}　<b>{code}</b></p>
        </article> : null
      })}</div>
      {note && <div className="c-note" {...note.props}><Icon type="doc"/><span>{note.title}</span></div>}
    </Columns>}
    {practice && <Columns row={practice} route="In Practice" className="c-brief c-warm">
      {practice.body && <p>{practice.body}</p>}
      {visibleLink(back) && <a className="link" {...linkAttributes(back)}>{back.label}<Back/></a>}
    </Columns>}
  </>
}

export function CorporateResearch({view}:ViewProps) {
  const {part,to,t,pageHref,links} = view
  const study = part('cd25-lead')
  const patents = part('cd73-lead')
  if (view.scene === 'CD25' && study) return <Study view={view} lead={study}/>
  if (view.scene === 'CD73' && patents) return <Patents view={view} lead={patents}/>
  const lead = part('cd24-lead')
  const lab = part('cd24-lab')
  const [approx,area,unit,label] = fields(lab?.body ?? '')
  const heading = part('cd24-fields')
  const subjects = view.ordered('cd24-coke','cd24-pitch','cd24-anode')
  const more = part('cd24-more')
  return <>
    {lead && <section className="c-rd fit" {...lead.props}>
      <Picture row={lead} lead/>
      <article className="c-text">
        <Route>{view.page.eyebrow || view.template?.eyebrow}</Route>
        <h1><Title text={lead.title} split="高端碳材料"/></h1>
        {lead.body && <p>{lead.body}</p>}
        {study && <Action button link={to(t('进入显微结构专题','Explore microstructure'),pageHref('research','CD25'))}/>}
      </article>
    </section>}
    {lab && <section className="c-sec pad c-lab" {...lab.props}>
      <div className="c-intro">
        <article><Route>The Institute</Route><h2>{lab.title}</h2></article>
        {area && unit && label && <div className="c-measure">
          {approx} <strong>{area}</strong> {unit}<span>{label}</span>
        </div>}
      </div>
      <Picture row={lab}/>
    </section>}
    {heading && subjects.length > 0 && <section className="pad c-sec c-studylist white" {...heading.props}>
      <Route>Research Fields</Route><h2>{heading.title}</h2>
      <div>{subjects.map((subject,i) => <article key={subject.block.key} {...subject.props}>
        {subject.binding.image && <figure className="c-subject"><Photo image={subject.binding.image}/></figure>}
        <h3><i>{numberOf(i+1)}</i>{subject.title}</h3>{subject.body && <p>{subject.body}</p>}
      </article>)}</div>
    </section>}
    {more && <More route="More to Explore" row={more} items={reading(view,{
      'cd24-patents':patents && pageHref('research','CD73'),'cd24-quality':links.quality,'cd24-contact':links.contact,
    })}/>}
  </>
}
