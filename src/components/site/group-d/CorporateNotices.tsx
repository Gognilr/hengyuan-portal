import React from 'react'
import { visibleLink } from '../links'
import { Action, Go, Heading, Icon, itemLink } from './HomeParts'
import { CorporateTools } from './CorporateTools'
import { Lead, NamedLink, Picture, Section, type Content } from './CorporateParts'

const subjects = ['energy','environment','assessment']

function catalogue(content:Content) {
  const index = content.rows('item')
  const publicItems = content.lead?.binding.items ?? []
  // The editor's rows name the subject of a notice. They are never a grant
  // to show an unavailable C06 document or reconstruct its address.
  return publicItems.map((item, i) => {
    const matches = index.filter(row => row.title === item.title)
    const row = matches.length === 1 ? matches[0] : undefined
    const subject = item.eyebrow ? subjects.find(key => content.get(key)?.title === item.eyebrow) :
      row?.key.split('-')[1]
    const action = itemLink(item)
    const note = item.caption || (subject === 'energy' && item.date ? '公示日期　' + item.date : item.date)
    return {key:String(i), subject, title:item.title, text:item.summary, note,
      action:content.preview && action ? {...action,href:''} : action, props:row?.props}
  })
}

export function Disclosures({content}:{content:Content}) {
  const {lead, get} = content
  const items = catalogue(content)
  return <>
    <Section className="c-about"><Lead content={content}/></Section>
    <Section className="ivory c-info">
      <div className="c-tabs row" role="group" aria-label={content.page.title}>
        {lead && <label {...lead.props}>
          <input type="radio" name="gd-disclosure" value="all" defaultChecked/>{lead.title}
        </label>}
        {subjects.map(key => {
          const row = get(key)
          return row && <label {...row.props} key={key}>
            <input type="radio" name="gd-disclosure" value={key}/>{row.title}
          </label>
        })}
      </div>
      <div className="c-notices" aria-live="polite">
        {items.map(item => <article key={item.key} {...item.props} data-subject={item.subject}>
          <small>{item.subject && get(item.subject)?.title}</small>
          <div>
            <h3><Go to={item.action}>{item.title}</Go></h3>
            {item.text && <p>{item.text}</p>}{item.note && <span>{item.note}</span>}
          </div>
          {visibleLink(item.action) && <i className="circle" aria-hidden="true"><Icon/></i>}
        </article>)}
        <p className="c-empty">{lead?.binding.directory?.message || '暂无公示'}</p>
      </div>
      <div className="flex c-credit">
        <span>共 <i className="c-count"/> 条记录</span><Action to={lead?.binding.action}/>
      </div>
    </Section>
  </>
}

function DocumentIcon() {
  return <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 2h10l6 6v14H4ZM14 2v6h6M8 12h8m-8 4h5"/>
  </svg>
}

export function CorporateNotice({content}:{content:Content}) {
  const {page,lead,get,rows,lang,preview} = content
  const period = get('period')
  const summary = get('summary')
  const heading = get('more')
  const related = rows('read')
  return <>
    <div className="ivory md-article md-a3">
      {visibleLink(lead?.binding.action) && <div className="pad md-back"><Action to={lead?.binding.action}/></div>}
      <section className="pad md-sec md-notice">
        <article className="md-article-title">
          <div className="md-meta row" {...lead?.props}>
            {lead && <time>{lead.title}</time>}
            {page.eyebrow && <><i/><span data-page-field="pageHero.eyebrow">{page.eyebrow}</span></>}
            {lead?.body && <><i/>{lead.body}</>}
          </div>
          <h1 data-page-field="title">{page.title}</h1>
          {page.description && <p data-page-field="pageHero.summary">{page.description}</p>}
        </article>
        {period && <div {...period.props} className="md-closed">
          <span><DocumentIcon/>{period.title}</span>{period.body && <span>{period.body}</span>}
        </div>}
        {summary && <article {...summary.props} className="md-text">
          {summary.lines.map((line,index) => <p key={index}>{line}</p>)}
          <div className="md-source flex">
            {visibleLink(summary.binding.action) && <Action to={summary.binding.action} text={summary.title} diagonal/>}
            {!preview && <CorporateTools lang={lang}/>}
          </div>
        </article>}
      </section>
    </div>
    {related.length > 0 && <section className="pad md-sec md-further">
      {heading && <div {...heading.props} className="flex">
        <Heading name="Explore More" title={heading.title}/><Action to={heading.binding.action}/>
      </div>}
      <div className="md-linkgrid">
        {related.map(row => <article {...row.props} key={row.key}>
          <Picture image={row.binding.image} className="md-image"/>
          <div>{row.body && <small>{row.body}</small>}<NamedLink row={row}/></div>
          {visibleLink(row.binding.action) && <Icon/>}
        </article>)}
      </div>
    </section>}
  </>
}
