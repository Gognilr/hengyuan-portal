import React from 'react'
import type { BlockBinding } from '../../../lib/design/public-model'
import { Action, Eyebrow, Heading, type Part } from './HomeParts'
import { CorporateNotice, Disclosures } from './CorporateNotices'
import {
  corporateParts, Credit, IntroImage, labelled, Lead, Location, Meta, More, NamedLink, PageTitle,
  PhotoCaption, Picture, Principles, Rays, Reading, Screen, Section, Split, Star, TextColumns, type Content,
} from './CorporateParts'
import type { GroupView } from './model'
import './corporate.css'

function About({content}:{content:Content}) {
  const {lead,profiles,get} = content
  const intro = profiles.find(entry => entry.type === 'intro')
  const office = intro?.image ?? lead?.binding.image
  const sites = [get('carbon'),get('refining')]
  return <>
    <Section className="ivory c-about"><Lead content={content} intro={intro}/></Section>
    {lead && <section {...lead.props} className="c-office night pad fit">
      <Picture className="bleed" image={office} lead/><div className="bleed"/>
      <article><div className="c-year">{lead.title}</div>{lead.body && <p>{lead.body}</p>}</article>
      <Location>{office?.alt}</Location>
    </section>}
    <Reading row={get('story')} name="Our Story"/>
    {profiles.filter(entry => entry.type === 'fact' || (entry.type === 'intro' && entry.id !== intro?.id))
      .map(entry => <Section key={entry.id} className="ivory c-cols">
        <div id={'profile-' + entry.id}><h2>{entry.title}</h2></div>
        <div><p>{entry.body}</p><Picture image={entry.image}/></div>
      </Section>)}
    {sites.some(Boolean) && <Section><div className="c-twin">
      {sites.map(row => row && <article key={row.key} {...row.props}>
        <div className="fit">
          <Picture image={row.binding.image} className="c-site-photo"/><Location>{row.binding.image?.alt}</Location>
        </div>
        <NamedLink row={row} ring/>{row.body && <p>{row.body}</p>}
      </article>)}
    </div></Section>}
    <More content={content} members={content.lang === 'zh'}/>
  </>
}

type Milestone = {
  key:string; title:string; stamp:string; body:string; image:BlockBinding['image']
  props?:Part['props']; id?:string
}

function History({content}:{content:Content}) {
  const {profiles,lead,get,rows} = content
  const milestones = get('milestones')
  const releases = profiles.filter(entry => entry.type === 'milestone')
  // A profile carries its own period and picture. Never zip it with the
  // layout's pictures by row number or treat a caption as an event date.
  const entries:Milestone[] = releases.length ? releases.map(entry => ({
    key:String(entry.id), id:'profile-' + entry.id, stamp:entry.period ?? '', title:entry.title,
    body:entry.body, image:entry.image,
  })) : [lead,...rows('era')].flatMap(row => row ? [{
    key:row.key, props:row.props, ...labelled(row.title), body:row.body, image:row.binding.image,
  }] : [])
  const [first,...rest] = entries
  return <>
    <section {...first?.props} className="pad c-past fit night" id={first?.id ?? first?.props?.id}>
      <div>
        <PageTitle content={content}/>
        {first && <>
          {first.stamp && <div className="c-year">{first.stamp}</div>}
          <h3>{first.title}</h3><p>{first.body}</p>
        </>}
      </div>
      <Picture image={first?.image} caption={first?.image?.alt} lead/>
    </section>
    {rest.length > 0 && <Section className="c-miles">
      <div {...milestones?.props}>{milestones && <Heading name="Milestones" title={milestones.title}/>}</div>
      <div className="c-eras">{rest.map(entry => <article key={entry.key} {...entry.props} id={entry.id ?? entry.props?.id}>
        <time>{entry.stamp}</time>
        <div><h3>{entry.title}</h3><p>{entry.body}</p><Picture image={entry.image} caption={entry.image?.alt}/></div>
      </article>)}</div>
    </Section>}
    <More content={content} name="Archives"/>
  </>
}

function Culture({content}:{content:Content}) {
  const {profiles,lead,page,get} = content
  const culture = profiles.find(entry => entry.type === 'culture')
  const values = culture?.principles ?? content.policy
  const mission = get('mission')
  const chapters = content.rows('chapter')
  return <>
    <section className="c-values fit night" {...lead?.props} id={culture ? 'profile-' + culture.id : lead?.props.id}>
      <Rays/>{page.eyebrow && <Eyebrow field>{page.eyebrow}</Eyebrow>}
      {values?.length ? <Principles values={values}/> : <h1 data-page-field="title">{page.title}</h1>}
      {(culture || lead) && <p>{culture?.title ?? lead?.title}</p>}
      <Picture image={culture?.image ?? lead?.binding.image} className="c-horizon" lead/>
    </section>
    {(mission || culture) && <Section className="c-mission ivory" row={mission}>
      <Eyebrow>Our Mission</Eyebrow>{mission && <small>{mission.title}</small>}
      <h2>{culture?.body ?? mission?.body}</h2>
    </Section>}
    {chapters.length > 0 && <Section className="c-chapters">
      <div className="c-v-grid">{chapters.map(row => {
        const index = Number(row.key.slice('chapter-'.length)) - 1
        return <article key={row.key} {...row.props} data-chapter={index + 1}>
          <Picture image={row.binding.image}/>
          <div className="c-chapter">
            {values?.[index] && <span>{values[index]}</span>}
            <h3>{row.title}</h3>{row.body && <p>{row.body}</p>}<Action to={row.binding.action}/>
          </div>
        </article>
      })}</div>
    </Section>}
    <More content={content}/>
  </>
}

function Letter({content}:{content:Content}) {
  const {lead} = content
  const back = content.get('return')
  const facts = content.profiles.filter(entry => entry.type === 'fact')
  const points = facts.length ? facts.map(entry => ({
    key:String(entry.id), props:{id:'profile-' + entry.id}, title:entry.title, body:entry.body, image:entry.image,
  })) : content.rows('point').map(row => ({
    key:row.key, props:row.props, title:row.title, body:row.body, image:row.binding.image,
  }))
  return <>
    <section className="pad fit c-letter ivory" {...lead?.props}>
      <PageTitle content={content}><Meta row={lead} nested/></PageTitle>
      <PhotoCaption row={lead} lead/>
    </section>
    <Section className="c-letter-rows">
      <div className="c-letter-copy">
        {points.map(row => {
          const {stamp,title} = labelled(row.title)
          return <article key={row.key} {...row.props}>
            <span>{stamp}</span><div><h3>{title}</h3><p>{row.body}</p><Picture image={row.image}/></div>
          </article>
        })}
        {back && <div className="flex" {...back.props}><Star/><Action to={back.binding.action} text={back.title}/></div>}
      </div>
    </Section>
  </>
}

function Jetty({content}:{content:Content}) {
  const {lead,get,rows} = content
  return <>
    <section className="pad c-jetty night" {...lead?.props}>
      <PhotoCaption row={lead} lead/>
      <article><PageTitle content={content} split="栈桥上的"><Meta row={lead} nested/></PageTitle></article>
    </section>
    <Reading name="Port Dickson" row={get('story')}/>
    <Section className="c-essay">
      <div className="c-photo-essay">
        {rows('photo').map(row => <div key={row.key} {...row.props}><PhotoCaption row={row} title/></div>)}
      </div>
      <Credit row={get('credit')}/>
    </Section>
    <More content={content} name="People"/>
  </>
}

function Archive({content}:{content:Content}) {
  return <>
    <section className="pad fit c-archive night" {...content.lead?.props}>
      <PageTitle content={content}/><PhotoCaption row={content.lead} title lead/>
    </section>
    <Section className="ivory">
      <div className="c-frames">{content.rows('frame').map(row => {
        const {stamp,title} = labelled(row.title)
        return <article key={row.key} {...row.props}>
          <Picture image={row.binding.image}/>
          <div>{stamp && <time>{stamp}</time>}<h3>{title}</h3><p>{row.body}</p></div>
        </article>
      })}</div>
      <Credit row={content.get('credit')}/>
    </Section>
    <More content={content} name="People" ivory={false}/>
  </>
}

function Research({content}:{content:Content}) {
  return <>
    <Screen content={content} className="c-lab"/>
    <IntroImage name="Inside the Lab" row={content.get('lab')}/>
    <Split row={content.get('plant')} name="Industrial Applications" className="night c-teaser"/>
    <TextColumns content={content} name="Research Areas"/>
  </>
}

function Sample({content}:{content:Content}) {
  return <>
    <Section className="c-focus ivory" row={content.lead}>
      <Lead content={content}/><PhotoCaption row={content.lead} title lead/>
    </Section>
    <TextColumns name="At the Bench" content={content}/>
    <Split name="Back to the Plant" row={content.get('plant')} className="ivory c-sample"/>
  </>
}

function Feedstock({content}:{content:Content}) {
  return <>
    <Screen content={content} className="c-feed"/>
    <Section className="ivory"><div className="c-times">
      {content.rows('era').map(row => {
        const {stamp,title} = labelled(row.title)
        return <article key={row.key} {...row.props}>
          {stamp && <><time>{stamp}</time><Star/></>}<h3>{title}</h3><p>{row.body}</p>
        </article>
      })}
    </div></Section>
    <More content={content} ivory={false}/>
  </>
}

function Capacity({row}:{row:Part}) {
  const {stamp,title} = labelled(row.body)
  return row.body ? <div className="c-year">{stamp || title}{stamp && <sup>{title}</sup>}</div> : null
}

function Responsibility({content}:{content:Content}) {
  const practice = content.get('practice')
  const solar = content.get('solar')
  const library = content.get('library')
  return <>
    <Screen content={content} className="c-resp"/>
    <Section>
      {practice && <div className="c-lead" {...practice.props}>
        <Heading name="In Practice" title={practice.title}/><p>{practice.body}</p>
      </div>}
      <div className="c-pract">
        {solar && <article className="night fit" {...solar.props}>
          <Rays/><small>{solar.title}</small><Capacity row={solar}/><Action to={solar.binding.action} diagonal/>
        </article>}
        {library && <article className="ivory" {...library.props}>
          <Meta row={content.get('date')}/><h3>{library.title}</h3><p>{library.body}</p>
          {content.lang === 'zh' && <Action to={library.binding.action}/>}
        </article>}
      </div>
    </Section>
    <More content={content} name="News & Notices"/>
  </>
}

function Safety({content}:{content:Content}) {
  return <>
    <section className="pad c-guard ivory" {...content.lead?.props}>
      <PageTitle content={content}><Action to={content.lead?.binding.action}/></PageTitle>
      <PhotoCaption row={content.lead} title lead/>
    </section>
    <Split row={content.get('drill')} name="Emergency Drill" className="c-drill"/>
    <More content={content} name="Further Reading"/>
  </>
}

function Solar({content}:{content:Content}) {
  const {lead} = content
  return <>
    <section className="pad c-sun fit night" {...lead?.props}>
      <div><PageTitle content={content}/></div>
      {lead && <article className="fit"><Rays count={29}/><Capacity row={lead}/><p>{lead.title}</p></article>}
    </section>
    <IntroImage row={content.get('park')} name="At the Park"/>
    <More content={content} ivory={false}/>
  </>
}

function Book() {
  const lines = Array.from({length:19}, (_,i) => <path key={i} opacity={.98 - .032 * i}
    d={'M316 ' + (350+4*i) + 'Q' + (224-i) + ' ' + (225+7*i) + ' ' + (112-4*i) + ' ' + (208+9*i)
      + 'L' + (91-3*i) + ' ' + (236+8*i) + 'Q' + (236-i) + ' ' + (258+6*i) + ' 316 ' + (350+4*i)}/>)
  return <svg className="c-book" aria-hidden="true" viewBox="0 0 632 480" fill="none">
    <g stroke="currentColor" strokeWidth="1.15">{lines}<g transform="translate(632 0) scale(-1 1)">{lines}</g>
      <circle cx="316" cy="179" r="92" strokeDasharray="1 5"/><circle cx="316" cy="179" r="83"/>
    </g>
    <path fill="currentColor" d="M316 118Q321 170 377 179Q321 183 316 241Q309 183 255 179Q310 172 316 118Z"/>
  </svg>
}

function Community({content}:{content:Content}) {
  return <>
    <section className="pad c-school" {...content.lead?.props}>
      <PageTitle content={content} split="农家书屋里"><Meta row={content.lead} nested/></PageTitle><Book/>
    </section>
    <TextColumns content={content} name="Xiaopangjia Village" className="c-community ivory"/>
    <Section><Credit row={content.get('credit')}/></Section>
  </>
}

const chapters:Readonly<Record<string,React.ComponentType<{content:Content}>>> = {
  GD03:About, GD04:History, GD09:Research, GD10:Responsibility, GD17:CorporateNotice, GD24:Culture,
  GD25:Letter, GD40:Jetty, GD41:Archive, GD42:Sample, GD43:Feedstock, GD44:Safety, GD45:Solar,
  GD46:Community, GD47:Disclosures, GD80:About, GD85:Research, GD86:Responsibility, GD94:CorporateNotice,
}

export function GroupCorporate(view:GroupView) {
  const Chapter = chapters[view.scene]
  if (!Chapter) return null
  return <div className={'gd-corporate' + (view.lang === 'en' ? ' en' : '')}>
    <Chapter content={corporateParts(view)}/>
  </div>
}
